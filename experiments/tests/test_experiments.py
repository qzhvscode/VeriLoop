"""T16.5 实验支持脚本：纯函数、故障开关拦截，以及 B 组用例经同一执行器在真实 TrainLab 上的判定。"""

import json
import sys
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import e1_run
import vlexp

from trainlab.app import create_app as create_lab
from veriloop.adapters.trainlab_target import TrainLabTarget
from veriloop.execution import Executor
from veriloop.model.codec import load_yaml
from veriloop.oracle.judge import judge

ROOT = Path(__file__).resolve().parents[2]
SNAPSHOT = load_yaml((ROOT / "core/tests/golden/trainlab/model.yaml").read_text(encoding="utf-8"))
GLOSSARY = vlexp.b_group_inputs(SNAPSHOT)


def test_glossary_hides_bounds_partitions_and_outcomes():
    text = json.dumps(GLOSSARY, ensure_ascii=False)
    for forbidden in ("bounds", "step", "partitions", "outcomes", "on_invalid", "values"):
        assert forbidden not in text
    assert {"requirements", "observations", "variables"} == set(GLOSSARY)
    assert all(set(v) == {"id", "type", "unit", "definition"} for v in GLOSSARY["variables"])
    assert GLOSSARY["requirements"][0]["text"]


@pytest.mark.parametrize(
    "path", ["/__test__/faults", "/__test__/faults/", "/__test__/faults/F1", "/__test__/faults?x=1"]
)
def test_guarded_client_never_sends_fault_requests(path):
    sent = []
    client = vlexp.guarded_client(
        "http://lab",
        transport=httpx.MockTransport(lambda request: sent.append(request) or httpx.Response(200)),
    )
    with pytest.raises(vlexp.FaultSwitchBlocked):
        client.post(path, json={"enabled": True})
    assert sent == []
    assert client.get("/__test__/observations").status_code == 200
    assert len(sent) == 1


REQUIREMENT = GLOSSARY["requirements"][0]["id"]
VARIABLE = GLOSSARY["variables"][0]["id"]
OBSERVATION = GLOSSARY["observations"][0]["id"]


@pytest.mark.parametrize(
    ("case", "reason"),
    [
        ("x", "不是 JSON 对象"),
        ({"requirement": "REQ-NONE"}, "需求编号无效"),
        ({"requirement": REQUIREMENT, "inputs": {}}, "非空对象"),
        ({"requirement": REQUIREMENT, "inputs": {"var.nope": 1}}, "未声明的变量"),
        ({"requirement": REQUIREMENT, "inputs": {VARIABLE: [1]}}, "标量"),
        ({"requirement": REQUIREMENT, "inputs": {VARIABLE: 1}, "expected": "x"}, "必须是对象"),
        (
            {"requirement": REQUIREMENT, "inputs": {VARIABLE: 1},
             "expected": {"kind": "reject", "http_status": 200, "error_code": "E"}},
            "4xx",
        ),
        (
            {"requirement": REQUIREMENT, "inputs": {VARIABLE: 1},
             "expected": {"kind": "reject", "http_status": 422}},
            "error_code",
        ),
        (
            {"requirement": REQUIREMENT, "inputs": {VARIABLE: 1},
             "expected": {"kind": "accept", "assertions": []}},
            "至少一条断言",
        ),
        (
            {"requirement": REQUIREMENT, "inputs": {VARIABLE: 1},
             "expected": {"kind": "accept",
                          "assertions": [{"target": "obs.nope", "op": "eq", "expr": "1"}]}},
            "未声明的观察量",
        ),
        (
            {"requirement": REQUIREMENT, "inputs": {VARIABLE: 1},
             "expected": {"kind": "accept",
                          "assertions": [{"target": OBSERVATION, "op": "gt", "expr": "1"}]}},
            "运算符无效",
        ),
        (
            {"requirement": REQUIREMENT, "inputs": {VARIABLE: 1}, "expected": {"kind": "maybe"}},
            "accept 或 reject",
        ),
    ],
)  # fmt: skip
def test_invalid_b_cases_are_rejected_not_repaired(case, reason):
    assert reason in vlexp.validate_b_case(case, GLOSSARY)


