"""T16.4 / SPEC-009：编译 → 静态检查 → 审查 → executor=script 运行 → M2 判定，用替身模拟大模型。"""

import copy
import json
import logging
import os
from contextlib import nullcontext
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import inspect, select, text
from sqlalchemy.orm import Session

from trainlab.app import create_app as create_lab
from veriloop.adapters.script_compiler import LLMReply, LLMUnavailable
from veriloop.model.codec import load_yaml
from veriloop_api.db.models import BaselineRow, DerivationRow, ModelRow, ScriptRow
from veriloop_api.db.models import TestCaseRow as CaseRow
from veriloop_api.llm import OpenAICompatibleLLM, load_llm_settings
from veriloop_api.main import create_app
from veriloop_api.runs import get_transport_factory
from veriloop_api.scripts import get_llm

SECRET = "sk-test-DO-NOT-LEAK-0123456789"


def case(case_id, domain, variable, value, expected):
    return {
        "id": case_id,
        "method": "ECP",
        "constraint": domain,
        "requirements": [],
        "derivation": {},
        "derivation_key": case_id,
        "inputs": {variable: value},
        "preconditions": [],
        "expected": expected,
        "baseline": "TL-B1",
    }


SEAT = case("s1", "dom.seat_class", "var.seat_class", "硬座", "out.reject_req_ord_05")
COUNT = case("p6", "dom.passenger_count", "var.passenger_count", "6", "out.reject_req_ord_01")

SCRIPT = {
    "case_id": "s1",
    "setup": [
        {"name": "设置初始时钟", "method": "POST", "path": "/__test__/clock",
         "json": {"set_time": "{{fixture.now}}"}},
        {"name": "重置靶场", "method": "POST", "path": "/__test__/reset"},
    ],
    "request": {
        "name": "下单", "method": "POST", "path": "/api/orders",
        "json": {
            "account_id": "{{fixture.account_id}}",
            "number": "{{fixture.number}}",
            "travel_date": "{{fixture.travel_date}}",
            "origin": "{{fixture.origin}}",
            "destination": "{{fixture.destination}}",
            "seat_class": "{{inputs.var.seat_class}}",
            "passenger_ids": ["{{fixture.passenger_id}}"],
        },
    },
    "observe": [{"target": "order.status", "from": "request", "pointer": "/status"}],
}  # fmt: skip


class FakeLLM:
    provider = "fake"
    model = "fake-model"

    def __init__(self, *texts):
        self.texts = list(texts)
        self.prompts = []

    def complete(self, system, user, *, temperature):
        self.prompts.append(system + user)
        text_ = self.texts.pop(0)
        if text_ is None:
            raise LLMUnavailable("down")
        return LLMReply(text=text_, input_tokens=100, output_tokens=50)


@pytest.fixture
def env(tmp_path, monkeypatch):
    monkeypatch.setenv("VERILOOP_TRAINLAB_URL", "http://isolated-trainlab")
    monkeypatch.delenv("VL_LLM_API_KEY", raising=False)
    db_url = os.environ.get("VERILOOP_T1604_TEST_DB_URL", f"sqlite:///{tmp_path / 'api.db'}")
    app = create_app(db_url)
    lab = create_lab(str(tmp_path / "lab.db"), test_mode=True)
    with TestClient(lab) as target, TestClient(app) as client:
        app.dependency_overrides[get_transport_factory] = lambda: lambda _: nullcontext(target)
        model = load_yaml(Path("core/tests/golden/trainlab/model.yaml").read_text(encoding="utf8"))
        with Session(app.state.engine) as session, session.begin():
            session.add(ModelRow(id="model", document=model))
            session.flush()
            session.add(
                BaselineRow(
                    id="TL-B1",
                    model_id="model",
                    created_at="2026",
                    approved_by="test",
                    content_hash="0" * 64,
                    snapshot=model,
                )
            )
            session.flush()
            session.add(DerivationRow(baseline_id="TL-B1"))
            for position, item in enumerate([SEAT, COUNT]):
                session.add(
                    CaseRow(
                        baseline_id="TL-B1", case_id=item["id"], position=position, content=item
                    )
                )
        yield app, client


