import os
from concurrent.futures import ThreadPoolExecutor
from contextlib import nullcontext
from pathlib import Path
from threading import Event

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from trainlab.app import create_app as create_lab
from veriloop.model.codec import load_yaml
from veriloop.model.execution import Verdict
from veriloop_api.db.models import (
    BaselineRow,
    DerivationRow,
    ExecutionRow,
    ModelRow,
    RequirementRow,
)
from veriloop_api.db.models import TestCaseRow as CaseRow
from veriloop_api.main import create_app
from veriloop_api.runs import get_judge, get_transport_factory
from veriloop_api.trace_routes import get_coverage_gaps, get_trace


def content(case_id, domain, variable, value, expected):
    return {
        "id": case_id,
        "method": "BVA",
        "constraint": domain,
        "requirements": [],
        "derivation": {},
        "derivation_key": case_id,
        "inputs": {variable: value},
        "preconditions": [],
        "expected": expected,
        "baseline": "TL-B1",
    }


@pytest.fixture
def env(tmp_path, monkeypatch):
    monkeypatch.setenv("VERILOOP_TRAINLAB_URL", "http://isolated-trainlab")
    db_url = os.environ.get("VERILOOP_T1302_TEST_DB_URL", f"sqlite:///{tmp_path / 'api.db'}")
    app = create_app(db_url)
    lab = create_lab(str(tmp_path / "lab.db"), test_mode=True)
    with TestClient(lab) as target, TestClient(app) as client:
        app.dependency_overrides[get_transport_factory] = lambda: lambda _: nullcontext(target)
        model = load_yaml(Path("core/tests/golden/trainlab/model.yaml").read_text(encoding="utf8"))
        cases = [
            content("p1", "dom.passenger_count", "var.passenger_count", "1", "out.order_created"),
            content(
                "p6", "dom.passenger_count", "var.passenger_count", "6", "out.reject_req_ord_01"
            ),
            content("r1", "dom.refund_lead", "var.refund_lead", "2880", "out.refund_rate5"),
            content("r0", "dom.refund_lead", "var.refund_lead", "0", "out.reject_req_rfd_01"),
            content("unsupported", "dom.other", "var.other", "1", "out.order_created"),
        ]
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
            for position, item in enumerate(cases):
                session.add(
                    CaseRow(
                        baseline_id="TL-B1", case_id=item["id"], position=position, content=item
                    )
                )
        yield app, client, target


def test_run_real_trainlab_and_record_observations(env):
    app, client, _ = env
    response = client.post("/api/baselines/TL-B1/runs")
    assert response.status_code == 201, response.text
    run = response.json()
    assert run["status"] == "finished" and run["counts"]["PASS"] == 4
    assert run["counts"]["SKIPPED"] == 1
    rows = client.get(f"/api/runs/{run['id']}/executions").json()
    assert len(rows) == 4
    by_id = {row["case_id"]: row for row in rows}
    assert by_id["p1"]["actual"]["http_status"] == 201
    assert by_id["p1"]["actual"]["observed"]["order.locked_seat_count_diff"] == "0"
    assert by_id["p6"]["actual"]["error_code"] == "PASSENGER_COUNT_INVALID"
    assert by_id["r1"]["actual"]["observed"]["refund.fee"] == "6.00"
    assert by_id["r1"]["actual"]["observed"]["seat.status"] == "可售"
    assert by_id["r0"]["actual"]["observed"]["refund.new_request_count"] == "0"
    assert all(row["verdict"] == "PASS" for row in rows)
    assert client.post("/api/baselines/TL-B1/derivations?replace=true").status_code == 409
    assert client.get(f"/api/runs/{run['id']}").json()["counts"] == run["counts"]
    assert client.get("/api/baselines/TL-B1/runs").json()[0]["id"] == run["id"]
    with pytest.raises(IntegrityError), Session(app.state.engine) as session, session.begin():
        original = session.scalar(select(ExecutionRow).where(ExecutionRow.run_id == run["id"]))
        session.add(
            ExecutionRow(
                id="duplicate", run_id=run["id"], case_pk=original.case_pk, started_at="2026"
            )
        )
        session.flush()


