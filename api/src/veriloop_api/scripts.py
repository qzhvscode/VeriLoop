"""SPEC-009 第 5、6、8、9 节：编译、版本查询、编译记录和人工审查接口。"""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from uuid import uuid4

from fastapi import Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from veriloop.adapters.script_compiler import LLMPort, compile_case
from veriloop.adapters.trainlab_script import FIXTURES, INTERFACE_BRIEF, ROUTES
from veriloop.execution.script import check_script
from veriloop.model.schema import ConstraintModel, TestCase
from veriloop_api.db.models import (
    BaselineRow,
    ScriptCompilationRow,
    ScriptRow,
    TestCaseRow,
)
from veriloop_api.llm import OpenAICompatibleLLM, load_llm_settings

logger = logging.getLogger(__name__)


def get_llm() -> LLMPort | None:
    """按 `VL_LLM_*` 构造适配器；未配置密钥时返回 None（离线模式）。测试中可替换。"""
    settings = load_llm_settings()
    return OpenAICompatibleLLM(settings) if settings else None


LLM_DEPENDENCY = Depends(get_llm)


class ReviewInput(BaseModel):
    reviewer: str = Field(min_length=1, pattern=r"\S")
    comment: str = ""


def compilation_view(row: ScriptCompilationRow) -> dict:
    return {
        "id": row.id,
        "script_id": row.script_id,
        "provider": row.provider,
        "model": row.model,
        "prompt_version": row.prompt_version,
        "temperature": float(row.temperature),
        "input_tokens": row.input_tokens,
        "output_tokens": row.output_tokens,
        "started_at": row.started_at,
        "duration_ms": row.duration_ms,
        "result": row.result,
    }


def script_view(row: ScriptRow, compilation: ScriptCompilationRow) -> dict:
    review = None
    if row.reviewed_at is not None:
        review = {
            "reviewer": row.reviewer,
            "comment": row.review_comment or "",
            "reviewed_at": row.reviewed_at,
        }
    return {
        "id": row.id,
        "baseline_id": row.baseline_id,
        "case_id": row.case_id,
        "version": row.version,
        "status": row.status,
        "script": row.content,
        "check_issues": row.check_issues,
        "compilation": compilation_view(compilation),
        "review": review,
    }


def latest_approved(session: Session, baseline_id: str) -> dict[str, ScriptRow]:
    """每条用例版本号最大的已批准脚本（SPEC-009 第 5 节）。"""
    result: dict[str, ScriptRow] = {}
    for row in session.scalars(
        select(ScriptRow)
        .where(ScriptRow.baseline_id == baseline_id, ScriptRow.status == "approved")
        .order_by(ScriptRow.case_id, ScriptRow.version)
    ):
        result[row.case_id] = row
    return result