def use(app, llm):
    app.dependency_overrides[get_llm] = lambda: llm


ROOT = "/api/baselines/TL-B1/test-cases"


def test_compiler_fixture_for_repeated_refund_keeps_request_and_oracle_separate(env):
    app, client = env
    case_id = "TC-dt.refund_fee-DT-01"
    table_case = {
        **SEAT,
        "id": case_id,
        "method": "DT",
        "constraint": "dt.refund_fee",
        "inputs": {},
        "derivation": {"rule": "R1", "conditions": {"C1": "否"}},
        "derivation_key": "table-repeat",
        "expected": "out.reject_req_rfd_01",
    }
    with Session(app.state.engine) as session, session.begin():
        session.add(CaseRow(baseline_id="TL-B1", case_id=case_id, position=2, content=table_case))
    order = {
        **SCRIPT["request"],
        "json": {**SCRIPT["request"]["json"], "seat_class": "{{fixture.seat_class}}"},
        "save": {"order_id": "/id"},
    }
    refund = "/api/tickets/{{saved.ticket_id}}/refund"
    observations = {
        "method": "GET",
        "path": "/__test__/observations",
        "params": {"ticket_id": "{{saved.ticket_id}}"},
    }
    script = {
        "case_id": case_id,
        "setup": [
            *SCRIPT["setup"],
            order,
            {"name": "支付", "method": "POST", "path": "/api/orders/{{saved.order_id}}/pay"},
            {
                "name": "出票",
                "method": "GET",
                "path": "/api/tickets",
                "save": {"ticket_id": "/0/id"},
            },
            {
                "name": "设定申请时刻",
                "method": "POST",
                "path": "/__test__/clock",
                "json": {"set_time": "{{fixture.refund_table_repeat_at}}"},
            },
            {"name": "首次申请", "method": "POST", "path": refund},
        ],
        "before": [{"name": "申请前", **observations}],
        "request": {"name": "再次申请", "method": "POST", "path": refund},
        "after": [{"name": "申请后", **observations}],
        "observe": [
            {
                "target": "refund.new_request_count",
                "diff": [
                    {"from": "申请后", "pointer": "/refund_request_count"},
                    {"from": "申请前", "pointer": "/refund_request_count"},
                ],
            }
        ],
    }
    fake = FakeLLM(json.dumps(script))
    use(app, fake)
    compiled = client.post(f"{ROOT}/{case_id}/scripts")
    assert compiled.status_code == 201 and compiled.json()["status"] == "draft", compiled.text
    assert "{{fixture.refund_table_repeat_at}}" in fake.prompts[0]
    assert "out.reject_req_rfd_01" not in fake.prompts[0]
    assert "REFUND_NOT_ALLOWED" not in fake.prompts[0]
    script_id = compiled.json()["id"]
    assert (
        client.post(
            f"/api/scripts/{script_id}/approve", json={"reviewer": "test", "comment": ""}
        ).status_code
        == 200
    )
    run = client.post(
        "/api/baselines/TL-B1/runs", json={"executor": "script", "case_ids": [case_id]}
    ).json()
    assert run["counts"]["PASS"] == 1, run


def test_offline_compile_is_503_and_recorded(env):
    _, client = env
    response = client.post(f"{ROOT}/s1/scripts")
    assert response.status_code == 503
    body = response.json()
    assert "手写适配层" in body["detail"]
    assert body["compilation"]["result"] == "service_error"
    assert body["compilation"]["provider"] is None and body["compilation"]["script_id"] is None
    assert client.get(f"{ROOT}/s1/scripts").json() == []
    records = client.get(f"{ROOT}/s1/compilations").json()
    assert [r["result"] for r in records] == ["service_error"]


