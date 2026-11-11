"""持久化由调用方提供的原始执行证据，不计算或修改测试判定。"""

import json
from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import select, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from veriloop_api.db.models import BaselineRow, ExecutionRecordRow, TestCaseRow


def record_execution(engine: Engine, baseline_id: str, case_id: str, evidence: list[dict]) -> str:
    """追加证据并返回记录 ID；无基线或用例时抛出 LookupError。"""
    if (
        not evidence
        or not isinstance(evidence, list)
        or not all(isinstance(x, dict) for x in evidence)
    ):
        raise ValueError("执行证据必须是非空映射列表")
    frozen = json.loads(json.dumps(evidence, allow_nan=False, ensure_ascii=False))
    with Session(engine) as session, session.begin():
        if engine.dialect.name == "sqlite":
            session.execute(text("BEGIN IMMEDIATE"))
        baseline = session.scalar(
            select(BaselineRow).where(BaselineRow.id == baseline_id).with_for_update()
        )
        if baseline is None:
            raise LookupError("基线不存在")
        case = session.scalar(
            select(TestCaseRow).where(
                TestCaseRow.baseline_id == baseline_id, TestCaseRow.case_id == case_id
            )
        )
        if case is None:
            raise LookupError("基线下的用例不存在")
        record_id = str(uuid4())
        session.add(
            ExecutionRecordRow(
                id=record_id,
                case_pk=case.pk,
                recorded_at=datetime.now(UTC).isoformat(),
                evidence=frozen,
            )
        )
    return record_id


def list_executions(engine: Engine, baseline_id: str, case_id: str) -> list[dict]:
    """按记录时间查询指定基线下用例的原始证据；不存在时抛出 LookupError。"""
    with Session(engine) as session:
        case = session.scalar(
            select(TestCaseRow).where(
                TestCaseRow.baseline_id == baseline_id, TestCaseRow.case_id == case_id
            )
        )
        if case is None:
            raise LookupError("基线下的用例不存在")
        records = session.scalars(
            select(ExecutionRecordRow)
            .where(ExecutionRecordRow.case_pk == case.pk)
            .order_by(ExecutionRecordRow.recorded_at, ExecutionRecordRow.id)
        )
        return [
            {
                "id": row.id,
                "recorded_at": row.recorded_at,
                "evidence": row.evidence,
                "state": row.state,
                "completed_at": row.completed_at,
                "error_kind": row.error_kind,
            }
            for row in records
        ]
