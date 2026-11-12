"""Synchronous, isolated TrainLab runs; verdicts are supplied by the owner oracle."""

from __future__ import annotations

import hashlib
import os
from datetime import UTC, datetime
from uuid import uuid4
from zoneinfo import ZoneInfo

import httpx
from fastapi import Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from veriloop.adapters.trainlab import AdapterError, PassengerFixture, RefundFixture, execute
from veriloop.model.execution import Actual, Evidence, Prep, PrepFailure, PrepStep, Verdict
from veriloop.model.schema import ConstraintModel, TestCase
from veriloop.oracle.judge import judge
from veriloop_api.db.models import BaselineRow, DerivationRow, ExecutionRow, TestCaseRow, TestRunRow

SUPPORTED = {"dom.passenger_count", "dom.refund_lead"}
NOW = datetime(2026, 11, 1, 0, 0, tzinfo=ZoneInfo("Asia/Shanghai"))
DEPARTURE = datetime(2026, 11, 13, 8, 0, tzinfo=ZoneInfo("Asia/Shanghai"))


def get_judge():
    return judge


def get_transport_factory():
    return lambda target: httpx.Client(base_url=target, timeout=10.0)


JUDGE_DEPENDENCY = Depends(get_judge)
TRANSPORT_DEPENDENCY = Depends(get_transport_factory)


class RunInput(BaseModel):
    case_ids: list[str] | None = None


class PrepProblem(Exception):
    def __init__(self, step: str, kind: str, message: str):
        self.step, self.kind, self.message = step, kind, message
        super().__init__(message)


def _step(client, prep, name, method, path, payload=None):
    try:
        response = getattr(client, method)(
            path, **({"json": payload} if payload is not None else {})
        )
    except httpx.TransportError as exc:
        prep.steps.append(PrepStep(name=name, ok=False, detail="传输失败"))
        raise PrepProblem(name, "environment_error", "传输失败") from exc
    ok = 200 <= response.status_code < 300
    prep.steps.append(PrepStep(name=name, ok=ok, detail=f"HTTP {response.status_code}"))
    if not ok:
        kind = (
            "environment_error"
            if path.startswith("/__test__/") or response.status_code >= 500
            else "precondition_unmet"
        )
        raise PrepProblem(name, kind, f"HTTP {response.status_code}")
    try:
        return response.json()
    except ValueError as exc:
        raise PrepProblem(name, "environment_error", "响应不是 JSON") from exc


def _prepare(client, case, prep):
    if case.preconditions:
        raise PrepProblem("前置条件", "precondition_unmet", "无法建立声明的前置条件")
    clock = _step(
        client, prep, "设置初始时钟", "post", "/__test__/clock", {"set_time": NOW.isoformat()}
    )
    if not isinstance(clock, dict) or clock.get("now") != NOW.isoformat():
        raise PrepProblem("设置初始时钟", "environment_error", "时钟响应不匹配")
    _step(client, prep, "重置靶场", "post", "/__test__/reset")
    passenger = PassengerFixture(
        1, "G7101", "2026-11-13", "南京南", "上海虹桥", "二等座", (1, 2, 3, 4, 5, 6), NOW
    )
    if case.constraint == "dom.passenger_count":
        payload = {
            "account_id": 1,
            "number": "G7101",
            "travel_date": "2026-11-13",
            "origin": "南京南",
            "destination": "上海虹桥",
            "seat_class": "二等座",
            "passenger_ids": [6],
        }
        probe = _step(client, prep, "读取票价", "post", "/api/orders", payload)
        if (
            not isinstance(probe, dict)
            or not isinstance(probe.get("id"), int)
            or not isinstance(probe.get("amount"), str)
        ):
            raise PrepProblem("读取票价", "precondition_unmet", "未获得票价")
        prep.bindings["var.fare"] = probe["amount"]
        _step(client, prep, "释放预备订单", "post", f"/api/orders/{probe['id']}/cancel")
        return passenger
    payload = {
        "account_id": 1,
        "number": "G7101",
        "travel_date": "2026-11-13",
        "origin": "南京南",
        "destination": "上海虹桥",
        "seat_class": "二等座",
        "passenger_ids": [1],
    }
    order = _step(client, prep, "下单", "post", "/api/orders", payload)
    if not isinstance(order, dict) or not isinstance(order.get("id"), int):
        raise PrepProblem("下单", "precondition_unmet", "未获得订单")
    _step(client, prep, "支付", "post", f"/api/orders/{order['id']}/pay")
    tickets = _step(client, prep, "查询客票", "get", "/api/tickets")
    matching = (
        [x for x in tickets if x.get("order_id") == order["id"] and x.get("status") == "有效"]
        if isinstance(tickets, list)
        else []
    )
    if (
        len(matching) != 1
        or not isinstance(matching[0].get("id"), int)
        or not isinstance(matching[0].get("price"), str)
    ):
        raise PrepProblem("查询客票", "precondition_unmet", "未获得唯一有效客票")
    prep.bindings["var.fare"] = matching[0]["price"]
    return RefundFixture(matching[0]["id"], DEPARTURE)


