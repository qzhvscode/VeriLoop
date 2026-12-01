from collections import Counter
from contextlib import nullcontext
from pathlib import Path

import yaml
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from trainlab.app import create_app as create_trainlab
from veriloop.model.codec import load_yaml
from veriloop_api.db.models import TestCaseRow as CaseRow
from veriloop_api.db.models import TraceLinkRow
from veriloop_api.main import create_app, get_deriver
from veriloop_api.runs import get_transport_factory


def unavailable(*_):
    raise NotImplementedError


def test_trainlab_baseline_derives_and_executes_all_supported_cases(tmp_path, monkeypatch):
    monkeypatch.setenv("VERILOOP_TRAINLAB_URL", "http://isolated-trainlab")
    app = create_app(f"sqlite:///{tmp_path / 'api.db'}")
    lab = create_trainlab(str(tmp_path / "lab.db"), test_mode=True)
    model = load_yaml(Path("core/tests/golden/trainlab/model.yaml").read_text(encoding="utf8"))
    with TestClient(lab) as target, TestClient(app) as client:
        app.dependency_overrides[get_transport_factory] = lambda: lambda _: nullcontext(target)
        imported = submit(client, model)
        assert imported.status_code == 201
        model_id = imported.json()["id"]
        approve_all(client, model_id, model)
        baseline = client.post(
            f"/api/models/{model_id}/baselines", json={"id": "TL-B1", "approved_by": "test"}
        )
        assert baseline.status_code == 201
        derived = client.post("/api/baselines/TL-B1/derivations")
        assert derived.status_code == 200
        cases = [row["test_case"] for row in derived.json()]
        assert len(cases) == 126
        assert all(case["method"] in {"ECP", "BVA"} for case in cases[:79])
        assert all(case["method"] == "ST" for case in cases[79:118])
        assert all(case["method"] == "DT" for case in cases[118:])
        response = client.post("/api/baselines/TL-B1/runs")
        assert response.status_code == 201
        run = response.json()
        assert run["status"] == "finished"
        assert run["counts"] == {
            "PASS": 86,
            "FAIL": 2,
            "ERROR": 0,
            "BLOCKED": 14,
            "INCONCLUSIVE": 0,
            "SKIPPED": 24,
            "pending": 0,
        }
        assert Counter(case["reason"] for case in run["skipped"]) == {
            "暂不支持状态机 sm.seat": 12,
            "暂不支持状态机 sm.ticket": 2,
            "时钟驱动的非法事件，模型预期待修订": 2,
            "暂不支持判定表用例": 8,
        }
        executions = client.get(f"/api/runs/{run['id']}/executions")
        assert executions.status_code == 200 and len(executions.json()) == 102
        results = {row["case_id"]: row for row in executions.json()}
        methods = {case["id"]: case["method"] for case in cases}
        assert Counter(
            row["verdict"] for row in results.values() if methods[row["case_id"]] != "ST"
        ) == {"PASS": 76, "BLOCKED": 3}
        identity_blocked = [
            row
            for row in results.values()
            if row["case_id"].startswith("TC-dom.identity_valid-") and row["verdict"] == "BLOCKED"
        ]
        assert len(identity_blocked) == 3
        assert all(row["actual"] is None for row in identity_blocked)
        assert all(
            "公开接口无法录入" in row["prep"]["failure"]["message"] for row in identity_blocked
        )
        assert {"长度不是18位", "前17位非数字", "末位非数字或X"} == {
            row["prep"]["failure"]["message"].split("「")[1].split("」")[0]
            for row in identity_blocked
        }
        fields = {case["id"]: case["constraint"] for case in cases}
        assert {
            fields[row["case_id"]]
            for row in results.values()
            if methods[row["case_id"]] in {"ECP", "BVA"}
        } == {case["constraint"] for case in cases if case["method"] in {"ECP", "BVA"}}
        first_payment = results["TC-sm.order-ST-01"]
        assert first_payment["prep"]["bindings"]["var.passenger_count"] == "1"
        assert first_payment["actual"]["observed"]["order.sold_seat_count_diff"] == "0"
        timeout = results["TC-sm.order-ST-02"]["actual"]
        assert timeout["evidence"][0]["path"] == "/__test__/clock"
        assert timeout["evidence"][1]["path"].startswith("/api/orders/")
        assert timeout["observed"]["order.status"] == "已取消"
        late = results["TC-sm.order-ST-04"]["actual"]["observed"]
        assert late["payment.new_full_refund_count"] == "1"
        assert late["payment.full_refund_amount_diff"] == "0.00"
        repeat = results["TC-sm.order-ST-05"]["actual"]["observed"]
        assert repeat["payment.response_difference_count"] == "0"
        retry = results["TC-sm.refund_request-ST-04"]["actual"]["observed"]
        assert retry["refund.original_seat_reclaimed_count"] == "0"
        blocked = results["TC-sm.refund_request-ST-02"]
        assert blocked["verdict"] == "BLOCKED" and blocked["actual"] is None
        assert "退款处理中不可独立建立" in blocked["prep"]["failure"]["message"]
        blocked_event = results["TC-sm.refund_request-ST-05"]
        assert blocked_event["verdict"] == "BLOCKED" and blocked_event["actual"] is None
        assert "无法单独施加退款结果" in blocked_event["prep"]["failure"]["message"]
        failures = {key: row for key, row in results.items() if row["verdict"] == "FAIL"}
        assert set(failures) == {"TC-sm.refund_request-ST-10", "TC-sm.refund_request-ST-14"}
        for row in failures.values():
            assert row["expected"] == "out.invalid_transition"
            assert row["actual"]["http_status"] == 422
            assert row["actual"]["error_code"] == "REFUND_NOT_ALLOWED"
            assert [defect["status"] for defect in row["defects"]] == ["待确认"]


