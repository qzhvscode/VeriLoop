"""SPEC-009：静态检查 S1～S7、运行时复查、脚本执行与编译。

全部用手工构造的脚本，不调用真实大模型。
"""

import copy
import json
from pathlib import Path

import pytest

from veriloop.adapters.script_compiler import (
    LLMReply,
    LLMUnavailable,
    build_prompt,
    compile_case,
    prompt_version,
)
from veriloop.adapters.trainlab_script import FIXTURES, INTERFACE_BRIEF, ROUTES
from veriloop.execution import Executor, PrepProblem
from veriloop.execution.script import ScriptTarget, check_script, normalize_path
from veriloop.model.codec import load_yaml
from veriloop.model.execution import Prep
from veriloop.model.schema import ConstraintModel, TestCase
from veriloop.model.script import CompiledScript

MODEL = ConstraintModel.model_validate(
    load_yaml(Path("core/tests/golden/trainlab/model.yaml").read_text(encoding="utf-8"))
)
OBSERVATIONS = {o.id for o in MODEL.observations}

CASE = TestCase(
    id="TC-dom.seat_class-ECP-02",
    method="ECP",
    constraint="dom.seat_class",
    requirements=["REQ-ORD-05"],
    derivation={"partition": "invalid"},
    derivation_key="k",
    inputs={"var.seat_class": "硬座"},
    preconditions=[],
    expected="out.reject_req_ord_05",
    baseline="TL-B1",
)

GOOD = {
    "case_id": CASE.id,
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
        "save": {"order_id": "/id"},
    },
    "after": [
        {"name": "读取订单", "method": "GET", "path": "/__test__/observations",
         "params": {"order_id": "{{saved.order_id}}"}},
    ],
    "observe": [{"target": "order.status", "from": "request", "pointer": "/status"}],
}  # fmt: skip


def script(**changes) -> CompiledScript:
    data = copy.deepcopy(GOOD)
    data.update(changes)
    return CompiledScript.model_validate(data)


def rules(s: CompiledScript, case: TestCase = CASE) -> set[str]:
    return {
        i.rule for i in check_script(s, case, OBSERVATIONS, routes=ROUTES, fixtures=FIXTURES.keys())
    }


def test_good_script_passes_and_round_trips():
    s = script()
    assert rules(s) == set()
    assert s.dump()["request"]["json"]["seat_class"] == "{{inputs.var.seat_class}}"
    assert s.dump()["observe"][0]["from"] == "request"


def test_s1_case_id_names_and_sources():
    assert rules(script(case_id="TC-other")) == {"S1"}
    dup = copy.deepcopy(GOOD["setup"])
    dup[1]["name"] = "设置初始时钟"
    assert rules(script(setup=dup)) == {"S1"}
    named = copy.deepcopy(GOOD["after"])
    named[0]["name"] = "request"
    assert "S1" in rules(script(after=named))
    bare = [{"target": "order.status", "from": "after", "pointer": "/status"}]
    assert rules(script(observe=bare)) == {"S1"}
    from_setup = [{"target": "order.status", "from": "重置靶场", "pointer": "/status"}]
    assert rules(script(observe=from_setup)) == {"S1"}


def test_s2_rejects_fault_switch_and_unknown_paths():
    faults = copy.deepcopy(GOOD["setup"])
    faults.append({"name": "开故障", "method": "POST", "path": "/__test__/faults",
                   "json": {"faults": {"F-01": True}}})  # fmt: skip
    assert rules(script(setup=faults)) == {"S2"}
    wrong_method = copy.deepcopy(GOOD["setup"])
    wrong_method[1]["method"] = "GET"
    assert rules(script(setup=wrong_method)) == {"S2"}
    unknown = copy.deepcopy(GOOD["after"])
    unknown[0]["path"] = "/api/admin"
    assert rules(script(after=unknown)) == {"S2"}
    whole = copy.deepcopy(GOOD["after"])
    whole[0]["path"] = "/{{saved.order_id}}"
    assert "S2" in rules(script(after=whole))


def test_s3_reads_must_be_get():
    after = copy.deepcopy(GOOD["after"])
    after[0].update(method="POST", path="/__test__/reset")
    assert rules(script(after=after)) == {"S3"}
    before = [{"name": "前置读取", "method": "POST", "path": "/__test__/reset"}]
    assert rules(script(before=before)) == {"S3"}


def test_s4_input_must_be_referenced_not_copied():
    request = copy.deepcopy(GOOD["request"])
    request["json"]["seat_class"] = "硬座"
    assert rules(script(request=request)) == {"S4"}
    request["json"]["seat_class"] = "二等座"
    assert rules(script(request=request)) == {"S4"}


