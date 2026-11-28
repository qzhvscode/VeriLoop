from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from veriloop.model.codec import load_yaml
from veriloop.model.trace import TraceEdge, TraceGraph, TraceNode
from veriloop.trace.query import trace
from veriloop_api.db.models import TestCaseRow as CaseRow
from veriloop_api.db.models import TraceLinkRow
from veriloop_api.main import create_app


def approve_all(client, model_id, model):
    for group in ("variables", "domains", "decision_tables", "state_machines"):
        for item in model[group]:
            response = client.post(
                f"/api/models/{model_id}/items/{item['id']}/reviews",
                json={"decision": "approved", "reviewer": "负责人", "comment": "核对通过"},
            )
            assert response.status_code == 201


def test_trace_reaches_refund_cases_from_persisted_derivation(tmp_path):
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
        snapshot = created.json()["snapshot"]
        nodes = [TraceNode(kind="requirement", id=req["id"]) for req in snapshot["requirements"]]
        edges = []
        for group in ("variables", "domains", "decision_tables", "state_machines"):
            for item in snapshot[group]:
                nodes.append(TraceNode(kind="constraint", id=item["id"]))
                edges.extend(
                    TraceEdge(kind="refines", source=req, target=item["id"])
                    for req in item["refines"]
                )
        with Session(app.state.engine) as session:
            nodes.extend(
                TraceNode(kind="test_case", id=row.case_id)
                for row in session.scalars(select(CaseRow).where(CaseRow.baseline_id == "TL-B1"))
            )
            edges.extend(
                TraceEdge(kind=row.kind, source=row.source, target=row.target)
                for row in session.scalars(
                    select(TraceLinkRow).where(TraceLinkRow.baseline_id == "TL-B1")
                )
            )
        graph = TraceGraph(baseline="TL-B1", nodes=nodes, edges=edges)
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