def test_terminal_timeout_with_explicit_outcome_executes(tmp_path, monkeypatch):
    monkeypatch.setenv("VERILOOP_TRAINLAB_URL", "http://isolated-trainlab")
    app = create_app(f"sqlite:///{tmp_path / 'api.db'}")
    lab = create_trainlab(str(tmp_path / "lab.db"), test_mode=True)
    model = load_yaml(Path("core/tests/golden/trainlab/model.yaml").read_text(encoding="utf8"))
    order = next(machine for machine in model["state_machines"] if machine["id"] == "sm.order")
    states = {"TC-sm.order-ST-06": "已支付", "TC-sm.order-ST-08": "已取消"}
    for state, suffix in (("已支付", "paid"), ("已取消", "cancelled")):
        outcome = f"out.test_timeout_{suffix}"
        model["outcomes"].append(
            {
                "id": outcome,
                "kind": "accept",
                "assertions": [{"target": "order.status", "op": "eq", "expr": f"'{state}'"}],
            }
        )
        order["illegal_events"].append(
            {"state": state, "event": "超时", "outcome": outcome, "refines": ["REQ-PAY-03"]}
        )
    with TestClient(lab) as target, TestClient(app) as client:
        app.dependency_overrides[get_transport_factory] = lambda: lambda _: nullcontext(target)
        imported = submit(client, model)
        assert imported.status_code == 201, imported.text
        model_id = imported.json()["id"]
        approve_all(client, model_id, model)
        baseline = client.post(
            f"/api/models/{model_id}/baselines", json={"id": "TL-B1", "approved_by": "test"}
        )
        assert baseline.status_code == 201, baseline.text
        derived = client.post("/api/baselines/TL-B1/derivations")
        assert derived.status_code == 200, derived.text
        response = client.post("/api/baselines/TL-B1/runs", json={"case_ids": list(states)})
        assert response.status_code == 201, response.text
        run = response.json()
        assert run["counts"]["PASS"] == 2 and run["skipped"] == []
        executions = client.get(f"/api/runs/{run['id']}/executions").json()
        assert {
            row["case_id"]: row["actual"]["observed"]["order.status"] for row in executions
        } == states


def test_decision_table_source_is_validated_and_execution_is_skipped(tmp_path, monkeypatch):
    monkeypatch.setenv("VERILOOP_TRAINLAB_URL", "http://isolated-trainlab")
    app = create_app(f"sqlite:///{tmp_path / 'api.db'}")
    lab = create_trainlab(str(tmp_path / "lab.db"), test_mode=True)
    model = load_yaml(Path("core/tests/golden/trainlab/model.yaml").read_text(encoding="utf8"))
    table = next(item for item in model["decision_tables"] if item["id"] == "dt.refund_fee")
    case = {
        "id": "TC-dt.refund_fee-DT-01",
        "method": "DT",
        "constraint": table["id"],
        "requirements": table["refines"],
        "derivation": {"rule": "R1", "conditions": {"C1": "否"}},
        "derivation_key": "0123456789ab",
        "inputs": {},
        "preconditions": [],
        "expected": "out.reject_req_rfd_01",
        "baseline": "TL-B1",
    }
    with TestClient(lab) as target, TestClient(app) as client:
        app.dependency_overrides[get_transport_factory] = lambda: lambda _: nullcontext(target)
        imported = submit(client, model)
        assert imported.status_code == 201, imported.text
        model_id = imported.json()["id"]
        approve_all(client, model_id, model)
        assert (
            client.post(
                f"/api/models/{model_id}/baselines", json={"id": "TL-B1", "approved_by": "test"}
            ).status_code
            == 201
        )
        url = "/api/baselines/TL-B1"
        for invalid in (
            {**case, "constraint": "dom.passenger_count"},
            {**case, "requirements": list(reversed(case["requirements"]))},
            {**case, "derivation": {"rule": "R1"}},
        ):
            app.dependency_overrides[get_deriver] = lambda invalid=invalid: lambda *_: [invalid]
            assert client.post(f"{url}/derivations").status_code == 500
        app.dependency_overrides[get_deriver] = lambda: lambda *_: [case]
        derived = client.post(f"{url}/derivations")
        assert derived.status_code == 200, derived.text
        assert client.get(f"{url}/test-cases", params={"method": "DT"}).json() == derived.json()
        response = client.post(f"{url}/runs", json={"case_ids": [case["id"]]})
        assert response.status_code == 201, response.text
        run = response.json()
        assert run["status"] == "finished" and run["counts"]["SKIPPED"] == 1
        assert run["skipped"] == [{"case_id": case["id"], "reason": "暂不支持判定表用例"}]
        assert client.get(f"/api/runs/{run['id']}/executions").json() == []