SEAT_REJECT = {
    "id": "B-001",
    "requirement": "REQ-ORD-05",
    "inputs": {"var.seat_class": "硬座"},
    "expected": {"kind": "reject", "http_status": 422, "error_code": "SEAT_CLASS_INVALID"},
}


def test_valid_case_and_constraint_mapping():
    assert vlexp.validate_b_case(SEAT_REJECT, GLOSSARY) is None
    assert vlexp.b_case_constraint(SEAT_REJECT, SNAPSHOT) == "dom.seat_class"
    two_inputs = {**SEAT_REJECT, "inputs": {"var.seat_class": "硬座", "var.fare": "1"}}
    assert vlexp.b_case_constraint(two_inputs, SNAPSHOT) is None


def test_b_cases_run_through_the_same_executor_and_oracle(tmp_path):
    wrong = {
        **SEAT_REJECT,
        "id": "B-002",
        "expected": {**SEAT_REJECT["expected"], "http_status": 409},
    }
    unsupported = {
        **SEAT_REJECT,
        "id": "B-003",
        "inputs": {"var.seat_class": "硬座", "var.fare": 1},
    }
    model, cases, skipped = e1_run.b_model_and_cases(
        SNAPSHOT, [SEAT_REJECT, wrong, unsupported], "TL-B1"
    )
    assert [c.id for c in cases] == ["B-001", "B-002"]
    assert skipped[0]["case_id"] == "B-003"
    assert {"out.e1b.B-001", "out.e1b.B-002"} <= {o.id for o in model.outcomes}
    lab = create_lab(str(tmp_path / "lab.db"), test_mode=True)
    with TestClient(lab) as client:
        target = TrainLabTarget(
            client, transport_error=httpx.TransportError, timeout_error=httpx.TimeoutException
        )
        executor = Executor(model, target, lambda c, m, p, a: judge(c, m, p, a, frozenset()))
        verdicts = [executor.run(case).verdict.verdict for case in cases]
    # 自带预期与靶场一致时 PASS；预期写错时 FAIL，这正是“干净误报”的来源
    assert verdicts == ["PASS", "FAIL"]


def test_summaries():
    clean = {"a": "PASS", "b": "PASS", "c": "FAIL", "d": "ERROR"}
    round_ = {"a": "FAIL", "b": "PASS", "c": "FAIL", "d": "FAIL"}
    assert vlexp.detection_candidates(clean, round_) == ["a"]
    assert vlexp.consistency([{"a": "PASS", "b": "FAIL"}, {"a": "PASS", "b": "PASS"}]) == (1, 2)
    assert vlexp.agreement(
        {"a": "PASS", "b": "FAIL", "s": "SKIPPED"}, {"a": "PASS", "b": "PASS"}
    ) == (
        1,
        2,
    )
    assert vlexp.requirement_coverage([["R1"], ["R1", "R2"]], ["R1", "R2", "R3"]) == (2, 3)
    result = {
        "executions": [{"case_id": "a", "verdict": "FAIL", "corrected_verdict": "PASS"}],
        "skipped": [{"case_id": "s", "reason": "x"}],
    }
    assert vlexp.verdicts(result) == {"a": "PASS", "s": "SKIPPED"}


def test_save_refuses_to_overwrite(tmp_path):
    path = vlexp.save(tmp_path / "r.json", {"a": 1})
    with pytest.raises(FileExistsError):
        vlexp.save(path, {"a": 2})
    assert vlexp.load(path) == {"a": 1}


def test_prepare_e1_model_plan_is_complete_and_idempotent():
    import prepare_e1_model as prep

    changed = prep.planned_machines(SNAPSHOT)
    assert sorted(changed) == ["sm.order", "sm.refund_request", "sm.seat"]
    added = {
        (m, e["state"], e["event"]): e["outcome"]
        for m, machine in changed.items()
        for e in machine["illegal_events"]
    }
    assert len(prep.ILLEGAL_EVENTS) == 7
    for machine_id, state, event, outcome, _ in prep.ILLEGAL_EVENTS:
        assert added[(machine_id, state, event)] == outcome
    model = {**SNAPSHOT, "state_machines": [
        changed.get(m["id"], m) for m in SNAPSHOT["state_machines"]
    ]}  # fmt: skip
    assert prep.planned_machines(model) == {}
    assert {o["id"] for o in prep.OUTCOMES} == {e[3] for e in prep.ILLEGAL_EVENTS}