def test_judge_injection_and_missing_cases(env):
    app, client, _ = env
    app.dependency_overrides[get_judge] = lambda: (
        lambda *_: Verdict(verdict="PASS", reason="test", message="test", checks=[])
    )
    missing = client.post("/api/baselines/TL-B1/runs", json={"case_ids": ["missing"]})
    assert missing.status_code == 404 and missing.json()["detail"]["missing_case_ids"] == [
        "missing"
    ]
    response = client.post("/api/baselines/TL-B1/runs", json={"case_ids": ["p1"]})
    assert response.status_code == 201 and response.json()["counts"]["PASS"] == 1


def test_empty_case_selection_finishes_without_executions(env):
    _, client, _ = env
    response = client.post("/api/baselines/TL-B1/runs", json={"case_ids": []})
    assert response.status_code == 201
    run = response.json()
    assert run["status"] == "finished" and run["selected_case_ids"] == []
    assert sum(run["counts"].values()) == 0
    assert client.get(f"/api/runs/{run['id']}/executions").json() == []


def test_unclear_requirements_are_scoped_and_captured_once_per_run(env):
    app, client, _ = env
    with Session(app.state.engine) as session, session.begin():
        model = session.get(ModelRow, "model")
        session.add(ModelRow(id="other", document=model.document))
        session.flush()
        session.add_all(
            [
                RequirementRow(model_id="model", item_id="REQ-ORD-01", text="one", status="需澄清"),
                RequirementRow(model_id="model", item_id="REQ-ORD-02", text="two"),
                RequirementRow(
                    model_id="other", item_id="REQ-ORD-03", text="other", status="需澄清"
                ),
            ]
        )
        for case_id, requirement in (("p1", "REQ-ORD-01"), ("p6", "REQ-ORD-02")):
            row = session.scalar(select(CaseRow).where(CaseRow.case_id == case_id))
            row.content = {**row.content, "requirements": [requirement]}

    seen = []

    def oracle(case, _model, _prep, _actual, unclear_requirements):
        seen.append(unclear_requirements)
        if len(seen) == 1:
            response = client.post(
                "/api/models/model/requirements/REQ-ORD-02/clarification",
                json={"question": "运行开始后再澄清"},
            )
            assert response.status_code == 200
        unclear = not unclear_requirements.isdisjoint(case.requirements)
        return Verdict(
            verdict="INCONCLUSIVE" if unclear else "PASS",
            reason="REQUIREMENT_UNCLEAR" if unclear else "test",
            message="test",
            checks=[],
        )

    app.dependency_overrides[get_judge] = lambda: oracle
    first = client.post("/api/baselines/TL-B1/runs", json={"case_ids": ["p1", "p6"]})
    assert first.status_code == 201
    assert first.json()["counts"]["INCONCLUSIVE"] == 1
    assert first.json()["counts"]["PASS"] == 1
    assert seen == [frozenset({"REQ-ORD-01"})] * 2
    second = client.post("/api/baselines/TL-B1/runs", json={"case_ids": ["p6"]})
    assert second.status_code == 201 and second.json()["counts"]["INCONCLUSIVE"] == 1
    assert seen[-1] == frozenset({"REQ-ORD-01", "REQ-ORD-02"})
    execution = client.get(f"/api/runs/{second.json()['id']}/executions").json()[0]
    assert execution["verdict_detail"]["reason"] == "REQUIREMENT_UNCLEAR"