def test_invalid_output_is_422_without_version(env):
    app, client = env
    use(app, FakeLLM("not json", json.dumps({**SCRIPT, "assertions": []})))
    for _ in range(2):
        response = client.post(f"{ROOT}/s1/scripts")
        assert response.status_code == 422
        assert response.json()["compilation"]["result"] == "invalid_output"
    assert client.get(f"{ROOT}/s1/scripts").json() == []
    records = client.get(f"{ROOT}/s1/compilations").json()
    assert [r["result"] for r in records] == ["invalid_output", "invalid_output"]
    assert all(r["input_tokens"] == 100 for r in records)


def test_static_check_rejection_is_201_rejected_and_not_reviewable(env):
    app, client = env
    bad = copy.deepcopy(SCRIPT)
    bad["setup"].append({"name": "开故障", "method": "POST", "path": "/__test__/faults",
                         "json": {"faults": {"F-01": True}}})  # fmt: skip
    use(app, FakeLLM(json.dumps(bad, ensure_ascii=False)))
    response = client.post(f"{ROOT}/s1/scripts")
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["status"] == "rejected" and body["version"] == 1
    assert body["compilation"]["result"] == "ok"
    assert {i["rule"] for i in body["check_issues"]} == {"S2"}
    approve = client.post(f"/api/scripts/{body['id']}/approve", json={"reviewer": "工程师"})
    assert approve.status_code == 409


def test_compile_review_run_and_judge(env):
    app, client = env
    fake = FakeLLM(*(json.dumps(SCRIPT, ensure_ascii=False) for _ in range(3)))
    use(app, fake)
    first = client.post(f"{ROOT}/s1/scripts").json()
    assert first["status"] == "draft" and first["check_issues"] == []
    assert first["compilation"]["model"] == "fake-model"
    assert first["compilation"]["script_id"] == first["id"]
    assert "out.reject_req_ord_05" not in fake.prompts[0]

    # 未批准的脚本不运行：用例计为 SKIPPED。
    run = client.post("/api/baselines/TL-B1/runs", json={"executor": "script"}).json()
    assert run["executor"] == "script" and run["status"] == "finished"
    assert run["counts"]["SKIPPED"] == 2
    assert {s["reason"] for s in run["skipped"]} == {"无已批准的脚本"}

    # 驳回必须填写意见。
    assert (
        client.post(f"/api/scripts/{first['id']}/reject", json={"reviewer": "工程师"}).status_code
        == 422
    )
    approved = client.post(
        f"/api/scripts/{first['id']}/approve", json={"reviewer": "工程师", "comment": "核对通过"}
    )
    assert approved.status_code == 200
    assert approved.json()["review"]["reviewer"] == "工程师"
    assert (
        client.post(f"/api/scripts/{first['id']}/approve", json={"reviewer": "x"}).status_code
        == 409
    )

    # 版本 2 留在草稿，版本 3 被驳回；运行仍用最新已批准的版本 1。
    second = client.post(f"{ROOT}/s1/scripts").json()
    third = client.post(f"{ROOT}/s1/scripts").json()
    assert (second["version"], third["version"]) == (2, 3)
    rejected = client.post(
        f"/api/scripts/{third['id']}/reject", json={"reviewer": "工程师", "comment": "不需要"}
    )
    assert rejected.json()["status"] == "rejected"
    versions = client.get(f"{ROOT}/s1/scripts").json()
    assert [v["version"] for v in versions] == [3, 2, 1]

    run = client.post("/api/baselines/TL-B1/runs", json={"executor": "script"}).json()
    assert run["counts"]["PASS"] == 1, run
    assert run["skipped"] == [{"case_id": "p6", "reason": "无已批准的脚本"}]
    executions = client.get(f"/api/runs/{run['id']}/executions").json()
    assert len(executions) == 1
    record = executions[0]
    assert (record["script_id"], record["script_version"]) == (first["id"], 1)
    assert record["actual"]["error_code"] == "SEAT_CLASS_INVALID"
    assert record["verdict"] == "PASS"

    # 手写适配层的运行照旧，执行记录中脚本字段为空。
    adapter = client.post("/api/baselines/TL-B1/runs", json={"case_ids": ["p6"]}).json()
    assert adapter["executor"] == "adapter" and adapter["counts"]["PASS"] == 1
    assert client.get(f"/api/runs/{adapter['id']}/executions").json()[0]["script_id"] is None

    # 已有脚本时不能替换用例。
    replace = client.post("/api/baselines/TL-B1/derivations?replace=true")
    assert replace.status_code == 409


