"""Lifecycle of defects backed by recorded executions."""

from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import HTTPException
from pydantic import BaseModel, StringConstraints
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from veriloop_api.db.models import (
    BaselineRow,
    DefectRow,
    ExecutionRow,
    TestCaseRow,
    TestRunRow,
    TraceLinkRow,
)

type DefectStatus = Literal["待确认", "已确认", "已撤销", "已关闭"]
type VerdictKind = Literal["PASS", "FAIL", "ERROR", "BLOCKED", "INCONCLUSIVE"]
type NonBlank = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class CorrectionInput(BaseModel):
    verdict: VerdictKind
    reason: NonBlank
    corrected_by: NonBlank


class ConfirmationInput(BaseModel):
    description: NonBlank


def lock_baseline(session: Session, baseline_id) -> str | None:
    """Serialize transitions within a baseline before reading mutable state."""
    if session.bind.dialect.name == "sqlite":
        session.execute(text("BEGIN IMMEDIATE"))
    return session.scalar(
        select(BaselineRow.id).where(BaselineRow.id == baseline_id).with_for_update()
    )


def _case_defects(baseline_id: str, case_pk: int):
    return (
        select(DefectRow)
        .join(ExecutionRow)
        .join(TestRunRow)
        .where(TestRunRow.baseline_id == baseline_id, ExecutionRow.case_pk == case_pk)
    )


def _detect(session: Session, execution: ExecutionRow, baseline_id: str, now: str) -> None:
    active = _case_defects(baseline_id, execution.case_pk).where(
        DefectRow.status.in_(("待确认", "已确认"))
    )
    if session.scalar(active.limit(1)) is not None:
        return
    defect_id = str(uuid4())
    session.add(DefectRow(id=defect_id, execution_id=execution.id, status="待确认", created_at=now))
    session.add(
        TraceLinkRow(baseline_id=baseline_id, source=execution.id, target=defect_id, kind="detects")
    )


def finish_run_defects(session: Session, run: TestRunRow) -> None:
    """Apply completed observations under the baseline write lock."""
    for execution in session.scalars(
        select(ExecutionRow).where(ExecutionRow.run_id == run.id).order_by(ExecutionRow.id)
    ):
        if execution.verdict == "FAIL" and execution.corrected_verdict is None:
            _detect(session, execution, run.baseline_id, run.finished_at)
        elif execution.verdict == "PASS":
            older = _case_defects(run.baseline_id, execution.case_pk).where(
                DefectRow.status == "已确认", TestRunRow.started_at < run.started_at
            )
            for defect in session.scalars(older):
                defect.status = "已关闭"
                defect.closed_at = run.finished_at


def execution_defects(session: Session, baseline_id: str, execution_ids: list[str]) -> dict:
    """Map execution IDs to their direct, baseline-scoped detects targets."""
    by_execution = {}
    if not execution_ids:
        return by_execution
    rows = session.execute(
        select(TraceLinkRow.source, DefectRow)
        .join(DefectRow, DefectRow.id == TraceLinkRow.target)
        .where(
            TraceLinkRow.baseline_id == baseline_id,
            TraceLinkRow.kind == "detects",
            TraceLinkRow.source.in_(execution_ids),
            DefectRow.execution_id == TraceLinkRow.source,
        )
        .order_by(DefectRow.created_at, DefectRow.id)
    )
    for execution_id, defect in rows:
        by_execution.setdefault(execution_id, []).append({"id": defect.id, "status": defect.status})
    return by_execution


def execution_view(execution: ExecutionRow, case: TestCaseRow, defects: list[dict]) -> dict:
    """Return the execution evidence, original verdict and correction history."""
    return {
        "id": execution.id,
        "run_id": execution.run_id,
        "case_id": case.case_id,
        "expected": case.content["expected"],
        "script_id": execution.script_id,
        "script_version": execution.script_version,
        "started_at": execution.started_at,
        "finished_at": execution.finished_at,
        "prep": execution.prep,
        "actual": execution.actual,
        "verdict": execution.verdict,
        "verdict_detail": execution.verdict_detail,
        "corrected_verdict": execution.corrected_verdict,
        "corrected_by": execution.corrected_by,
        "correction_reason": execution.correction_reason,
        "corrected_at": execution.corrected_at,
        "defects": defects,
    }


