"""Synchronous, isolated TrainLab runs; verdicts are supplied by the owner oracle."""

from __future__ import annotations

import hashlib
import logging
import os
from datetime import UTC, datetime
from typing import Literal
from uuid import uuid4

import httpx
from fastapi import Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from veriloop.adapters.trainlab_script import FIXTURES, ROUTES
from veriloop.adapters.trainlab_target import TrainLabTarget
from veriloop.execution import Executor
from veriloop.execution.script import ScriptTarget
from veriloop.model.execution import Actual, Prep
from veriloop.model.schema import ConstraintModel, TestCase
from veriloop.model.script import CompiledScript
from veriloop.oracle.judge import judge
from veriloop_api.db.models import (
    BaselineRow,
    DerivationRow,
    ExecutionRow,
    RequirementRow,
    TestCaseRow,
    TestRunRow,
    TraceLinkRow,
)
from veriloop_api.defects import (
    execution_defects,
    execution_view,
    finish_run_defects,
    lock_baseline,
)
from veriloop_api.scripts import latest_approved

logger = logging.getLogger(__name__)


def get_judge():
    return judge


def get_transport_factory():
    return lambda target: httpx.Client(base_url=target, timeout=10.0)


JUDGE_DEPENDENCY = Depends(get_judge)
TRANSPORT_DEPENDENCY = Depends(get_transport_factory)


class RunInput(BaseModel):
    case_ids: list[str] | None = None
    executor: Literal["adapter", "script"] = "adapter"


def load_run_executions(session, run_id):
    """Load the execution records and their associated cases for a run."""
    return session.execute(
        select(ExecutionRow, TestCaseRow)
        .join(TestCaseRow, ExecutionRow.case_pk == TestCaseRow.pk)
        .where(ExecutionRow.run_id == run_id)
    ).all()


def summarize_run(run, executions, cases):
    """Compute the effective counts and skip reasons shared by run views and metrics."""
    done = {case.case_id for _, case in executions}
    counts = {
        x: 0 for x in ("PASS", "FAIL", "ERROR", "BLOCKED", "INCONCLUSIVE", "SKIPPED", "pending")
    }
    for execution, _ in executions:
        counts[execution.corrected_verdict or execution.verdict or "pending"] += 1
    skipped = []
    for case_id in run.selected_case_ids:
        if case_id in done:
            continue
        item = cases.get(case_id)
        if run.executor == "script":
            # SPEC-009 第 7 节：脚本运行中未执行的用例，原因是没有已批准的脚本。
            skip_reason = "无已批准的脚本" if item and run.status == "finished" else None
        else:
            skip_reason = TrainLabTarget.skip_reason(item.content) if item else None
        if skip_reason:
            skipped.append({"case_id": case_id, "reason": skip_reason})
        elif item and item.content["method"] == "ST" and run.status == "finished":
            skipped.append({"case_id": case_id, "reason": "暂不支持状态转换用例"})
        elif run.status != "running":
            reason = "运行中止，未执行" if run.status == "aborted" else "未执行，原用例已替换"
            skipped.append({"case_id": case_id, "reason": reason})
    counts["SKIPPED"] = len(skipped)
    return counts, skipped


