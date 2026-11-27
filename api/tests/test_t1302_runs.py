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
from veriloop_api.db.models import BaselineRow, DerivationRow, ExecutionRow, ModelRow
from veriloop_api.db.models import TestCaseRow as CaseRow
from veriloop_api.main import create_app
from veriloop_api.runs import get_judge, get_transport_factory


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
    assert run["status"] == "finished" and run["counts"]["pending"] == 4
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
    assert all(row["verdict"] is None for row in rows)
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

    def oracle(_case, _model, prep, actual):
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