def _defect_details():
    return (
        select(DefectRow, TestCaseRow.case_id, TestRunRow.id, TestRunRow.baseline_id)
        .join(ExecutionRow, DefectRow.execution_id == ExecutionRow.id)
        .join(TestRunRow, ExecutionRow.run_id == TestRunRow.id)
        .join(TestCaseRow, ExecutionRow.case_pk == TestCaseRow.pk)
    )


def _defect_view(defect, case_id, run_id, baseline_id) -> dict:
    return {
        "id": defect.id,
        "execution_id": defect.execution_id,
        "case_id": case_id,
        "run_id": run_id,
        "baseline_id": baseline_id,
        "status": defect.status,
        "description": defect.description,
        "created_at": defect.created_at,
        "confirmed_at": defect.confirmed_at,
        "closed_at": defect.closed_at,
        "reason": defect.reason,
    }


def install_defect_routes(app, engine) -> None:
    @app.post("/api/executions/{id}/correction")
    def correct(id: str, data: CorrectionInput):
        scope = (
            select(TestRunRow.baseline_id).join(ExecutionRow).where(ExecutionRow.id == id)
        ).scalar_subquery()
        with Session(engine) as session, session.begin():
            baseline_id = lock_baseline(session, scope)
            if baseline_id is None:
                raise HTTPException(404, detail="执行记录不存在")
            execution = session.get(ExecutionRow, id)
            if execution.verdict is None or execution.corrected_verdict is not None:
                raise HTTPException(409, detail="执行记录尚无原结论或已更正")
            if data.verdict == execution.verdict:
                raise HTTPException(422, detail="更正结论不能与原结论相同")
            now = datetime.now(UTC).isoformat()
            execution.corrected_verdict = data.verdict
            execution.correction_reason = data.reason
            execution.corrected_by = data.corrected_by
            execution.corrected_at = now
            if execution.verdict == "FAIL":
                for defect in session.scalars(
                    select(DefectRow).where(
                        DefectRow.execution_id == id, DefectRow.status == "待确认"
                    )
                ):
                    defect.status = "已撤销"
                    defect.reason = data.reason
            elif data.verdict == "FAIL":
                _detect(session, execution, baseline_id, now)
            session.flush()
            case = session.get(TestCaseRow, execution.case_pk)
            defects = execution_defects(session, baseline_id, [id]).get(id, [])
            return execution_view(execution, case, defects)

    @app.get("/api/defects")
    def list_defects(baseline_id: str | None = None, status: DefectStatus | None = None):
        with Session(engine) as session:
            query = _defect_details()
            if baseline_id is not None:
                if session.get(BaselineRow, baseline_id) is None:
                    raise HTTPException(404, detail="基线不存在")
                query = query.where(TestRunRow.baseline_id == baseline_id)
            if status is not None:
                query = query.where(DefectRow.status == status)
            return [
                _defect_view(*row)
                for row in session.execute(
                    query.order_by(DefectRow.created_at.desc(), DefectRow.id)
                )
            ]

    @app.post("/api/defects/{id}/confirm")
    def confirm(id: str, data: ConfirmationInput):
        scope = (
            select(TestRunRow.baseline_id)
            .join(ExecutionRow)
            .join(DefectRow)
            .where(DefectRow.id == id)
        ).scalar_subquery()
        with Session(engine) as session, session.begin():
            if lock_baseline(session, scope) is None:
                raise HTTPException(404, detail="缺陷不存在")
            row = session.execute(_defect_details().where(DefectRow.id == id)).one()
            defect = row[0]
            if defect.status != "待确认":
                raise HTTPException(409, detail="缺陷不在待确认状态")
            defect.status = "已确认"
            defect.description = data.description
            defect.confirmed_at = datetime.now(UTC).isoformat()
            return _defect_view(*row)