def _view(session, run):
    executions = load_run_executions(session, run.id)
    cases = {
        x.case_id: x
        for x in session.scalars(
            select(TestCaseRow).where(TestCaseRow.baseline_id == run.baseline_id)
        )
    }
    counts, skipped = summarize_run(run, executions, cases)
    return {
        "id": run.id,
        "baseline_id": run.baseline_id,
        "mode": run.mode,
        "executor": run.executor,
        "target": run.target,
        "started_at": run.started_at,
        "finished_at": run.finished_at,
        "status": run.status,
        "selected_case_ids": run.selected_case_ids,
        "counts": counts,
        "corrected_count": sum(
            execution.corrected_verdict is not None for execution, _ in executions
        ),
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
                    scripts: dict[str, tuple[str, int, CompiledScript]] = {}
                    if data.executor == "script":
                        scripts = {
                            case_id: (
                                script.id,
                                script.version,
                                CompiledScript.model_validate(script.content),
                            )
                            for case_id, script in latest_approved(session, id).items()
                        }
                        has_supported = any(case_id in scripts for case_id in selected)
                    else:
                        has_supported = any(
                            row.case_id in selected
                            and TrainLabTarget.skip_reason(row.content) is None
                            for row in rows
                        )
                    missing = [x for x in selected if x not in all_ids]
                    if missing:
                        raise HTTPException(404, detail={"missing_case_ids": missing})
                    unclear_requirements = frozenset(
                        session.scalars(
                            select(RequirementRow.item_id).where(
                                RequirementRow.model_id == baseline.model_id,
                                RequirementRow.status == "需澄清",
                            )
                        )
                    )
                    session.add(
                        TestRunRow(
                            id=run_id,
                            baseline_id=id,
                            mode="deterministic",
                            target=target,
                            started_at=datetime.now(UTC).isoformat(),
                            status="running",
                            selected_case_ids=selected,
                            executor=data.executor,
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
                lab = TrainLabTarget(
                    client,
                    transport_error=httpx.TransportError,
                    timeout_error=httpx.TimeoutException,
                )

                def judge_case(
                    case: TestCase, model: ConstraintModel, prep: Prep, actual: Actual | None
                ):
                    return oracle(case, model, prep, actual, unclear_requirements)

                if data.executor == "script":
                    script_target = ScriptTarget(
                        client,
                        {case_id: script for case_id, (_, _, script) in scripts.items()},
                        routes=ROUTES,
                        fixtures=FIXTURES,
                        transport_error=httpx.TransportError,
                        timeout_error=httpx.TimeoutException,
                    )
                    executor = Executor(model, script_target, judge_case)
                else:
                    executor = Executor(model, lab, judge_case)
                if not has_supported:
                    lab.reset()
                for case_id in selected:
                    with Session(engine) as session, session.begin():
                        row = session.scalar(
                            select(TestCaseRow).where(
                                TestCaseRow.baseline_id == id, TestCaseRow.case_id == case_id
                            )
                        )
                        script_id: str | None = None
                        script_version: int | None = None
                        if data.executor == "script":
                            if case_id not in scripts:
                                continue
                            script_id, script_version, _ = scripts[case_id]
                        elif TrainLabTarget.skip_reason(row.content):
                            continue
                        case = TestCase.model_validate(row.content)
                        execution_id = str(uuid4())
                        session.add(
                            ExecutionRow(
                                id=execution_id,
                                run_id=run_id,
                                case_pk=row.pk,
                                started_at=datetime.now(UTC).isoformat(),
                                script_id=script_id,
                                script_version=script_version,
                            )
                        )
                        session.add(
                            TraceLinkRow(
                                baseline_id=id, source=case_id, target=execution_id, kind="verifies"
                            )
                        )
                    result = executor.run(case)
                    prep, actual, verdict = result.prep, result.actual, result.verdict
                    with Session(engine) as session, session.begin():
                        record = session.get(ExecutionRow, execution_id)
                        record.prep = prep.model_dump(mode="json")
                        record.actual = actual.model_dump(mode="json") if actual else None
                        record.verdict = verdict.verdict if verdict else None
                        record.verdict_detail = verdict.model_dump(mode="json") if verdict else None
                        record.finished_at = datetime.now(UTC).isoformat()
            state = "finished"
        except Exception:
            logger.exception("测试运行 %s 中止", run_id)
            state = "aborted"
        with Session(engine) as session, session.begin():
            lock_baseline(session, id)
            run = session.get(TestRunRow, run_id)
            run.status = state
            run.finished_at = datetime.now(UTC).isoformat()
            finish_run_defects(session, run)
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
            run = session.get(TestRunRow, id)
            if run is None:
                raise HTTPException(404, detail="运行不存在")
            rows = session.execute(
                select(ExecutionRow, TestCaseRow)
                .join(TestCaseRow, ExecutionRow.case_pk == TestCaseRow.pk)
                .where(ExecutionRow.run_id == id)
                .order_by(ExecutionRow.started_at, ExecutionRow.id)
            ).all()
            defects = execution_defects(session, run.baseline_id, [row.id for row, _ in rows])
            return [execution_view(row, case, defects.get(row.id, [])) for row, case in rows]
