"""Custom derivation methods and LLM report summaries through the API."""

from contextlib import nullcontext
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from trainlab.app import create_app as create_trainlab
from veriloop.adapters.script_compiler import LLMReply, LLMUnavailable
from veriloop.model.codec import load_yaml
from veriloop_api.main import create_app
from veriloop_api.runs import get_transport_factory
from veriloop_api.scripts import get_llm

ROBUST = {
    "key": "robust",
    "name": "健壮边界值",
    "strategy": "bva_robust",
    "params": {"distance": 2},
}
PAIRS = {"key": "pairs", "name": "成对组合", "strategy": "dt_pairwise"}


@pytest.fixture
def lab(tmp_path, submit, approve_all, monkeypatch):
    monkeypatch.setenv("VERILOOP_TRAINLAB_URL", "http://isolated-trainlab")
    app = create_app(f"sqlite:///{tmp_path / 'api.db'}")
    target_app = create_trainlab(str(tmp_path / "lab.db"), test_mode=True)
    model = load_yaml(Path("core/tests/golden/trainlab/model.yaml").read_text(encoding="utf8"))
    with TestClient(target_app) as target, TestClient(app) as client:
        app.dependency_overrides[get_transport_factory] = lambda: lambda _: nullcontext(target)
        model_id = submit(client, model).json()["id"]
        approve_all(client, model_id, model)
        assert (
            client.post(
                f"/api/models/{model_id}/baselines", json={"id": "TL-B1", "approved_by": "负责人"}
            ).status_code
            == 201
        )
        yield app, client, model_id


def _create(client, model_id, definition):
    return client.post(
        f"/api/models/{model_id}/custom-methods",
        json={"created_by": "测试员", "definition": definition},
    )


def test_strategies_and_dry_run(lab):
    _, client, model_id = lab
    keys = {item["key"] for item in client.get("/api/custom-methods/strategies").json()}
    assert keys == {"bva_robust", "dt_pairwise", "ecp_members"}
    report = client.post(f"/api/models/{model_id}/custom-methods/check", json=ROBUST).json()
    assert report["admitted"] and report["case_count"] > 0
    assert [check["code"] for check in report["checks"]] == [f"A{i}" for i in range(1, 9)]
    bad = client.post(f"/api/models/{model_id}/custom-methods/check", json={**ROBUST, "key": "bva"})
    assert bad.json()["admitted"] is False


def test_create_apply_execute_and_metrics_stay_spec008(lab):
    _, client, model_id = lab
    assert _create(client, model_id, {**ROBUST, "key": "rb"}).status_code == 201
    assert _create(client, model_id, {**ROBUST, "key": "rb"}).status_code == 409
    rejected = _create(client, model_id, {**ROBUST, "params": {"distance": 99}})
    assert rejected.status_code == 422 and rejected.json()["admitted"] is False
    assert _create(client, model_id, PAIRS).status_code == 201

    url = "/api/baselines/TL-B1"
    assert client.post(f"{url}/custom-methods/pairs/derivations").status_code == 409
    builtin = client.post(f"{url}/derivations").json()
    before = client.get(f"{url}/metrics").json()
    applied = client.post(f"{url}/custom-methods/pairs/derivations")
    assert applied.status_code == 201, applied.text
    added = applied.json()["added"]
    assert added > 0
    assert client.post(f"{url}/custom-methods/pairs/derivations").status_code == 409
    assert client.post(f"{url}/custom-methods/none/derivations").status_code == 404
    client.post(f"{url}/custom-methods/rb/derivations")

    cases = client.get(f"{url}/test-cases").json()
    custom = [
        row["test_case"] for row in cases if row["test_case"]["derivation"].get("custom_method")
    ]
    assert len(cases) == len(builtin) + len(custom)
    after = client.get(f"{url}/metrics").json()
    boundary = lambda m: next(r for r in m["method_coverage"] if r["key"] == "boundary")["design"]  # noqa: E731
    assert boundary(after) == boundary(before)

    pairs = [case["id"] for case in custom if case["derivation"]["custom_method"] == "pairs"]
    run = client.post(f"{url}/runs", json={"case_ids": pairs})
    assert run.status_code == 201, run.text
    counts = run.json()["counts"]
    # 成对组合会产生模型未声明不可行、但靶场无法构造的条件组合；适配器如实判为前置未满足
    assert counts["PASS"] >= 1 and counts["FAIL"] == counts["ERROR"] == 0
    assert counts["PASS"] + counts["BLOCKED"] == len(pairs)

    listed = client.get(f"/api/models/{model_id}/custom-methods").json()
    assert {row["key"]: row["applied"] for row in listed}["pairs"] == {"TL-B1": added}


class FakeLLM:
    provider, model = "fake", "fake-1"

    def __init__(self, text):
        self.text, self.calls = text, []

    def complete(self, system, user, *, temperature):
        self.calls.append(user)
        if self.text is None:
            raise LLMUnavailable("大模型服务不可用")
        return LLMReply(self.text, 10, 20)


def test_report_summary(lab):
    app, client, _ = lab
    body = {"baseline_id": "TL-B1", "facts": {"pass": 3}}
    app.dependency_overrides[get_llm] = lambda: None
    assert client.post("/api/report-summaries", json=body).status_code == 503
    fake = FakeLLM('{"summary": "总体通过。"}')
    app.dependency_overrides[get_llm] = lambda: fake
    reply = client.post("/api/report-summaries", json=body)
    assert reply.status_code == 200 and reply.json()["summary"] == "总体通过。"
    assert '"pass": 3' in fake.calls[0]
    app.dependency_overrides[get_llm] = lambda: FakeLLM("not json")
    assert client.post("/api/report-summaries", json=body).status_code == 502
    app.dependency_overrides[get_llm] = lambda: FakeLLM(None)
    assert client.post("/api/report-summaries", json=body).status_code == 503
    assert (
        client.post("/api/report-summaries", json={**body, "baseline_id": "nope"}).status_code
        == 404
    )
