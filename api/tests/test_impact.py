from copy import deepcopy
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from veriloop.model.codec import content_hash, load_yaml
from veriloop.model.trace import ChangedItem, ImpactResult, SuspiciousCase
from veriloop_api.db.models import (
    BaselineRow,
    DefectRow,
    DerivationRow,
    ExecutionRow,
    ModelRow,
    TraceLinkRow,
)
from veriloop_api.db.models import TestCaseRow as CaseRow
from veriloop_api.db.models import TestRunRow as RunRow
from veriloop_api.impact_routes import get_analyzer
from veriloop_api.main import create_app

OLD = "TL-B1"
NEW = "TL-B2"
IDENTICAL = "TL-B3"
OTHER = "OTHER-B1"
REQ = "REQ-ORD-01"
CASE = "TC-dom.passenger_count-ECP-01"
DEFECT = "f81d4fae-7dec-11d0-a765-00a0c91e6bf6"


@pytest.fixture
def impact_env(tmp_path):
    app = create_app(f"sqlite:///{tmp_path / 'impact.db'}")
    old = load_yaml(Path("core/tests/golden/trainlab/model.yaml").read_text(encoding="utf-8"))
    new = deepcopy(old)
    next(req for req in new["requirements"] if req["id"] == REQ)["text"] = "变更后的需求"
    identical = deepcopy(old)
    identical["variables"][0]["review"] = {
        "status": "needs_change",
        "reviewer": "评审",
        "comment": "仅修改评审",
    }
    with TestClient(app) as client:
        with Session(app.state.engine) as session, session.begin():
            session.add_all(
                [ModelRow(id="target", document=new), ModelRow(id="other", document=old)]
            )
            session.flush()
            for identifier, model_id, snapshot in (
                (OLD, "target", old),
                (NEW, "target", new),
                (IDENTICAL, "target", identical),
                (OTHER, "other", old),
            ):
                session.add(
                    BaselineRow(
                        id=identifier,
                        model_id=model_id,
                        snapshot=snapshot,
                        created_at="2026",
                        approved_by="test",
                        content_hash=content_hash(snapshot),
                    )
                )
        yield app, client, old["variables"][0]["id"]


def add_case(session, baseline, position=0):
    identifier = CASE if position == 0 else f"{CASE}-{position}"
    row = CaseRow(
        baseline_id=baseline,
        case_id=identifier,
        position=position,
        content={
            "id": identifier,
            "method": "ECP",
            "constraint": "dom.passenger_count",
            "requirements": [REQ],
            "derivation": {},
            "derivation_key": "0123456789ab",
            "inputs": {},
            "preconditions": [],
            "expected": "out.order_created",
            "baseline": baseline,
        },
    )
    session.add(row)
    session.flush()
    return row


def test_impact_error_precedence_and_review_only(impact_env):
    app, client, reviewed_item = impact_env

    def analyze(*_):
        pytest.fail("这些请求无需调用 M3")

    app.dependency_overrides[get_analyzer] = lambda: analyze
    assert client.get("/api/baselines/missing/impact", params={"max_depth": -1}).status_code == 404
    url = f"/api/baselines/{NEW}/impact"
    assert client.get(url, params={"against": "missing", "max_depth": -1}).status_code == 404
    for params in ({}, {"against": NEW}, {"against": OTHER}, {"against": OLD, "max_depth": -1}):
        assert client.get(url, params=params).status_code == 422
    assert client.get(url, params={"against": OLD}).status_code == 409
    response = client.get(f"/api/baselines/{IDENTICAL}/impact", params={"against": OLD})
    assert response.status_code == 200
    assert response.json() == {
        "from_baseline": OLD,
        "to_baseline": IDENTICAL,
        "identical": True,
        "changes": [],
        "review_changed": [reviewed_item],
        "constraints": [],
        "suspicious_cases": [],
        "defects": [],
        "regression_case_ids": [],
        "truncated": False,
        "defect_status": {},
        "old_baseline_derived": False,
    }