def test_unknown_resources(env):
    _, client = env
    assert client.post("/api/baselines/none/test-cases/s1/scripts").status_code == 404
    assert client.get(f"{ROOT}/missing/scripts").status_code == 404
    assert client.get(f"{ROOT}/missing/compilations").status_code == 404
    assert client.get("/api/scripts/none").status_code == 404
    assert client.post("/api/scripts/none/approve", json={"reviewer": "x"}).status_code == 404


def test_offline_mode_keeps_approved_scripts_runnable(env):
    app, client = env
    use(app, FakeLLM(json.dumps(SCRIPT, ensure_ascii=False)))
    script = client.post(f"{ROOT}/s1/scripts").json()
    client.post(f"/api/scripts/{script['id']}/approve", json={"reviewer": "工程师"})
    app.dependency_overrides.pop(get_llm)  # 回到真实配置：没有密钥
    assert client.post(f"{ROOT}/s1/scripts").status_code == 503
    run = client.post(
        "/api/baselines/TL-B1/runs", json={"executor": "script", "case_ids": ["s1"]}
    ).json()
    assert run["counts"]["PASS"] == 1


def test_secret_never_stored_logged_or_returned(env, monkeypatch, caplog):
    app, client = env
    monkeypatch.setenv("VL_LLM_API_KEY", SECRET)
    monkeypatch.setenv("VL_LLM_BASE_URL", "http://127.0.0.1:9")
    caplog.set_level(logging.DEBUG)
    response = client.post(f"{ROOT}/s1/scripts")
    assert response.status_code == 503
    assert SECRET not in response.text
    assert SECRET not in caplog.text
    with app.state.engine.connect() as connection:
        for table in inspect(connection).get_table_names():
            for row in connection.execute(text(f"SELECT * FROM {table}")):
                assert SECRET not in str(row)
    records = client.get(f"{ROOT}/s1/compilations").json()
    assert records[0]["provider"] and SECRET not in json.dumps(records)
    with Session(app.state.engine) as session:
        assert session.scalar(select(ScriptRow.id)) is None


def test_settings_and_http_adapter():
    assert load_llm_settings({}) is None
    settings = load_llm_settings({"VL_LLM_API_KEY": SECRET, "VL_LLM_MODEL": "m"})
    assert SECRET not in repr(settings)
    seen = {}

    def handler(request: httpx.Request):
        seen["auth"] = request.headers["Authorization"]
        seen["body"] = json.loads(request.content)
        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"content": "{}"}}],
                "usage": {"prompt_tokens": 11, "completion_tokens": 7},
            },
        )

    llm = OpenAICompatibleLLM(settings, transport=httpx.MockTransport(handler))
    reply = llm.complete("s", "u", temperature=0)
    assert (reply.text, reply.input_tokens, reply.output_tokens) == ("{}", 11, 7)
    assert seen["auth"] == f"Bearer {SECRET}" and seen["body"]["temperature"] == 0
    assert SECRET not in repr(llm)

    def failing(request):
        return httpx.Response(401, text=f"bad key {SECRET}")

    with pytest.raises(LLMUnavailable) as info:
        OpenAICompatibleLLM(settings, transport=httpx.MockTransport(failing)).complete(
            "s", "u", temperature=0
        )
    assert SECRET not in str(info.value)

    def no_usage(request):
        return httpx.Response(200, json={"choices": [{"message": {"content": "{}"}}]})

    reply = OpenAICompatibleLLM(settings, transport=httpx.MockTransport(no_usage)).complete(
        "s", "u", temperature=0
    )
    assert reply.input_tokens is None and reply.output_tokens is None
