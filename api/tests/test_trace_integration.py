from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from veriloop.model.codec import load_yaml
from veriloop.trace.query import trace
from veriloop_api.db.models import BaselineRow, TraceLinkRow
from veriloop_api.main import create_app
from veriloop_api.trace_graph import load_trace_graph


def approve_all(client, model_id, model):
    for group in ("variables", "domains", "decision_tables", "state_machines"):
        for item in model[group]:
            response = client.post(
                f"/api/models/{model_id}/items/{item['id']}/reviews",
                json={"decision": "approved", "reviewer": "负责人", "comment": "核对通过"},
            )
            assert response.status_code == 201


def test_trace_reaches_refund_cases_and_deduplicates_edges(tmp_path, caplog):
    app = create_app(f"sqlite:///{tmp_path / 'api.db'}")
    model_source = Path("core/tests/golden/trainlab/model.yaml")
    model = load_yaml(model_source.read_text(encoding="utf8"))
    with TestClient(app) as client:
        imported = client.post("/api/models", content=model_source.read_bytes())
        assert imported.status_code == 201
        mid = imported.json()["id"]
        approve_all(client, mid, model)
        created = client.post(
            f"/api/models/{mid}/baselines", json={"id": "TL-B1", "approved_by": "test"}
        )
        assert created.status_code == 201
        derived = client.post("/api/baselines/TL-B1/derivations")
        assert derived.status_code == 200
        with Session(app.state.engine) as session:
            baseline = session.get(BaselineRow, "TL-B1")
            domain = next(d for d in baseline.snapshot["domains"] if d["id"] == "dom.refund_lead")
            domain["refines"].append("REQ-RFD-02")
            session.add(
                TraceLinkRow(
                    baseline_id=baseline.id, source=domain["id"], target="absent", kind="derives"
                )
            )
            graph, labels = load_trace_graph(session, baseline)
        assert "端点不存在" in caplog.text and "absent" in caplog.text
        assert (
            sum(
                edge.kind == "refines"
                and edge.source == "REQ-RFD-02"
                and edge.target == "dom.refund_lead"
                for edge in graph.edges
            )
            == 1
        )
        assert labels["TC-dom.refund_lead-ECP-01"] == "out.reject_req_rfd_01"
        result = trace(graph, "REQ-RFD-02", "forward")
        refund_cases = [
            node.id
            for node in result.nodes
            if node.depth == 2 and node.id.startswith("TC-dom.refund_lead-")
        ]
        assert refund_cases == [
            *(f"TC-dom.refund_lead-BVA-{i:02}" for i in range(1, 13)),
            *(f"TC-dom.refund_lead-ECP-{i:02}" for i in range(1, 6)),
        ]