def test_impact_passes_ordered_cases_and_defect_state(impact_env):
    app, client, _ = impact_env
    with Session(app.state.engine) as session, session.begin():
        session.add(DerivationRow(baseline_id=NEW))
        add_case(session, NEW, 1)
        add_case(session, NEW)

    def analyze(old, new, graph, old_cases, new_cases, depth):
        assert old.requirements != new.requirements
        assert graph.baseline == OLD and depth == 3
        assert [case.id for case in new_cases] == [CASE, f"{CASE}-1"]
        with_history = bool(old_cases)
        if with_history:
            assert [case.id for case in old_cases] == [CASE]
            assert any(node.id == DEFECT and node.kind == "defect" for node in graph.nodes)
            assert any(edge.kind == "detects" and edge.target == DEFECT for edge in graph.edges)
        return ImpactResult(
            from_baseline=OLD,
            to_baseline=NEW,
            identical=False,
            changes=[ChangedItem(id=REQ, group="requirement", change="modified")],
            review_changed=[],
            constraints=["dom.passenger_count"],
            suspicious_cases=[
                SuspiciousCase(id=CASE, status="affected", path=[REQ, "dom.passenger_count", CASE])
            ]
            if with_history
            else [],
            defects=[DEFECT] if with_history else [],
            regression_case_ids=[CASE] if with_history else [],
            truncated=False,
        )

    app.dependency_overrides[get_analyzer] = lambda: analyze
    url = f"/api/baselines/{NEW}/impact"
    params = {"against": OLD, "max_depth": 3}
    response = client.get(url, params=params)
    assert response.status_code == 200, response.text
    assert response.json()["old_baseline_derived"] is False
    assert response.json()["regression_case_ids"] == []
    with Session(app.state.engine) as session, session.begin():
        session.add(DerivationRow(baseline_id=OLD))
        case = add_case(session, OLD)
        session.add(
            RunRow(
                id="old-run",
                baseline_id=OLD,
                started_at="2026",
                mode="deterministic",
                target="test",
                status="finished",
                selected_case_ids=[CASE],
            )
        )
        session.flush()
        session.add(
            ExecutionRow(id="execution", run_id="old-run", case_pk=case.pk, started_at="2026")
        )
        session.flush()
        session.add(
            DefectRow(id=DEFECT, execution_id="execution", status="已撤销", created_at="2026")
        )
        session.add(
            TraceLinkRow(baseline_id=OLD, source="execution", target=DEFECT, kind="detects")
        )
    response = client.get(url, params=params)
    assert response.status_code == 200, response.text
    assert response.json()["old_baseline_derived"] is True
    assert response.json()["defect_status"] == {DEFECT: "已撤销"}
    assert response.json()["regression_case_ids"] == [CASE]


def test_impact_unavailable_and_inconsistent_data(impact_env, caplog):
    app, client, _ = impact_env
    with Session(app.state.engine) as session, session.begin():
        session.add(DerivationRow(baseline_id=NEW))
    url = f"/api/baselines/{NEW}/impact"
    params = {"against": OLD}

    def unavailable(*_):
        raise NotImplementedError

    app.dependency_overrides[get_analyzer] = lambda: unavailable
    assert client.get(url, params=params).status_code == 501

    def inconsistent(*_):
        raise ValueError("broken graph")

    app.dependency_overrides[get_analyzer] = lambda: inconsistent
    assert client.get(url, params=params).status_code == 500
    assert f"基线 {OLD} → {NEW} 的影响分析数据不一致" in caplog.text


def test_impact_identifies_derived_empty_new_baseline(impact_env):
    app, client, _ = impact_env
    with Session(app.state.engine) as session, session.begin():
        session.add(DerivationRow(baseline_id=NEW))
    response = client.get(f"/api/baselines/{NEW}/impact", params={"against": OLD})
    assert response.status_code == 200, response.text
    assert response.json()["to_baseline"] == NEW
    assert response.json()["regression_case_ids"] == []
    assert response.json()["old_baseline_derived"] is False