@pytest.mark.parametrize("case_id", ["p1", "r1"])
def test_fixture_fare_does_not_come_from_trainlab(env, case_id):
    app, client, target = env
    posts = []

    class WrongFare:
        def post(self, url, **kwargs):
            posts.append(url)
            response = target.post(url, **kwargs)
            if case_id == "p1" and url == "/api/orders" and response.status_code == 201:
                return httpx.Response(201, json={**response.json(), "amount": "130.00"})
            return response

        def get(self, url, **kwargs):
            response = target.get(url, **kwargs)
            if url == "/api/tickets":
                return httpx.Response(
                    200, json=[{**row, "price": "130.00"} for row in response.json()]
                )
            return response

    def oracle(_case, _model, prep, actual, _unclear):
        if case_id == "r1":
            assert prep.failure.kind == "precondition_unmet" and actual is None
            return Verdict(
                verdict="BLOCKED", reason="PREP_PRECONDITION", message="票价不一致", checks=[]
            )
        assert prep.bindings["var.fare"] == "124.80"
        assert actual.observed["order.amount"] == "130.00"
        raise NotImplementedError

    app.dependency_overrides[get_transport_factory] = lambda: lambda _: nullcontext(WrongFare())
    app.dependency_overrides[get_judge] = lambda: oracle
    run = client.post("/api/baselines/TL-B1/runs", json={"case_ids": [case_id]}).json()
    assert run["status"] == "finished"
    row = client.get(f"/api/runs/{run['id']}/executions").json()[0]
    assert posts.count("/api/orders") == 1
    if case_id == "r1":
        assert row["verdict"] == "BLOCKED"
        assert row["actual"] is None
        assert "var.fare" not in row["prep"]["bindings"]
        assert all(value in row["prep"]["failure"]["message"] for value in ("124.80", "130.00"))
        assert not any(path.endswith("/refund") for path in posts)
    else:
        assert not any(path.endswith("/cancel") for path in posts)


def test_run_requires_derivation_and_configured_target(env, monkeypatch):
    app, client, _ = env
    with Session(app.state.engine) as session, session.begin():
        session.execute(delete(DerivationRow).where(DerivationRow.baseline_id == "TL-B1"))
    response = client.post("/api/baselines/TL-B1/runs", json={"case_ids": ["p1"]})
    assert response.status_code == 409 and "尚未推导" in response.json()["detail"]
    monkeypatch.delenv("VERILOOP_TRAINLAB_URL")
    assert client.post("/api/baselines/TL-B1/runs").status_code == 503


def test_unsupported_only_run_still_resets_without_execution(env):
    app, client, target = env
    paths = []

    class Recording:
        def post(self, url, **kwargs):
            paths.append(url)
            return target.post(url, **kwargs)

    app.dependency_overrides[get_transport_factory] = lambda: lambda _: nullcontext(Recording())
    run = client.post("/api/baselines/TL-B1/runs", json={"case_ids": ["unsupported"]}).json()
    assert run["status"] == "finished" and run["counts"]["SKIPPED"] == 1
    assert paths == ["/__test__/reset"]
    assert client.get(f"/api/runs/{run['id']}/executions").json() == []


def test_clock_failure_and_transport_failure_are_distinct(env):
    app, client, target = env

    class Failure:
        def __init__(self, clock):
            self.clock = clock

        def post(self, url, **kwargs):
            if self.clock and url == "/__test__/clock":
                return httpx.Response(404, json={})
            if (
                not self.clock
                and url == "/api/orders"
                and kwargs.get("json", {}).get("passenger_ids") == [1]
            ):
                raise httpx.ReadTimeout("lost")
            return target.post(url, **kwargs)

        def get(self, *args, **kwargs):
            return target.get(*args, **kwargs)

    for clock in (True, False):
        app.dependency_overrides[get_transport_factory] = lambda clock=clock: (
            lambda _: nullcontext(Failure(clock))
        )
        run = client.post("/api/baselines/TL-B1/runs", json={"case_ids": ["p1"]}).json()
        row = client.get(f"/api/runs/{run['id']}/executions").json()[0]
        if clock:
            assert row["prep"]["failure"]["kind"] == "environment_error" and row["actual"] is None
        else:
            assert row["prep"]["status"] == "ready" and row["actual"]["transport"] == "timeout"


