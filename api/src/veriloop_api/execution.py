"""Coordinate TrainLab requests with durable, non-verdict execution records."""

import json
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from sqlalchemy import select, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from veriloop.adapters.trainlab import (
    AdapterError,
    PassengerFixture,
    RefundFixture,
    Transport,
    execute,
)
from veriloop.model.schema import TestCase
from veriloop_api.db.models import BaselineRow, ExecutionRecordRow, TestCaseRow


class ExecutionPersistenceError(RuntimeError):
    """An attempt exists, but its final evidence could not be saved."""

    def __init__(self, attempt_id: str):
        super().__init__(f"执行记录 {attempt_id} 未能完成保存；不要自动重试")
        self.attempt_id = attempt_id


class _Response:
    def __init__(self, status_code: int, body: Any, is_json: bool, text_body: str):
        self.status_code = status_code
        self.body = body
        self.is_json = is_json
        self.text = text_body

    def json(self) -> Any:
        if not self.is_json:
            raise ValueError("response is not JSON")
        return self.body


class _RecordingTransport:
    def __init__(self, transport: Transport):
        self.transport = transport
        self.evidence: list[dict] = []

    def post(self, url: str, *, json: dict[str, Any]) -> _Response:
        item = {"method": "POST", "path": url, "request": json}
        try:
            response = self.transport.post(url, json=json)
        except Exception:
            self.evidence.append({**item, "transport_error": True})
            raise
        try:
            body = response.json()
            is_json = True
        except ValueError:
            body = response.text
            is_json = False
        self.evidence.append({**item, "status_code": response.status_code, "response": body})
        return _Response(response.status_code, body, is_json, response.text)


def run_case(
    engine: Engine,
    baseline_id: str,
    case_id: str,
    fixture: PassengerFixture | RefundFixture,
    transport: Transport,
) -> str:
    """Reserve and execute one stored case, returning its execution record ID.

    LookupError means the baseline or case does not exist; ValueError indicates an
    invalid stored case. ExecutionPersistenceError contains the reserved ID when
    saving observations fails. A transport failure may have caused side effects.
    """
    attempt_id = str(uuid4())
    with Session(engine) as session, session.begin():
        if engine.dialect.name == "sqlite":
            session.execute(text("BEGIN IMMEDIATE"))
        baseline = session.scalar(
            select(BaselineRow).where(BaselineRow.id == baseline_id).with_for_update()
        )
        if baseline is None:
            raise LookupError("基线不存在")
        row = session.scalar(
            select(TestCaseRow).where(
                TestCaseRow.baseline_id == baseline_id, TestCaseRow.case_id == case_id
            )
        )
        if row is None:
            raise LookupError("基线下的用例不存在")
        case = TestCase.model_validate(row.content)
        if case.baseline != baseline_id or case.id != case_id:
            raise ValueError("用例与所属基线或 ID 不一致")
        if case.constraint not in {"dom.passenger_count", "dom.refund_lead"}:
            raise ValueError("暂不支持执行该约束")
        session.add(
            ExecutionRecordRow(
                id=attempt_id,
                case_pk=row.pk,
                recorded_at=datetime.now(UTC).isoformat(),
                evidence=[],
                state="running",
            )
        )

    recorder = _RecordingTransport(transport)
    state, error_kind = "observed", None
    try:
        execute(case, fixture, recorder)
    except AdapterError:
        state, error_kind = "error", "adapter_error"
    except Exception:
        state, error_kind = "error", "execution_error"
    try:
        evidence = json.loads(json.dumps(recorder.evidence, ensure_ascii=False, allow_nan=False))
        with Session(engine) as session, session.begin():
            record = session.get(ExecutionRecordRow, attempt_id)
            if record is None:
                raise LookupError("执行记录不存在")
            record.evidence = evidence
            record.state = state
            record.error_kind = error_kind
            record.completed_at = datetime.now(UTC).isoformat()
    except Exception as exc:
        raise ExecutionPersistenceError(attempt_id) from exc
    return attempt_id