class _Transport:
    def __init__(self, client, prep):
        self.client, self.prep = client, prep
        self.business_started = False

    def post(self, url, *, json):
        if url == "/__test__/clock":
            try:
                response = self.client.post(url, json=json)
            except httpx.TransportError as exc:
                self.prep.steps.append(PrepStep(name="设置用例时钟", ok=False, detail="传输失败"))
                raise PrepProblem("设置用例时钟", "environment_error", "传输失败") from exc
            self.prep.steps.append(
                PrepStep(
                    name="设置用例时钟",
                    ok=response.status_code == 200,
                    detail=f"HTTP {response.status_code}",
                )
            )
            return response
        self.business_started = True
        return self.client.post(url, json=json)


def _perform(client, case, model, oracle):
    prep = Prep(status="ready")
    actual = None
    try:
        fixture = _prepare(client, case, prep)
        observations_evidence = []

        def read_observation(params):
            try:
                response = client.get("/__test__/observations", params=params)
                body = response.json()
                observations_evidence.append(
                    Evidence(
                        method="GET",
                        path="/__test__/observations",
                        request=params,
                        status_code=response.status_code,
                        response=body,
                    )
                )
                return body if response.status_code == 200 and isinstance(body, dict) else {}
            except (httpx.TransportError, ValueError):
                return {}

        before = (
            read_observation({"ticket_id": fixture.ticket_id})
            if isinstance(fixture, RefundFixture)
            else {}
        )
        before_evidence_count = len(observations_evidence)
        transport = _Transport(client, prep)
        try:
            evidence = execute(case, fixture, transport)
        except AdapterError as exc:
            kind = (
                "environment_error"
                if prep.steps and prep.steps[-1].name == "设置用例时钟"
                else "precondition_unmet"
            )
            if kind == "environment_error":
                prep.steps[-1].ok = False
                prep.steps[-1].detail = str(exc)
            raise PrepProblem("适配器准备", kind, str(exc)) from exc
        except httpx.TimeoutException:
            actual = Actual(transport="timeout")
        except httpx.TransportError:
            actual = Actual(transport="error")
        else:
            business = evidence[-1]
            body = business.response if isinstance(business.response, dict) else {}
            observed = {}
            if case.constraint == "dom.passenger_count":
                for key in ("status", "amount"):
                    if key in body:
                        observed[f"order.{key}"] = None if body[key] is None else str(body[key])
                if "deadline" in body and "created_at" in body:
                    try:
                        delta = datetime.fromisoformat(body["deadline"]) - datetime.fromisoformat(
                            body["created_at"]
                        )
                        observed["order.payment_window_minutes"] = str(
                            int(delta.total_seconds() / 60)
                        )
                    except (ValueError, TypeError):
                        pass
                if isinstance(body.get("id"), int):
                    snapshot = read_observation({"order_id": body["id"]})
                    if isinstance(snapshot.get("locked_seat_count"), int):
                        observed["order.locked_seat_count_diff"] = str(
                            snapshot["locked_seat_count"] - int(case.inputs["var.passenger_count"])
                        )
            else:
                for key in ("fee", "amount"):
                    if key in body:
                        observed[f"refund.{key}"] = None if body[key] is None else str(body[key])
                after = read_observation({"ticket_id": fixture.ticket_id})
                for key, name in (
                    ("ticket_status", "ticket.status"),
                    ("seat_status", "seat.status"),
                ):
                    if key in after:
                        observed[name] = None if after[key] is None else str(after[key])
                if isinstance(before.get("refund_request_count"), int) and isinstance(
                    after.get("refund_request_count"), int
                ):
                    observed["refund.new_request_count"] = str(
                        after["refund_request_count"] - before["refund_request_count"]
                    )
            actual = Actual(
                transport="ok",
                http_status=business.status_code,
                error_code=body.get("code"),
                observed=observed,
                evidence=[
                    *observations_evidence[:before_evidence_count],
                    business,
                    *observations_evidence[before_evidence_count:],
                ],
            )
    except PrepProblem as exc:
        prep.status = "failed"
        prep.failure = PrepFailure(step=exc.step, kind=exc.kind, message=exc.message)
        if prep.steps and prep.steps[-1].name == exc.step:
            prep.steps[-1].ok = False
            prep.steps[-1].detail = exc.message
        else:
            prep.steps.append(PrepStep(name=exc.step, ok=False, detail=exc.message))
    try:
        verdict = oracle(case, model, prep, actual)
    except NotImplementedError:
        verdict = None
    if verdict is not None:
        verdict = Verdict.model_validate(verdict)
    return prep, actual, verdict