def test_concurrent_target_rejected(env):
    app, client, target = env
    entered, release = Event(), Event()

    class Paused:
        def post(self, url, **kwargs):
            if url == "/__test__/reset":
                entered.set()
                assert release.wait(20)
            return target.post(url, **kwargs)

        def get(self, *args, **kwargs):
            return target.get(*args, **kwargs)

    app.dependency_overrides[get_transport_factory] = lambda: lambda _: nullcontext(Paused())
    with ThreadPoolExecutor() as pool:
        future = pool.submit(client.post, "/api/baselines/TL-B1/runs", json={"case_ids": ["p1"]})
        try:
            assert entered.wait(20)
            assert (
                client.post("/api/baselines/TL-B1/runs", json={"case_ids": ["p1"]}).status_code
                == 409
            )
            assert client.post("/api/baselines/TL-B1/derivations?replace=true").status_code == 409
        finally:
            release.set()
        assert future.result(timeout=30).json()["status"] == "finished"


def _run_result(env, verdict, case_id="p1"):
    app, client, _ = env
    app.dependency_overrides[get_judge] = lambda: (
        lambda *_: Verdict(verdict=verdict, reason="test", message="test", checks=[])
    )
    response = client.post("/api/baselines/TL-B1/runs", json={"case_ids": [case_id]})
    assert response.status_code == 201
    run = response.json()
    assert run["status"] == "finished"
    records = client.get(f"/api/runs/{run['id']}/executions")
    assert records.status_code == 200
    return run, records.json()[0]


def _correct(client, execution, verdict, reason="环境异常"):
    return client.post(
        f"/api/executions/{execution['id']}/correction",
        json={"verdict": verdict, "reason": reason, "corrected_by": "reviewer"},
    )


def test_defect_dedup_confirmation_regression_and_new_detection_after_correction(env):
    _, client, _ = env
    first, execution = _run_result(env, "FAIL")
    defect = execution["defects"][0]
    assert defect["status"] == "待确认"
    listed = client.get("/api/defects", params={"baseline_id": "TL-B1", "status": "待确认"})
    assert listed.json()[0]["execution_id"] == execution["id"]
    assert listed.json()[0]["run_id"] == first["id"] and listed.json()[0]["case_id"] == "p1"

    _, duplicate = _run_result(env, "FAIL")
    assert duplicate["defects"] == []
    assert len(client.get("/api/defects").json()) == 1
    confirm = f"/api/defects/{defect['id']}/confirm"
    assert client.post(confirm, json={"description": " "}).status_code == 422
    confirmed = client.post(confirm, json={"description": "确认后复测"})
    assert confirmed.status_code == 200 and confirmed.json()["status"] == "已确认"
    assert client.post(confirm, json={"description": "重复确认"}).status_code == 409

    corrected = _correct(client, execution, "ERROR")
    assert corrected.status_code == 200
    assert corrected.json()["defects"] == [{"id": defect["id"], "status": "已确认"}]
    summary = client.get(f"/api/runs/{first['id']}").json()
    assert (summary["counts"]["FAIL"], summary["counts"]["ERROR"], summary["corrected_count"]) == (
        0,
        1,
        1,
    )

    rerun, passing = _run_result(env, "PASS")
    assert client.get("/api/defects", params={"status": "已关闭"}).json()[0]["id"] == defect["id"]
    corrected_pass = _correct(client, passing, "FAIL")
    assert corrected_pass.status_code == 200
    new_defect = corrected_pass.json()["defects"][0]
    assert new_defect["id"] != defect["id"] and new_defect["status"] == "待确认"
    summary = client.get(f"/api/runs/{rerun['id']}").json()
    assert summary["counts"]["FAIL"] == 1 and summary["corrected_count"] == 1
    assert {row["id"]: row["status"] for row in client.get("/api/defects").json()} == {
        defect["id"]: "已关闭",
        new_defect["id"]: "待确认",
    }