def install_script_routes(app, engine):
    def case_row(
        session: Session, baseline_id: str, case_id: str
    ) -> tuple[BaselineRow, TestCaseRow]:
        baseline = session.get(BaselineRow, baseline_id)
        if baseline is None:
            raise HTTPException(404, detail="基线不存在")
        row = session.scalar(
            select(TestCaseRow).where(
                TestCaseRow.baseline_id == baseline_id, TestCaseRow.case_id == case_id
            )
        )
        if row is None:
            raise HTTPException(404, detail="用例不属于此基线")
        return baseline, row

    @app.post("/api/baselines/{id}/test-cases/{case_id}/scripts", status_code=201)
    def compile_script(id: str, case_id: str, llm=LLM_DEPENDENCY):
        with Session(engine) as session:
            baseline, row = case_row(session, id, case_id)
            model = ConstraintModel.model_validate(baseline.snapshot)
            case = TestCase.model_validate(row.content)
        outcome = compile_case(case, model, llm, interface=INTERFACE_BRIEF, fixtures=FIXTURES)
        compilation = ScriptCompilationRow(
            id=str(uuid4()),
            baseline_id=id,
            case_id=case_id,
            script_id=None,
            provider=outcome.provider,
            model=outcome.model,
            prompt_version=outcome.prompt_version,
            temperature=str(outcome.temperature),
            input_tokens=outcome.input_tokens,
            output_tokens=outcome.output_tokens,
            started_at=outcome.started_at,
            duration_ms=outcome.duration_ms,
            result=outcome.result,
            detail=outcome.detail,
        )
        with Session(engine) as session, session.begin():
            session.add(compilation)
            if outcome.script is None:
                session.flush()
                status = 503 if outcome.result == "service_error" else 422
                logger.info("用例 %s 编译失败：%s", case_id, outcome.result)
                return JSONResponse(
                    status_code=status,
                    content={
                        "detail": outcome.detail,
                        "compilation": compilation_view(compilation),
                    },
                )
            issues = check_script(
                outcome.script,
                case,
                {o.id for o in model.observations},
                routes=ROUTES,
                fixtures=FIXTURES.keys(),
            )
            version = (
                session.scalar(
                    select(func.max(ScriptRow.version)).where(
                        ScriptRow.baseline_id == id, ScriptRow.case_id == case_id
                    )
                )
                or 0
            ) + 1
            script = ScriptRow(
                id=str(uuid4()),
                baseline_id=id,
                case_id=case_id,
                version=version,
                status="rejected" if issues else "draft",
                content=outcome.script.dump(),
                check_issues=[issue.model_dump() for issue in issues],
                compilation_id=compilation.id,
            )
            compilation.script_id = script.id
            session.flush()
            session.add(script)
            session.flush()
            return script_view(script, compilation)

    @app.get("/api/baselines/{id}/test-cases/{case_id}/scripts")
    def list_scripts(id: str, case_id: str):
        with Session(engine) as session:
            case_row(session, id, case_id)
            rows = session.execute(
                select(ScriptRow, ScriptCompilationRow)
                .join(ScriptCompilationRow, ScriptRow.compilation_id == ScriptCompilationRow.id)
                .where(ScriptRow.baseline_id == id, ScriptRow.case_id == case_id)
                .order_by(ScriptRow.version.desc())
            ).all()
            return [script_view(script, compilation) for script, compilation in rows]

    @app.get("/api/baselines/{id}/test-cases/{case_id}/compilations")
    def list_compilations(id: str, case_id: str):
        with Session(engine) as session:
            case_row(session, id, case_id)
            rows = session.scalars(
                select(ScriptCompilationRow)
                .where(
                    ScriptCompilationRow.baseline_id == id,
                    ScriptCompilationRow.case_id == case_id,
                )
                .order_by(ScriptCompilationRow.started_at.desc(), ScriptCompilationRow.id.desc())
            ).all()
            return [compilation_view(row) for row in rows]

    def load(session: Session, script_id: str, *, lock: bool = False):
        query = select(ScriptRow).where(ScriptRow.id == script_id)
        row = session.scalar(query.with_for_update() if lock else query)
        if row is None:
            raise HTTPException(404, detail="脚本不存在")
        return row, session.get(ScriptCompilationRow, row.compilation_id)

    @app.get("/api/scripts/{script_id}")
    def get_script(script_id: str):
        with Session(engine) as session:
            return script_view(*load(session, script_id))

    def review(script_id: str, data: ReviewInput, status: str):
        if status == "rejected" and not data.comment.strip():
            raise HTTPException(422, detail="驳回必须填写意见")
        with Session(engine) as session, session.begin():
            row, compilation = load(session, script_id, lock=True)
            if row.status != "draft":
                raise HTTPException(409, detail="脚本不是 draft 状态")
            row.status = status
            row.reviewer = data.reviewer.strip()
            row.review_comment = data.comment
            row.reviewed_at = datetime.now(UTC).isoformat()
            session.flush()
            return script_view(row, compilation)

    @app.post("/api/scripts/{script_id}/approve")
    def approve_script(script_id: str, data: ReviewInput):
        return review(script_id, data, "approved")

    @app.post("/api/scripts/{script_id}/reject")
    def reject_script(script_id: str, data: ReviewInput):
        return review(script_id, data, "rejected")
