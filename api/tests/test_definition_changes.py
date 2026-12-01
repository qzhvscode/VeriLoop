"""Exercise definition editing through the model API."""

from copy import deepcopy
from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from veriloop.model.codec import load_yaml
from veriloop_api.db.models import ReviewRecordRow
from veriloop_api.main import create_app


@pytest.fixture
def working_model(tmp_path, submit):
    model = load_yaml(Path("core/tests/golden/trainlab/model.yaml").read_text(encoding="utf-8"))
    with TestClient(create_app(f"sqlite:///{tmp_path / 'definitions.db'}")) as client:
        response = submit(client, model)
        assert response.status_code == 201, response.text
        yield client, response.json()["id"], response.json()["model"]


def _write(client, url, content, *, replace=False):
    send = client.put if replace else client.post
    return send(url, json={"changed_by": "测试编辑人", "content": content})


def _by_id(document, group, identifier):
    return next(item for item in document[group] if item["id"] == identifier)


@pytest.mark.parametrize(
    ("group", "kind", "content", "revised"),
    [
        (
            "outcomes",
            "outcome",
            {"id": "out.new_result", "kind": "accept"},
            {"assertions": [{"target": "order.status", "op": "eq", "expr": "'已支付'"}]},
        ),
        (
            "observations",
            "observation",
            {"id": "order.test_count", "type": "int", "definition": "测试计数"},
            {"definition": "更新测试计数"},
        ),
    ],
)
def test_create_replace_and_read_history(working_model, group, kind, content, revised):
    client, model_id, _ = working_model
    root = f"/api/models/{model_id}"
    definition = f"{root}/{group}"
    identifier = content["id"]
    url = f"{definition}/{identifier}"
    history = f"{root}/definition-changes"
    assert client.get(history).json() == []
    assert _write(client, url, content, replace=True).status_code == 404
    created = _write(client, definition, content)
    assert created.status_code == 201, created.text
    assert _write(client, definition, content).status_code == 409
    initial = created.json()["content"]
    first = created.json()["change"]
    assert created.json()["affected_item_ids"] == []
    assert first["operation"] == "create" and first["before"] is None
    assert first["after"] == initial
    assert first["kind"] == kind and first["target_id"] == identifier
    assert first["changed_by"] == "测试编辑人"
    assert datetime.fromisoformat(first["changed_at"]).tzinfo == UTC
    updated = _write(client, url, {**content, **revised}, replace=True)
    assert updated.status_code == 200, updated.text
    second = updated.json()["change"]
    assert second["operation"] == "update" and second["before"] == initial
    assert second["after"] == updated.json()["content"]
    repeated = _write(client, url, {**content, **revised}, replace=True)
    assert repeated.json() == {"content": second["after"], "affected_item_ids": [], "change": None}
    assert client.get(history).json() == [second, first]
    assert client.get(history, params={"target_id": identifier}).json() == [second, first]
    assert client.get(history, params={"target_id": "unknown.target"}).json() == []
    assert client.get("/api/models/missing/definition-changes").status_code == 404


def test_invalid_edit_keeps_working_model_and_history(working_model):
    client, model_id, original = working_model
    root = f"/api/models/{model_id}"
    observation = _by_id(original, "observations", "order.status")
    invalid = (
        (_write(client, f"{root}/outcomes", {"id": "out.no_error", "kind": "reject"}), "V8"),
        (
            _write(
                client,
                f"{root}/observations/order.status",
                {**observation, "type": "int"},
                replace=True,
            ),
            "V9",
        ),
        (
            _write(
                client,
                f"{root}/observations/order.status",
                {**observation, "id": "order.other"},
                replace=True,
            ),
            "V1",
        ),
        (client.post(f"{root}/observations", json={"changed_by": " ", "content": {}}), "schema"),
        (client.post(f"{root}/outcomes", content=b"{broken"), "schema"),
    )
    for response, rule in invalid:
        assert response.status_code == 422, response.text
        assert any(error["rule"] == rule and error["path"] for error in response.json()["errors"])
    assert client.get(root).json()["model"] == original
    assert client.get(f"{root}/definition-changes").json() == []