def test_correct_fail_revokes_pending_defect_and_preserves_original_verdict(env):
    _, client, _ = env
    _, execution = _run_result(env, "FAIL")
    assert _correct(client, execution, "SKIPPED").status_code == 422
    assert _correct(client, execution, "FAIL").status_code == 422
    assert _correct(client, execution, "ERROR", " ").status_code == 422
    response = _correct(client, execution, "ERROR")
    assert response.status_code == 200
    updated = response.json()
    assert (updated["verdict"], updated["corrected_verdict"]) == ("FAIL", "ERROR")
    assert updated["verdict_detail"] == execution["verdict_detail"]
    assert updated["defects"][0]["status"] == "已撤销"
    revoked = client.get("/api/defects", params={"status": "已撤销"}).json()
    assert revoked[0]["reason"] == "环境异常"
    assert _correct(client, execution, "PASS").status_code == 409
    assert client.get("/api/defects", params={"baseline_id": "other"}).status_code == 404


def test_trace_covers_execution_defect_and_effective_verdict(env):
    _, client, _ = env
    _, execution = _run_result(env, "FAIL")
    defect_id = execution["defects"][0]["id"]
    assert _correct(client, execution, "ERROR").status_code == 200
    response = client.get(
        "/api/baselines/TL-B1/trace", params={"node": defect_id, "direction": "backward"}
    )
    assert response.status_code == 200
    data = response.json()
    labels = {node["id"]: node["label"] for node in data["nodes"]}
    assert labels[execution["id"]] == "ERROR"
    assert labels[defect_id] == "已撤销" and labels["p1"] == "out.order_created"
    assert {"kind": "verifies", "source": "p1", "target": execution["id"]} in data["edges"]
    assert {"kind": "detects", "source": execution["id"], "target": defect_id} in data["edges"]
    gaps = client.get("/api/baselines/TL-B1/coverage-gaps")
    assert gaps.status_code == 200
    assert "p1" not in gaps.json()["cases_without_executions"]
    assert "p6" in gaps.json()["cases_without_executions"]


def test_pending_execution_has_null_trace_label_and_cannot_be_corrected(env):
    app, client, _ = env

    def unavailable(*_):
        raise NotImplementedError

    app.dependency_overrides[get_judge] = lambda: unavailable
    response = client.post("/api/baselines/TL-B1/runs", json={"case_ids": ["p1"]})
    assert response.status_code == 201
    run = response.json()
    execution = client.get(f"/api/runs/{run['id']}/executions").json()[0]
    assert execution["verdict"] is None
    assert _correct(client, execution, "FAIL").status_code == 409
    response = client.get(
        "/api/baselines/TL-B1/trace", params={"node": execution["id"], "direction": "backward"}
    )
    assert response.status_code == 200 and response.json()["nodes"][0]["label"] is None


def test_trace_and_coverage_status_codes(env, caplog):
    app, client, _ = env
    path = "/api/baselines/TL-B1"
    not_found = client.get(f"{path}/trace", params={"node": "missing", "direction": "forward"})
    assert not_found.status_code == 404 and not_found.json()["detail"] == "追溯起点不存在"
    missing = client.get(
        "/api/baselines/absent/trace", params={"node": "p1", "direction": "forward"}
    )
    assert missing.status_code == 404 and missing.json()["detail"] == "基线不存在"
    assert (
        client.get(f"{path}/trace", params={"node": "p1", "direction": "forwards"}).status_code
        == 422
    )
    assert (
        client.get(
            f"{path}/trace", params={"node": "p1", "direction": "forward", "max_depth": -1}
        ).status_code
        == 422
    )

    def unavailable(*_):
        raise NotImplementedError

    app.dependency_overrides[get_trace] = lambda: unavailable
    app.dependency_overrides[get_coverage_gaps] = lambda: unavailable
    assert (
        client.get(f"{path}/trace", params={"node": "p1", "direction": "forward"}).status_code
        == 501
    )
    assert client.get(f"{path}/coverage-gaps").status_code == 501

    def invalid(*_):
        raise ValueError("测试数据不一致")

    app.dependency_overrides[get_trace] = lambda: invalid
    app.dependency_overrides[get_coverage_gaps] = lambda: invalid
    assert (
        client.get(f"{path}/trace", params={"node": "p1", "direction": "forward"}).status_code
        == 500
    )
    assert client.get(f"{path}/coverage-gaps").status_code == 500
    assert "TL-B1 追溯数据不一致" in caplog.text