def test_s5_fixtures_and_saved_order():
    request = copy.deepcopy(GOOD["request"])
    request["json"]["account_id"] = "{{fixture.unknown}}"
    assert rules(script(request=request)) == {"S5"}
    request = copy.deepcopy(GOOD["request"])
    request["path"] = "/api/orders"
    request["json"]["number"] = "{{saved.not_yet}}"
    assert rules(script(request=request)) == {"S5"}


def test_s6_targets_declared_and_unique():
    unknown = [{"target": "order.secret", "from": "request", "pointer": "/x"}]
    assert rules(script(observe=unknown)) == {"S6"}
    twice = [
        {"target": "order.status", "from": "request", "pointer": "/status"},
        {"target": "order.status", "from": "读取订单", "pointer": "/status"},
    ]
    assert rules(script(observe=twice)) == {"S6"}


def test_s7_absolute_urls_and_hosts():
    request = copy.deepcopy(GOOD["request"])
    request["path"] = "http://127.0.0.1:8100/api/orders"
    assert "S7" in rules(script(request=request))
    request = copy.deepcopy(GOOD["request"])
    request["json"]["number"] = "localhost:8100"
    assert rules(script(request=request)) == {"S7"}


def test_invalid_structure_is_not_a_script():
    with pytest.raises(ValueError):
        CompiledScript.model_validate({**GOOD, "assertions": []})
    with pytest.raises(ValueError):
        CompiledScript.model_validate({k: v for k, v in GOOD.items() if k != "request"})


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("/api/orders/1", "/api/orders/1"),
        ("/api/orders/1/../../../__test__/faults", "/__test__/faults"),
        ("/api/orders/1/../../__test__/faults", "/api/__test__/faults"),
        ("/api/orders/%2e%2e/%2e%2e/__test__/faults", "/__test__/faults"),
        ("/api/orders/%252e%252e/%252e%252e/__test__/faults", "/__test__/faults"),
        ("//evil/api", None),
        ("http://evil/api", None),
        ("/api/orders?x=1", None),
        ("/api\\orders", None),
    ],
)
def test_normalize_path(raw, expected):
    assert normalize_path(raw) == expected


# ---------------------------------------------------------------------------
# 执行
# ---------------------------------------------------------------------------


class FakeResponse:
    def __init__(self, status_code, body):
        self.status_code, self._body = status_code, body
        self.text = json.dumps(body, ensure_ascii=False)

    def json(self):
        return self._body


class FakeClient:
    def __init__(self, responses=None):
        self.sent: list[tuple[str, str, dict]] = []
        self.responses = responses or {}

    def request(self, method, url, **kwargs):
        self.sent.append((method, url, kwargs))
        return self.responses.get((method, url), FakeResponse(200, {"ok": True}))


class TransportBoom(Exception):
    pass


class TimeoutBoom(TransportBoom):
    pass


def target(client, s):
    return ScriptTarget(
        client,
        {CASE.id: s},
        routes=ROUTES,
        fixtures=FIXTURES,
        transport_error=TransportBoom,
        timeout_error=TimeoutBoom,
    )


def test_script_target_substitutes_and_observes():
    client = FakeClient(
        {
            ("POST", "/api/orders"): FakeResponse(422, {"code": "SEAT_CLASS_INVALID", "id": 7}),
            ("GET", "/__test__/observations"): FakeResponse(200, {"locked_seat_count": 0}),
        }
    )
    s = script(
        observe=[
            {"target": "order.status", "from": "request", "pointer": "/missing"},
            {"target": "order.locked_seat_count_diff",
             "diff": [{"from": "读取订单", "pointer": "/locked_seat_count"},
                      {"from": "request", "pointer": "/id"}]},
        ]
    )  # fmt: skip
    lab = target(client, s)
    prep = Prep(status="ready")
    state = lab.prepare(CASE, prep)
    actual = lab.observe(CASE, state, prep)
    order = next(kw for method, url, kw in client.sent if url == "/api/orders")
    assert order["json"]["seat_class"] == "硬座"
    assert order["json"]["passenger_ids"] == [1]
    assert order["json"]["account_id"] == 1
    assert [s.name for s in prep.steps] == ["设置初始时钟", "重置靶场"]
    assert actual.http_status == 422 and actual.error_code == "SEAT_CLASS_INVALID"
    assert actual.observed == {"order.locked_seat_count_diff": "-7"}
    assert "order.status" not in actual.observed
    assert client.sent[-1][2]["params"] == {"order_id": 7}


def test_fixture_with_variable_is_bound():
    request = copy.deepcopy(GOOD["request"])
    request["json"]["note"] = "{{fixture.fare}}"
    lab = target(FakeClient(), script(request=request))
    prep = Prep(status="ready")
    lab.prepare(CASE, prep)
    assert prep.bindings == {"var.fare": "124.80"}