def _view(session, run):
    executions = session.execute(
        select(ExecutionRow, TestCaseRow)
        .join(TestCaseRow, ExecutionRow.case_pk == TestCaseRow.pk)
        .where(ExecutionRow.run_id == run.id)
    ).all()
    done = {case.case_id for _, case in executions}
    counts = {
        x: 0 for x in ("PASS", "FAIL", "ERROR", "BLOCKED", "INCONCLUSIVE", "SKIPPED", "pending")
    }
    for execution, _ in executions:
        counts[execution.verdict or "pending"] += 1
    cases = {
        x.case_id: x
        for x in session.scalars(
            select(TestCaseRow).where(TestCaseRow.baseline_id == run.baseline_id)
        )
    }
    skipped = []
    for case_id in run.selected_case_ids:
        if case_id in done:
            continue
        item = cases.get(case_id)
        if item and item.content["constraint"] not in SUPPORTED:
            skipped.append({"case_id": case_id, "reason": "暂不支持该字段域"})
        elif run.status != "running":
            reason = "运行中止，未执行" if run.status == "aborted" else "未执行，原用例已替换"
            skipped.append({"case_id": case_id, "reason": reason})
    counts["SKIPPED"] = len(skipped)
    return {
        "id": run.id,
        "baseline_id": run.baseline_id,
        "mode": run.mode,
        "target": run.target,
        "started_at": run.started_at,
        "finished_at": run.finished_at,
        "status": run.status,
        "selected_case_ids": run.selected_case_ids,
        "counts": counts,
        "skipped": skipped,
    }


