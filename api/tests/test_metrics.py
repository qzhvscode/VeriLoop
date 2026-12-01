import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from veriloop.model.codec import load_yaml
from veriloop_api.db.models import BaselineRow, DefectRow, ExecutionRow, ModelRow, TraceLinkRow
from veriloop_api.db.models import TestCaseRow as CaseRow
from veriloop_api.db.models import TestRunRow as RunRow
from veriloop_api.main import create_app


@pytest.fixture
def metrics_client(tmp_path):
    app = create_app(f"sqlite:///{tmp_path / 'metrics.db'}")
    snapshot = {
        "requirements": [{"id": value} for value in ("A", "B", "C")],
        "domains": [
            {"id": "dom.x", "partitions": [{"name": name} for name in ("a", "b", "empty")]}
        ],
        "decision_tables": [{"id": "dt.x", "rules": [{"id": "R1"}, {"id": "R2"}]}],
        "state_machines": [
            {
                "id": "sm.x",
                "states": [{"name": "s1"}, {"name": "s2"}],
                "events": ["x", "y"],
                "transitions": [{"id": "T1", "source": "s1", "event": "x"}],
            }
        ],
    }
    samples = [
        ("ea", "ECP", "dom.x", "A", {"class": "a"}),
        ("eb", "ECP", "dom.x", "B", {"class": "b"}),
        ("er", "ECP", "dom.x", "A", {"class": "invalid_rest"}),
        ("b1", "BVA", "dom.x", "B", {}),
        ("b2", "BVA", "dom.x", "A", {}),
        ("d1", "DT", "dt.x", "B", {"rule": "R1"}),
        ("t1", "ST", "sm.x", "C", {"kind": "transition", "transition": "T1"}),
        ("i1", "ST", "sm.x", "B", {"kind": "illegal_event", "state": "s1", "event": "y"}),
        ("i2", "ST", "sm.x", "C", {"kind": "illegal_event", "state": "s2", "event": "y"}),
    ]
    with TestClient(app) as client:
        with Session(app.state.engine) as session, session.begin():
            session.add(ModelRow(id="model", document=snapshot))
            session.flush()
            for id in ("TL-B1", "TL-B2"):
                session.add(
                    BaselineRow(
                        id=id,
                        model_id="model",
                        snapshot=snapshot,
                        content_hash="hash",
                        created_at="now",
                        approved_by="test",
                    )
                )
            session.flush()
            cases = {}
            for position, (id, method, constraint, requirement, derivation) in enumerate(samples):
                cases[id] = CaseRow(
                    baseline_id="TL-B1",
                    case_id=id,
                    position=position,
                    content={
                        "method": method,
                        "constraint": constraint,
                        "requirements": [requirement],
                        "derivation": derivation,
                    },
                )
                session.add(cases[id])
            for id, baseline, started, status, selected in (
                ("before", "TL-B1", "01", "finished", ["eb"]),
                ("between-empty", "TL-B1", "02", "finished", []),
                ("current", "TL-B1", "03", "finished", list(cases)),
                ("later-aborted", "TL-B1", "04", "aborted", ["ea", "eb"]),
                ("later-empty", "TL-B1", "05", "finished", []),
                ("foreign-empty", "TL-B2", "06", "finished", []),
            ):
                session.add(
                    RunRow(
                        id=id,
                        baseline_id=baseline,
                        started_at=started,
                        status=status,
                        mode="deterministic",
                        target="test",
                        selected_case_ids=selected,
                    )
                )
            session.flush()
            for run, case, verdict, correction in (
                ("before", "eb", "PASS", None),
                ("current", "ea", "PASS", None),
                ("current", "eb", "ERROR", None),
                ("current", "er", "PASS", None),
                ("current", "b1", "FAIL", "INCONCLUSIVE"),
                ("current", "b2", "PASS", None),
                ("current", "t1", "BLOCKED", None),
                ("current", "i1", "FAIL", None),
                ("current", "i2", None, None),
                ("later-aborted", "ea", "PASS", None),
            ):
                session.add(
                    ExecutionRow(
                        id=f"{run}-{case}",
                        run_id=run,
                        case_pk=cases[case].pk,
                        started_at="now",
                        verdict=verdict,
                        corrected_verdict=correction,
                    )
                )
            session.flush()
            for defect, source, status in (
                ("void", "current-b1", "已撤销"),
                ("new", "current-i1", "待确认"),
                ("old", "before-eb", "已确认"),
            ):
                session.add(
                    DefectRow(id=defect, execution_id=source, status=status, created_at="now")
                )
                session.add(
                    TraceLinkRow(baseline_id="TL-B1", source=source, target=defect, kind="detects")
                )
        yield client


def ratio(value):
    return value["covered"], value["total"], value["ratio"]