@pytest.mark.parametrize(
    "path",
    [
        "/api/orders/{{saved.p}}/cancel",
        "/api/orders/{{saved.p}}",
    ],
)
@pytest.mark.parametrize(
    "value",
    ["1/../../__test__/faults", "%2e%2e/%2e%2e/__test__/faults", "http://evil:1/x"],
)
def test_runtime_recheck_blocks_fault_switch(path, value):
    """SPEC-009 v0.2 第 4 节：占位符替换出的白名单外路径一律不发出。"""
    setup = copy.deepcopy(GOOD["setup"])
    setup.append({"name": "保存路径", "method": "GET", "path": "/api/tickets",
                  "save": {"p": "/p"}})  # fmt: skip
    request = {"name": "被测请求", "method": "POST", "path": path}
    client = FakeClient({("GET", "/api/tickets"): FakeResponse(200, {"p": value})})
    s = CompiledScript.model_validate({**GOOD, "setup": setup, "request": request})
    lab = target(client, s)
    result = Executor(MODEL, lab, lambda *_: None).run(CASE)
    assert result.prep.status == "failed"
    assert result.prep.failure.kind == "precondition_unmet"
    assert "运行时复查不通过" in result.prep.failure.message
    assert all("faults" not in url and "evil" not in url for _, url, _ in client.sent)


def test_setup_failure_kinds():
    client = FakeClient({("POST", "/__test__/reset"): FakeResponse(500, {})})
    with pytest.raises(PrepProblem) as info:
        target(client, script()).prepare(CASE, Prep(status="ready"))
    assert info.value.kind == "environment_error"
    setup = copy.deepcopy(GOOD["setup"])
    setup.append({"name": "取消", "method": "POST", "path": "/api/orders/1/cancel"})
    client = FakeClient({("POST", "/api/orders/1/cancel"): FakeResponse(409, {})})
    with pytest.raises(PrepProblem) as info:
        target(client, script(setup=setup)).prepare(CASE, Prep(status="ready"))
    assert info.value.kind == "precondition_unmet"


def test_request_transport_errors():
    class Boom(FakeClient):
        def request(self, method, url, **kwargs):
            if url == "/api/orders":
                raise TimeoutBoom()
            return super().request(method, url, **kwargs)

    lab = target(Boom(), script())
    prep = Prep(status="ready")
    actual = lab.observe(CASE, lab.prepare(CASE, prep), prep)
    assert actual.transport == "timeout"


# ---------------------------------------------------------------------------
# 编译
# ---------------------------------------------------------------------------


class FakeLLM:
    provider = "fake"
    model = "fake-model"

    def __init__(self, text=None, error=False):
        self.text = text if text is not None else json.dumps(GOOD, ensure_ascii=False)
        self.error = error
        self.prompts: list[tuple[str, str]] = []

    def complete(self, system, user, *, temperature):
        self.prompts.append((system, user))
        if self.error:
            raise LLMUnavailable("down")
        return LLMReply(text=self.text, input_tokens=120, output_tokens=80)


def compile_with(llm):
    return compile_case(CASE, MODEL, llm, interface=INTERFACE_BRIEF, fixtures=FIXTURES)


def test_prompt_excludes_expected_and_fault_switches():
    system, user = build_prompt(CASE, MODEL, interface=INTERFACE_BRIEF, fixtures=FIXTURES)
    text = system + user
    assert CASE.expected not in text
    assert "SEAT_CLASS_INVALID" not in text
    assert "faults" not in text and "故障开关" not in text
    assert "assertions" not in user and "expr" not in user
    for outcome in MODEL.outcomes:
        assert outcome.id not in text
    assert "order.status" in user and "var.seat_class" in user


def test_compile_ok_records_provenance():
    llm = FakeLLM()
    outcome = compile_with(llm)
    assert outcome.result == "ok" and outcome.script is not None
    assert (outcome.provider, outcome.model) == ("fake", "fake-model")
    assert (outcome.input_tokens, outcome.output_tokens) == (120, 80)
    assert outcome.temperature == 0.0
    assert outcome.prompt_version == prompt_version()
    assert outcome.prompt_version.startswith("compile_script.md@")


def test_compile_invalid_output_is_not_repaired():
    fenced = "```json\n" + json.dumps(GOOD, ensure_ascii=False) + "\n```"
    for text in (fenced, "{}", json.dumps({**GOOD, "assertions": []})):
        outcome = compile_with(FakeLLM(text=text))
        assert outcome.result == "invalid_output" and outcome.script is None


def test_compile_offline_and_service_error():
    offline = compile_with(None)
    assert offline.result == "service_error" and offline.provider is None
    assert "手写适配层" in offline.detail
    down = compile_with(FakeLLM(error=True))
    assert down.result == "service_error" and down.input_tokens is None