def test_edit_drafts_referencing_items_and_keeps_snapshot_and_reviews(working_model, approve_all):
    client, model_id, model = working_model
    root = f"/api/models/{model_id}"
    approve_all(client, model_id, model)
    baseline = client.post(f"{root}/baselines", json={"id": "TL-B1", "approved_by": "负责人"})
    assert baseline.status_code == 201, baseline.text
    with Session(client.app.state.engine) as session:
        review_count = session.scalar(select(func.count()).select_from(ReviewRecordRow))

    outcome = _by_id(model, "outcomes", "out.reject_req_rfd_01")
    result = _write(
        client,
        f"{root}/outcomes/{outcome['id']}",
        {**outcome, "assertions": []},
        replace=True,
    )
    assert result.status_code == 200, result.text
    assert set(result.json()["affected_item_ids"]) == {
        "dom.refund_eligible",
        "dom.refund_lead",
        "dt.refund_fee",
        "sm.ticket",
    }
    observation = _by_id(model, "observations", "ticket.status")
    revised = _write(
        client,
        f"{root}/observations/{observation['id']}",
        {**observation, "definition": "执行后读取的客票状态"},
        replace=True,
    )
    assert revised.status_code == 200, revised.text
    assert {"dom.refund_eligible", "dt.refund_fee", "sm.ticket", "sm.refund_request"} <= set(
        revised.json()["affected_item_ids"]
    )
    drafted = set(result.json()["affected_item_ids"] + revised.json()["affected_item_ids"])
    assert "sm.order" not in drafted
    items = client.get(f"{root}/items").json()
    assert {
        item["content"]["id"] for item in items if item["content"]["review"]["status"] == "draft"
    } == drafted
    document = client.get(root).json()["model"]
    for item in items:
        saved = _by_id(document, item["category"], item["content"]["id"])
        assert saved["review"] == item["content"]["review"]
    assert client.get("/api/baselines/TL-B1").json() == baseline.json()
    history = client.get(f"{root}/definition-changes").json()
    assert history == [revised.json()["change"], result.json()["change"]]
    assert client.get(
        f"{root}/definition-changes", params={"target_id": "ticket.status"}
    ).json() == [revised.json()["change"]]
    with Session(client.app.state.engine) as session:
        assert session.scalar(select(func.count()).select_from(ReviewRecordRow)) == review_count


# Field-by-field reference read from the demo's immutable TL-B2 snapshot (CR-001).
DEMO_CR001_OUTCOMES = [
    {
        "id": f"out.sm_order_timeout_{suffix}_unchanged",
        "kind": "accept",
        "error_code": None,
        "http_status": None,
        "assertions": [{"target": "order.status", "op": "eq", "expr": f"'{state}'"}],
    }
    for suffix, state in (("paid", "已支付"), ("cancelled", "已取消"))
] + [
    {
        "id": "out.sm_refund_repeat_submit_rejected",
        "kind": "reject",
        "error_code": "REFUND_NOT_ALLOWED",
        "http_status": 422,
        "assertions": [],
    }
]


def test_rebuild_cr001_outcomes_through_api(working_model, approve_all, register_change):
    client, model_id, model = working_model
    root = f"/api/models/{model_id}"
    approve_all(client, model_id, model)
    first = client.post(f"{root}/baselines", json={"id": "TL-B1", "approved_by": "负责人"})
    assert first.status_code == 201, first.text
    change = register_change(client, model_id, affected=("REQ-PAY-03", "REQ-RFD-01"))
    assert change.status_code == 201, change.text
    for expected in DEMO_CR001_OUTCOMES:
        content = {key: value for key, value in expected.items() if value is not None}
        created = _write(client, f"{root}/outcomes", content)
        assert created.status_code == 201, created.text
        assert created.json()["content"] == expected
    for machine_id, events in (
        (
            "sm.order",
            [
                (state, "超时", outcome["id"], "REQ-PAY-03")
                for state, outcome in zip(
                    ("已支付", "已取消"), DEMO_CR001_OUTCOMES[:2], strict=True
                )
            ],
        ),
        (
            "sm.refund_request",
            [
                (state, "提交", DEMO_CR001_OUTCOMES[2]["id"], "REQ-RFD-01")
                for state in ("退款处理中", "退款成功", "退款失败")
            ],
        ),
    ):
        machine = deepcopy(_by_id(model, "state_machines", machine_id))
        machine["illegal_events"] = [
            *machine.get("illegal_events", []),
            *[
                {"state": state, "event": event, "outcome": outcome, "refines": [requirement]}
                for state, event, outcome, requirement in events
            ],
        ]
        edit = client.put(f"{root}/items/{machine_id}", json=machine)
        assert edit.status_code == 200, edit.text
        review = client.post(
            f"{root}/items/{machine_id}/reviews",
            json={"decision": "approved", "reviewer": "负责人", "comment": "核对 CR-001"},
        )
        assert review.status_code == 201, review.text
    second = client.post(
        f"{root}/baselines",
        json={
            "id": "TL-B2",
            "approved_by": "负责人",
            "parent": "TL-B1",
            "change_request": change.json()["id"],
        },
    )
    assert second.status_code == 201, second.text
    snapshot = second.json()["snapshot"]
    assert [
        _by_id(snapshot, "outcomes", item["id"]) for item in DEMO_CR001_OUTCOMES
    ] == DEMO_CR001_OUTCOMES
    assert client.get("/api/baselines/TL-B1").json() == first.json()