def submit(client, model):
    return client.post(
        "/api/models", content=yaml.safe_dump(model, allow_unicode=True).encode("utf8")
    )


def approve_all(client, model_id, model):
    for group in ("variables", "domains", "decision_tables", "state_machines"):
        for item in model[group]:
            response = client.post(
                f"/api/models/{model_id}/items/{item['id']}/reviews",
                json={"decision": "approved", "reviewer": "负责人", "comment": "核对通过"},
            )
            assert response.status_code == 201


def test_derivation_and_model_listing(tmp_path, register_change):
    app = create_app(f"sqlite:///{tmp_path / 'api.db'}")
    model = load_yaml(Path("core/tests/golden/trainlab/model.yaml").read_text(encoding="utf8"))
    calls = []

    def fake(snapshot, baseline):
        calls.append(baseline)
        return [
            {
                "id": "TC-dom.passenger_count-ECP-01",
                "method": "ECP",
                "constraint": "dom.passenger_count",
                "requirements": ["REQ-ORD-01", "REQ-ORD-11"],
                "derivation": {"class": "valid", "valid": True},
                "derivation_key": "abc",
                "inputs": {"var.passenger_count": "3"},
                "preconditions": [],
                "expected": "out.order_created",
                "baseline": baseline,
            }
        ]

    with TestClient(app) as client:
        mid = submit(client, model).json()["id"]
        summaries = client.get("/api/models").json()
        assert summaries[0]["id"] == mid and summaries[0]["imported_at"]
        assert summaries[0]["review_counts"]["draft"] == 36
        approve_all(client, mid, model)
        assert (
            client.post(
                f"/api/models/{mid}/baselines", json={"id": "TL-B1", "approved_by": "负责人"}
            ).status_code
            == 201
        )
        assert client.get("/api/models").json()[0]["latest_baseline_id"] == "TL-B1"
        app.dependency_overrides[get_deriver] = lambda: unavailable
        assert client.post("/api/baselines/TL-B1/derivations").status_code == 501
        assert client.get("/api/baselines/TL-B1/test-cases").json() == []
        app.dependency_overrides[get_deriver] = lambda: fake
        first = client.post("/api/baselines/TL-B1/derivations")
        assert first.status_code == 200 and first.json()[0]["outcome"]["id"] == "out.order_created"
        assert client.post("/api/baselines/TL-B1/derivations").json() == first.json()
        assert calls == ["TL-B1"]
        with Session(app.state.engine) as session:
            assert len(session.scalars(select(CaseRow)).all()) == 1
            edges = session.scalars(select(TraceLinkRow)).all()
            assert len(edges) == 1
            assert (edges[0].baseline_id, edges[0].source, edges[0].target, edges[0].kind) == (
                "TL-B1",
                "dom.passenger_count",
                "TC-dom.passenger_count-ECP-01",
                "derives",
            )
        for key, value in [
            ("method", "ECP"),
            ("constraint", "dom.passenger_count"),
            ("requirement", "REQ-ORD-01"),
        ]:
            assert (
                len(client.get("/api/baselines/TL-B1/test-cases", params={key: value}).json()) == 1
            )
            assert (
                client.get("/api/baselines/TL-B1/test-cases", params={key: "missing"}).json() == []
            )
        assert client.get("/api/baselines/missing/test-cases").status_code == 404
        assert register_change(client, mid).status_code == 201
        assert (
            client.post(
                f"/api/models/{mid}/baselines",
                json={
                    "id": "TL-B2",
                    "approved_by": "负责人",
                    "parent": "TL-B1",
                    "change_request": "CR-001",
                },
            ).status_code
            == 201
        )
        empty_calls = []

        def empty(snapshot, baseline):
            empty_calls.append(baseline)
            return []

        app.dependency_overrides[get_deriver] = lambda: empty
        assert client.post("/api/baselines/TL-B2/derivations").json() == []
        assert client.post("/api/baselines/TL-B2/derivations").json() == []
        assert empty_calls == ["TL-B2"]