def install_run_routes(app, engine):
    @app.post("/api/baselines/{id}/runs", status_code=201)
    def start_run(
        id: str,
        data: RunInput | None = None,
        oracle=JUDGE_DEPENDENCY,
        factory=TRANSPORT_DEPENDENCY,
    ):
        if data is None:
            data = RunInput()
        target = os.environ.get("VERILOOP_TRAINLAB_URL")
        if not target:
            raise HTTPException(503, detail="未配置靶场地址")
        if data.case_ids is not None and len(set(data.case_ids)) != len(data.case_ids):
            raise HTTPException(422, detail="用例编号不能重复")
        run_id = str(uuid4())
        lock_name = "veriloop:" + hashlib.sha256(target.encode()).hexdigest()[:48]
        with engine.connect() as connection:
            named_lock = False
            try:
                if engine.dialect.name == "mysql":
                    named_lock = (
                        connection.scalar(text("SELECT GET_LOCK(:name, 0)"), {"name": lock_name})
                        == 1
                    )
                    if not named_lock:
                        raise HTTPException(409, detail="靶场已有运行")
                    connection.commit()
                with Session(bind=connection) as session, session.begin():
                    if engine.dialect.name == "sqlite":
                        session.execute(text("BEGIN IMMEDIATE"))
                    baseline = session.scalar(
                        select(BaselineRow).where(BaselineRow.id == id).with_for_update()
                    )
                    if baseline is None:
                        raise HTTPException(404, detail="基线不存在")
                    if session.get(DerivationRow, id) is None:
                        raise HTTPException(409, detail="基线尚未推导用例")
                    if session.scalar(
                        select(TestRunRow.id)
                        .where(TestRunRow.target == target, TestRunRow.status == "running")
                        .limit(1)
                    ):
                        raise HTTPException(409, detail="靶场已有运行")
                    rows = session.scalars(
                        select(TestCaseRow)
                        .where(TestCaseRow.baseline_id == id)
                        .order_by(TestCaseRow.position)
                    ).all()
                    all_ids = [row.case_id for row in rows]
                    selected = all_ids if data.case_ids is None else data.case_ids
                    has_supported = any(
                        row.case_id in selected and row.content["constraint"] in SUPPORTED
                        for row in rows
                    )
                    missing = [x for x in selected if x not in all_ids]
                    if missing:
                        raise HTTPException(404, detail={"missing_case_ids": missing})
                    session.add(
                        TestRunRow(
                            id=run_id,
                            baseline_id=id,
                            mode="deterministic",
                            target=target,
                            started_at=datetime.now(UTC).isoformat(),
                            status="running",
                            selected_case_ids=selected,
                        )
                    )
                    snapshot = baseline.snapshot
                connection.commit()
            finally:
                if named_lock:
                    connection.execute(text("SELECT RELEASE_LOCK(:name)"), {"name": lock_name})
                    connection.commit()
        try:
            model = ConstraintModel.model_validate(snapshot)
            with factory(target) as client:
                if not has_supported:
                    response = client.post("/__test__/reset")
                    if response.status_code != 200:
                        raise RuntimeError("靶场重置失败")
                for case_id in selected:
                    with Session(engine) as session, session.begin():
                        row = session.scalar(
                            select(TestCaseRow).where(
                                TestCaseRow.baseline_id == id, TestCaseRow.case_id == case_id
                            )
                        )
                        if row.content["constraint"] not in SUPPORTED:
                            continue
                        case = TestCase.model_validate(row.content)
                        execution_id = str(uuid4())
                        session.add(
                            ExecutionRow(
                                id=execution_id,
                                run_id=run_id,
                                case_pk=row.pk,
                                started_at=datetime.now(UTC).isoformat(),
                            )
                        )
                    prep, actual, verdict = _perform(client, case, model, oracle)
                    with Session(engine) as session, session.begin():
                        record = session.get(ExecutionRow, execution_id)
                        record.prep = prep.model_dump(mode="json")
                        record.actual = actual.model_dump(mode="json") if actual else None
                        record.verdict = verdict.verdict if verdict else None
                        record.verdict_detail = verdict.model_dump(mode="json") if verdict else None
                        record.finished_at = datetime.now(UTC).isoformat()
            state = "finished"
        except Exception:
            state = "aborted"
        with Session(engine) as session, session.begin():
            run = session.get(TestRunRow, run_id)
            run.status = state
            run.finished_at = datetime.now(UTC).isoformat()
            session.flush()
            return _view(session, run)

    @app.get("/api/baselines/{id}/runs")
    def list_runs(id: str):
        with Session(engine) as session:
            if session.get(BaselineRow, id) is None:
                raise HTTPException(404, detail="基线不存在")
            return [
                _view(session, row)
                for row in session.scalars(
                    select(TestRunRow)
                    .where(TestRunRow.baseline_id == id)
                    .order_by(TestRunRow.started_at.desc(), TestRunRow.id.desc())
                )
            ]

    @app.get("/api/runs/{id}")
    def get_run(id: str):
        with Session(engine) as session:
            row = session.get(TestRunRow, id)
            if row is None:
                raise HTTPException(404, detail="运行不存在")
            return _view(session, row)

    @app.get("/api/runs/{id}/executions")
    def get_executions(id: str):
        with Session(engine) as session:
            if session.get(TestRunRow, id) is None:
                raise HTTPException(404, detail="运行不存在")
            rows = session.execute(
                select(ExecutionRow, TestCaseRow)
                .join(TestCaseRow, ExecutionRow.case_pk == TestCaseRow.pk)
                .where(ExecutionRow.run_id == id)
                .order_by(ExecutionRow.started_at, ExecutionRow.id)
            ).all()
            return [
                {
                    "id": x.id,
                    "run_id": x.run_id,
                    "case_id": case.case_id,
                    "expected": case.content["expected"],
                    "started_at": x.started_at,
                    "finished_at": x.finished_at,
                    "prep": x.prep,
                    "actual": x.actual,
                    "verdict": x.verdict,
                    "verdict_detail": x.verdict_detail,
                }
                for x, case in rows
            ]
