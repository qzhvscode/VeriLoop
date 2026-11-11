from pathlib import Path

import pytest
import yaml
from fastapi.testclient import TestClient
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from veriloop.model.codec import load_yaml
from veriloop_api.db.executions import list_executions, record_execution
from veriloop_api.db.models import ExecutionRecordRow, TraceLinkRow
from veriloop_api.db.models import TestCaseRow as CaseRow
from veriloop_api.main import create_app, get_deriver


def case(baseline, number, **changes):
    content = {
        "id": f"TC-dom.passenger_count-ECP-0{number}",
        "method": "ECP",
        "constraint": "dom.passenger_count",
        "requirements": ["REQ-ORD-01", "REQ-ORD-11"],
        "derivation": {"class": "valid", "valid": True},
        "derivation_key": "000000000000",
        "inputs": {"var.passenger_count": "3"},
        "preconditions": [],
        "expected": "out.order_created",
        "baseline": baseline,
    }
    content.update(changes)
    return content


def setup_baseline(client):
    model = load_yaml(Path("core/tests/golden/trainlab/model.yaml").read_text(encoding="utf8"))
    body = yaml.safe_dump(model, allow_unicode=True).encode("utf8")
    model_id = client.post("/api/models", content=body).json()["id"]
    for group in ("variables", "domains", "decision_tables", "state_machines"):
        for item in model[group]:
            client.post(
                f"/api/models/{model_id}/items/{item['id']}/reviews",
                json={"decision": "approved", "reviewer": "测试数据", "comment": "核对通过"},
            )
    response = client.post(
        f"/api/models/{model_id}/baselines", json={"id": "TL-B1", "approved_by": "测试数据"}
    )
    assert response.status_code == 201
    return model_id


def stored(app):
    with Session(app.state.engine) as session:
        cases = [row.case_id for row in session.scalars(select(CaseRow).order_by(CaseRow.pk))]
        edges = [row.target for row in session.scalars(select(TraceLinkRow))]
    return cases, edges


def test_list_baselines_reports_derivation_state(tmp_path):
    app = create_app(f"sqlite:///{tmp_path / 'api.db'}")
    app.dependency_overrides[get_deriver] = lambda: lambda snapshot, baseline: [case(baseline, 1)]
    with TestClient(app) as client:
        assert client.get("/api/models/missing/baselines").status_code == 404
        model_id = setup_baseline(client)
        response = client.post(
            f"/api/models/{model_id}/baselines",
            json={
                "id": "TL-B2",
                "approved_by": "测试数据",
                "parent": "TL-B1",
                "change_request": "CR-001",
            },
        )
        assert response.status_code == 201
        client.post("/api/baselines/TL-B1/derivations")
        listed = client.get(f"/api/models/{model_id}/baselines").json()
        assert [item["id"] for item in listed] == ["TL-B1", "TL-B2"]
        assert [item["derived"] for item in listed] == [True, False]
        assert listed[0]["derived_at"] and listed[1]["derived_at"] is None
        assert listed[1]["parent"] == "TL-B1" and listed[1]["change_request"] == "CR-001"
        assert all("snapshot" not in item and item["content_hash"] for item in listed)


def test_replace_rederives_and_keeps_old_results_on_failure(tmp_path):
    app = create_app(f"sqlite:///{tmp_path / 'api.db'}")
    version = {"number": 1}

    def deriver(snapshot, baseline):
        if version["number"] is None:
            raise NotImplementedError
        return [case(baseline, version["number"])]

    app.dependency_overrides[get_deriver] = lambda: deriver
    with TestClient(app) as client:
        setup_baseline(client)
        client.post("/api/baselines/TL-B1/derivations")
        version["number"] = 2
        same = client.post("/api/baselines/TL-B1/derivations").json()
        assert same[0]["test_case"]["id"].endswith("ECP-01")

        replaced = client.post("/api/baselines/TL-B1/derivations", params={"replace": "true"})
        assert replaced.status_code == 200
        assert replaced.json()[0]["test_case"]["id"].endswith("ECP-02")
        assert stored(app) == (
            ["TC-dom.passenger_count-ECP-02"],
            ["TC-dom.passenger_count-ECP-02"],
        )

        version["number"] = None
        failed = client.post("/api/baselines/TL-B1/derivations", params={"replace": "true"})
        assert failed.status_code == 501
        assert stored(app)[0] == ["TC-dom.passenger_count-ECP-02"]
        app.dependency_overrides[get_deriver] = lambda: (
            lambda snapshot, baseline: [case(baseline, 3, requirements=["REQ-ORD-01"])]
        )
        failed = client.post("/api/baselines/TL-B1/derivations", params={"replace": "true"})
        assert failed.status_code == 500 and "requirements" in failed.json()["detail"]
        assert stored(app) == (
            ["TC-dom.passenger_count-ECP-02"],
            ["TC-dom.passenger_count-ECP-02"],
        )


