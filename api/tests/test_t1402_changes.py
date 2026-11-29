from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from veriloop.model.codec import load_yaml
from veriloop_api.db.models import ConstraintItemRow, ReviewRecordRow
from veriloop_api.main import create_app

EXTRA = "REQ-ORD-99"


@pytest.fixture
def working_model(tmp_path, submit):
    app = create_app(f"sqlite:///{tmp_path / 'api.db'}")
    model = load_yaml(Path("core/tests/golden/trainlab/model.yaml").read_text(encoding="utf-8"))
    model["requirements"].append({"id": EXTRA, "text": "待补充的需求"})
    with TestClient(app) as client:
        response = submit(client, model)
        assert response.status_code == 201, response.text
        yield client, model, response.json()["id"]


def build_baseline(client, model_id, baseline="TL-B1", **kwargs):
    return client.post(
        f"/api/models/{model_id}/baselines",
        json={"id": baseline, "approved_by": "负责人", **kwargs},
    )


def requirement(client, model_id, req_id=EXTRA):
    return next(
        row
        for row in client.get(f"/api/models/{model_id}/requirements").json()
        if row["id"] == req_id
    )


def test_item_edit_validates_and_resets_review_without_changing_baseline(
    working_model, approve_all
):
    client, model, model_id = working_model
    approve_all(client, model_id, model)
    first = build_baseline(client, model_id)
    assert first.status_code == 201, first.text
    item = model["variables"][0]
    url = f"/api/models/{model_id}/items/{item['id']}"
    for invalid, rule in (
        ({**item, "id": "var.wrong"}, "V1"),
        ({**model["domains"][0], "id": item["id"]}, "schema"),
        ({**item, "refines": ["REQ-ORD-999"]}, "V2"),
    ):
        response = client.put(url, json=invalid)
        assert response.status_code == 422
        assert any(error["rule"] == rule for error in response.json()["errors"])
    assert (
        client.get(f"/api/models/{model_id}").json()["model"]["variables"][0]["review"]["status"]
        == "approved"
    )
    response = client.put(url, json={**item, "refines": [*item["refines"], EXTRA]})
    assert response.status_code == 200, response.text
    assert (
        response.json()["review_status"]
        == response.json()["content"]["review"]["status"]
        == "draft"
    )
    assert client.get("/api/baselines/TL-B1").json() == first.json()
    with Session(client.app.state.engine) as session:
        assert (
            session.scalar(
                select(func.count())
                .select_from(ReviewRecordRow)
                .join(ConstraintItemRow, ConstraintItemRow.pk == ReviewRecordRow.item_pk)
                .where(
                    ConstraintItemRow.model_id == model_id, ConstraintItemRow.item_id == item["id"]
                )
            )
            == 1
        )


@pytest.mark.parametrize("refined", [False, True])
def test_requirement_status_tracks_refines_and_preserves_clarification(working_model, refined):
    client, model, model_id = working_model
    item = model["variables"][0]
    item_url = f"/api/models/{model_id}/items/{item['id']}"
    req_url = f"/api/models/{model_id}/requirements/{EXTRA}"
    assert requirement(client, model_id)["status"] == "未精化"
    assert requirement(client, model_id, "REQ-ORD-01")["status"] == "已精化"
    with_ref = {**item, "refines": [*item["refines"], EXTRA]}
    assert client.put(item_url, json=with_ref).status_code == 200
    assert requirement(client, model_id)["status"] == "已精化"
    assert client.put(item_url, json=item).status_code == 200
    assert requirement(client, model_id)["status"] == "未精化"
    if refined:
        assert client.put(item_url, json=with_ref).status_code == 200
    clarify = client.post(f"{req_url}/clarification", json={"question": "请补充范围"})
    assert clarify.status_code == 200
    assert clarify.json()["status"] == "需澄清"
    assert client.post(f"{req_url}/clarification", json={"question": "另一问题"}).status_code == 409
    assert client.put(req_url, json={"text": clarify.json()["text"]}).json() == clarify.json()
    assert client.put(item_url, json=item if refined else with_ref).status_code == 200
    assert requirement(client, model_id) == clarify.json()
    assert client.put(item_url, json=with_ref if refined else item).status_code == 200
    changed = client.put(req_url, json={"text": "已澄清需求"})
    assert changed.status_code == 200
    assert changed.json() == {
        "id": EXTRA,
        "text": "已澄清需求",
        "status": "已精化" if refined else "未精化",
        "clarification_question": None,
    }


def test_change_request_scopes_revision_and_binds_to_one_baseline(
    working_model, approve_all, register_change
):
    client, model, model_id = working_model
    url = f"/api/models/{model_id}"
    req_url = f"{url}/requirements/{EXTRA}"
    assert register_change(client, model_id).status_code == 409
    approve_all(client, model_id, model)
    first = build_baseline(client, model_id)
    assert first.status_code == 201, first.text
    assert build_baseline(client, model_id, "TL-B2", parent="TL-B1").status_code == 422
    assert register_change(client, model_id, from_baseline="missing").status_code == 422
    assert register_change(client, model_id, affected=("REQ-ORD-999",)).status_code == 422
    other = register_change(client, model_id)
    assert other.status_code == 201, other.text
    assert other.json()["id"] == "CR-001"
    change = register_change(client, model_id, affected=(EXTRA,))
    assert change.status_code == 201, change.text
    assert change.json()["id"] == "CR-002"
    assert change.json()["from_baseline"] == "TL-B1"
    assert change.json()["to_baseline"] is None and change.json()["legacy"] is False
    assert client.put(req_url, json={"text": "修订原文"}).status_code == 422
    assert (
        client.put(req_url, json={"text": "修订原文", "change_request": "CR-001"}).status_code
        == 422
    )
    assert (
        client.put(req_url, json={"text": "修订原文", "change_request": "CR-002"}).status_code
        == 200
    )
    second = build_baseline(client, model_id, "TL-B2", parent="TL-B1", change_request="CR-002")
    assert second.status_code == 201, second.text
    assert second.json()["change_request"] == "CR-002"
    assert second.json()["content_hash"] != first.json()["content_hash"]
    assert client.get("/api/baselines/TL-B1").json() == first.json()
    assert (
        client.put(req_url, json={"text": "再次修订", "change_request": "CR-002"}).status_code
        == 422
    )
    assert client.get(f"{url}/change-requests").json() == [
        {**change.json(), "to_baseline": "TL-B2"},
        other.json(),
    ]
    assert (
        build_baseline(
            client, model_id, "TL-B3", parent="TL-B1", change_request="CR-002"
        ).status_code
        == 422
    )
    assert (
        build_baseline(
            client, model_id, "TL-B3", parent="TL-B2", change_request="CR-001"
        ).status_code
        == 422
    )