def test_metrics_default_coverage_and_previous(metrics_client):
    result = metrics_client.get("/api/baselines/TL-B1/metrics").json()
    assert result["run_id"] == "current"
    assert ratio(result["requirement_coverage"]["design"]) == (3, 3, "1.0000")
    assert ratio(result["requirement_coverage"]["execution"]) == (2, 3, "0.6667")
    assert [row["key"] for row in result["method_coverage"]] == [
        "partition",
        "boundary",
        "rule",
        "transition",
        "illegal_event",
    ]
    assert [ratio(row["design"]) for row in result["method_coverage"]] == [
        (2, 3, "0.6667"),
        (2, 2, "1.0000"),
        (1, 2, "0.5000"),
        (1, 1, "1.0000"),
        (2, 3, "0.6667"),
    ]
    assert [ratio(row["execution"]) for row in result["method_coverage"]] == [
        (1, 3, "0.3333"),
        (1, 2, "0.5000"),
        (0, 2, "0.0000"),
        (0, 1, "0.0000"),
        (1, 3, "0.3333"),
    ]
    assert result["verdicts"] == {
        "PASS": 3,
        "FAIL": 1,
        "ERROR": 1,
        "BLOCKED": 1,
        "INCONCLUSIVE": 1,
        "SKIPPED": 1,
        "pending": 1,
    }
    assert result["verdicts"] == metrics_client.get("/api/runs/current").json()["counts"]
    defects = result["defects"]
    assert defects["created_in_run"] == 2 and defects["open"] == 2
    assert defects["by_status"] == {"待确认": 1, "已确认": 1, "已撤销": 1, "已关闭": 0}
    previous = result["previous"]
    assert previous["run_id"] == "before"
    assert ratio(previous["requirement_coverage"]) == (1, 3, "0.3333")
    assert ratio(previous["method_coverage"][0]["execution"]) == (1, 3, "0.3333")
    assert all("design" not in row for row in previous["method_coverage"])
    assert previous["verdicts"]["PASS"] == 1


def test_metrics_no_run_explicit_empty_aborted_and_missing(metrics_client):
    no_run = metrics_client.get("/api/baselines/TL-B2/metrics")
    assert no_run.status_code == 200
    data = no_run.json()
    assert (
        data["run_id"]
        is data["verdicts"]
        is data["verdicts_definition"]
        is data["previous"]
        is None
    )
    assert ratio(data["requirement_coverage"]["design"]) == (0, 3, "0.0000")
    assert data["requirement_coverage"]["execution"] is None
    assert ratio(data["method_coverage"][1]["design"]) == (0, 0, None)
    assert all(row["execution"] is None for row in data["method_coverage"])
    assert data["defects"]["created_in_run"] is None and data["defects"]["open"] == 0
    path = "/api/baselines/TL-B1/metrics"
    empty = metrics_client.get(path, params={"run_id": "later-empty"}).json()
    assert empty["run_id"] == "later-empty" and sum(empty["verdicts"].values()) == 0
    assert empty["defects"]["created_in_run"] == 0 and empty["previous"]["run_id"] == "current"
    aborted = metrics_client.get(path, params={"run_id": "later-aborted"}).json()
    assert aborted["run_id"] == "later-aborted"
    assert aborted["verdicts"]["PASS"] == aborted["verdicts"]["SKIPPED"] == 1
    assert aborted["previous"]["run_id"] == "current"
    assert metrics_client.get(path, params={"run_id": "foreign-empty"}).status_code == 404
    assert metrics_client.get(path, params={"run_id": "missing"}).status_code == 404
    assert metrics_client.get("/api/baselines/missing/metrics").status_code == 404


def test_metrics_definitions_match_spec(metrics_client):
    spec = Path("docs/spec/SPEC-008_度量口径.md").read_text(encoding="utf-8")
    report = metrics_client.get("/api/baselines/TL-B1/metrics").json()
    for row in [report["requirement_coverage"], *report["method_coverage"]]:
        for level in ("design", "execution"):
            assert f"| {row[level]['definition']} |" in spec
    assert f"| {report['defects']['definition']} |" in spec
    assert f"固定文字（v0.2）：{report['verdicts_definition']}没有可用运行时" in spec


def test_metrics_ratio_openapi_requires_a_literal_decimal_point():
    path = Path("docs/api/openapi.yaml")
    schema = load_yaml(path.read_text(encoding="utf-8"))["components"]["schemas"]["MetricsRatio"]
    pattern = re.compile(schema["properties"]["ratio"]["pattern"])
    assert all(pattern.fullmatch(value) for value in ("0.0000", "0.1538", "1.0000"))
    assert not any(pattern.fullmatch(value) for value in ("0x1538", "1x0000", "0.153", "1.0001"))