def test_invalid_derivation_output_is_a_server_error(tmp_path):
    app = create_app(f"sqlite:///{tmp_path / 'api.db'}")
    output = {}
    app.dependency_overrides[get_deriver] = lambda: lambda snapshot, baseline: output["cases"]
    with TestClient(app, raise_server_exceptions=False) as client:
        setup_baseline(client)
        bad_outputs = [
            ([case("TL-B1", 1, requirements=["REQ-NOPE"])], "REQ-NOPE"),
            ([case("TL-B1", 1, requirements=["REQ-ORD-01"])], "requirements"),
            (
                [case("TL-B1", 1, requirements=["REQ-ORD-01", "REQ-ORD-11", "REQ-ORD-02"])],
                "requirements",
            ),
            ([case("TL-B1", 1, requirements=["REQ-ORD-11", "REQ-ORD-01"])], "requirements"),
            (
                [case("TL-B1", 1, requirements=["REQ-ORD-01", "REQ-ORD-01", "REQ-ORD-11"])],
                "requirements",
            ),
            ([case("TL-B1", 1, expected="out.nope")], "out.nope"),
            ([case("TL-B1", 1, constraint="dom.nope")], "dom.nope"),
            ([case("TL-B9", 1)], "TL-B9"),
            ([case("TL-B1", 1), case("TL-B1", 1)], "重复"),
            ([{"id": "TC-x"}], "契约"),
        ]
        for cases, hint in bad_outputs:
            output["cases"] = cases
            response = client.post("/api/baselines/TL-B1/derivations")
            assert response.status_code == 500
            assert hint in response.json()["detail"]
        assert stored(app) == ([], [])


def test_execution_evidence_is_persisted_and_prevents_case_replacement(tmp_path):
    app = create_app(f"sqlite:///{tmp_path / 'api.db'}")
    calls = []

    def fake(snapshot, baseline):
        calls.append(baseline)
        return [case(baseline, 1)]

    app.dependency_overrides[get_deriver] = lambda: fake
    with TestClient(app) as client:
        model_id = setup_baseline(client)
        assert client.post("/api/baselines/TL-B1/derivations").status_code == 200
        payload = [{"path": "/api/orders", "status_code": 201, "response": {"id": 1}}]
        rid = record_execution(app.state.engine, "TL-B1", "TC-dom.passenger_count-ECP-01", payload)
        payload[0]["response"]["id"] = 2
        with Session(app.state.engine) as session:
            record = session.get(ExecutionRecordRow, rid)
            assert record.evidence[0]["response"]["id"] == 1
            assert record.recorded_at
        listed = list_executions(app.state.engine, "TL-B1", "TC-dom.passenger_count-ECP-01")
        assert len(listed) == 1 and listed[0]["id"] == rid
        assert listed[0]["evidence"][0]["response"]["id"] == 1
        result = client.post("/api/baselines/TL-B1/derivations", params={"replace": "true"})
        assert result.status_code == 409 and calls == ["TL-B1"]
        assert stored(app) == (["TC-dom.passenger_count-ECP-01"], ["TC-dom.passenger_count-ECP-01"])
        with pytest.raises(IntegrityError), Session(app.state.engine) as session, session.begin():
            session.execute(delete(CaseRow).where(CaseRow.baseline_id == "TL-B1"))
        second = client.post(
            f"/api/models/{model_id}/baselines",
            json={
                "id": "TL-B2",
                "parent": "TL-B1",
                "change_request": "CR-1",
                "approved_by": "测试",
            },
        )
        assert second.status_code == 201
        assert client.post("/api/baselines/TL-B2/derivations").status_code == 200
        assert (
            client.post("/api/baselines/TL-B2/derivations", params={"replace": "true"}).status_code
            == 200
        )
        assert calls == ["TL-B1", "TL-B2", "TL-B2"]
        with pytest.raises(LookupError):
            record_execution(app.state.engine, "TL-B2", "missing", payload)
        with pytest.raises(LookupError):
            list_executions(app.state.engine, "TL-B2", "missing")
        with pytest.raises(ValueError):
            record_execution(app.state.engine, "TL-B1", "TC-dom.passenger_count-ECP-01", [])
