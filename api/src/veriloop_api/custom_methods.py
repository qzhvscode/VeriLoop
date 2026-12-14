"""User-defined derivation methods (custom strategies with admission) and LLM report summaries.

Custom methods are declarative: a user picks a built-in strategy and its parameters,
the definition passes :func:`veriloop.design.custom.admit` against the model, and only
then can it be applied to a derived baseline. Applying appends cases; it never replaces
or edits existing cases, executions or scripts.
"""

from __future__ import annotations

import json
from datetime import UTC, datetime

from fastapi import HTTPException
from fastapi.responses import JSONResponse
from pydantic import Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from veriloop.adapters.script_compiler import LLMUnavailable
from veriloop.design.custom import admit, strategies_view
from veriloop.model.schema import ConstraintModel, StrictModel
from veriloop_api.db.models import (
    BaselineRow,
    CustomMethodRow,
    DerivationRow,
    TestCaseRow,
    TestRunRow,
    TraceLinkRow,
)
from veriloop_api.model_changes import NonBlank, _begin_write
from veriloop_api.scripts import LLM_DEPENDENCY

SUMMARY_PROMPT = """你是软件测试报告的审阅助手。用户会给出一份测试报告中已经算好的事实（JSON），
包括度量数字和规则化解读。请用中文写一段 150 到 300 字的综述，供项目负责人阅读：
先说总体结论，再指出最值得关注的两三个问题，最后给出下一步建议。
要求：只能使用给出的事实和数字，不得编造新的数字、用例编号或缺陷；不确定的地方直接说明证据不足。
输出 JSON：{"summary": "..."}。"""


class MethodInput(StrictModel):
    created_by: NonBlank
    definition: dict


class SummaryInput(StrictModel):
    baseline_id: NonBlank
    run_id: str | None = None
    facts: dict = Field(default_factory=dict)


def _view(row: CustomMethodRow, applied: dict[str, int] | None = None) -> dict:
    return {
        "key": row.key,
        "definition": row.definition,
        "admission": row.admission,
        "created_by": row.created_by,
        "created_at": row.created_at,
        "applied": applied or {},
    }


def _applied(session: Session, model_id: str) -> dict[str, dict[str, int]]:
    """Per method key, how many cases it contributed to each baseline of the model."""
    result: dict[str, dict[str, int]] = {}
    rows = session.execute(
        select(TestCaseRow.baseline_id, TestCaseRow.content)
        .join(BaselineRow, BaselineRow.id == TestCaseRow.baseline_id)
        .where(BaselineRow.model_id == model_id)
    )
    for baseline_id, content in rows:
        key = content.get("derivation", {}).get("custom_method")
        if key:
            per = result.setdefault(key, {})
            per[baseline_id] = per.get(baseline_id, 0) + 1
    return result


def install_custom_method_routes(app, engine, get_model, get_baseline):
    @app.get("/api/custom-methods/strategies")
    def strategies():
        return strategies_view()

    @app.post("/api/models/{id}/custom-methods/check")
    def check(id: str, definition: dict):
        """Dry run on the working model: admission report plus a preview of the cases."""
        with Session(engine) as session:
            row = get_model(session, id)
            model = ConstraintModel.model_validate(row.document)
            return admit(definition, model, "PREVIEW").to_dict()

    @app.get("/api/models/{id}/custom-methods")
    def list_methods(id: str):
        with Session(engine) as session:
            get_model(session, id)
            applied = _applied(session, id)
            rows = session.scalars(
                select(CustomMethodRow)
                .where(CustomMethodRow.model_id == id)
                .order_by(CustomMethodRow.pk)
            )
            return [_view(row, applied.get(row.key)) for row in rows]

    @app.post("/api/models/{id}/custom-methods", status_code=201)
    def create_method(id: str, data: MethodInput):
        with Session(engine) as session, session.begin():
            _begin_write(session)
            row = get_model(session, id, lock=True)
            report = admit(data.definition, ConstraintModel.model_validate(row.document), "PREVIEW")
            if not report.admitted:
                return JSONResponse(status_code=422, content=report.to_dict())
            key = data.definition["key"]
            exists = session.scalar(
                select(CustomMethodRow.pk).where(
                    CustomMethodRow.model_id == id, CustomMethodRow.key == key
                )
            )
            if exists:
                raise HTTPException(409, detail=f"方法 {key} 已存在")
            stored = CustomMethodRow(
                model_id=id,
                key=key,
                definition=data.definition,
                admission=report.to_dict(preview=0),
                created_by=data.created_by,
                created_at=datetime.now(UTC).isoformat(),
            )
            session.add(stored)
            session.flush()
            return _view(stored)

    @app.post("/api/baselines/{id}/custom-methods/{key}/derivations", status_code=201)
    def apply_method(id: str, key: str):
        """Re-admit against the frozen snapshot, then append the method's cases."""
        with Session(engine) as session, session.begin():
            _begin_write(session)
            baseline = session.scalar(
                select(BaselineRow).where(BaselineRow.id == id).with_for_update()
            )
            if baseline is None:
                raise HTTPException(404, detail="基线不存在")
            if session.get(DerivationRow, id) is None:
                raise HTTPException(409, detail="请先完成内置推导，再追加自定义方法的用例")
            method = session.scalar(
                select(CustomMethodRow).where(
                    CustomMethodRow.model_id == baseline.model_id, CustomMethodRow.key == key
                )
            )
            if method is None:
                raise HTTPException(404, detail="方法不存在")
            if session.scalar(
                select(TestRunRow.id)
                .where(TestRunRow.baseline_id == id, TestRunRow.status == "running")
                .limit(1)
            ):
                raise HTTPException(409, detail="基线正在运行，稍后再追加")
            for content in session.scalars(
                select(TestCaseRow.content).where(TestCaseRow.baseline_id == id)
            ):
                if content.get("derivation", {}).get("custom_method") == key:
                    raise HTTPException(409, detail=f"方法 {key} 已应用于基线 {id}")
            report = admit(method.definition, ConstraintModel.model_validate(baseline.snapshot), id)
            if not report.admitted:
                return JSONResponse(status_code=422, content=report.to_dict())
            position = (
                session.scalar(
                    select(func.max(TestCaseRow.position)).where(TestCaseRow.baseline_id == id)
                )
                or 0
            )
            for offset, case in enumerate(report.cases, 1):
                session.add(
                    TestCaseRow(
                        baseline_id=id,
                        case_id=case.id,
                        position=position + offset,
                        content=case.model_dump(mode="json"),
                    )
                )
                session.add(
                    TraceLinkRow(
                        baseline_id=id, source=case.constraint, target=case.id, kind="derives"
                    )
                )
            session.flush()
            return {
                "baseline_id": id,
                "key": key,
                "added": len(report.cases),
                "admission": report.to_dict(preview=0),
            }

    @app.post("/api/report-summaries")
    def summarize(data: SummaryInput, llm=LLM_DEPENDENCY):
        """LLM-written overview of a report. Facts come from the caller's computed report;
        the reply is advisory text, never stored and never used for judging."""
        with Session(engine) as session:
            get_baseline(session, data.baseline_id)
        if llm is None:
            raise HTTPException(503, detail="未配置大模型（VL_LLM_*），无法生成综述")
        facts = json.dumps(data.facts, ensure_ascii=False)[:12000]
        try:
            reply = llm.complete(SUMMARY_PROMPT, facts, temperature=0.2)
        except LLMUnavailable as exc:
            raise HTTPException(503, detail=str(exc)) from None
        try:
            summary = json.loads(reply.text)["summary"]
            if not isinstance(summary, str) or not summary.strip():
                raise ValueError
        except (ValueError, KeyError, TypeError):
            raise HTTPException(502, detail="大模型输出格式无法识别") from None
        return {
            "summary": summary.strip(),
            "provider": getattr(llm, "provider", None),
            "model": getattr(llm, "model", None),
            "input_tokens": reply.input_tokens,
            "output_tokens": reply.output_tokens,
            "generated_at": datetime.now(UTC).isoformat(),
        }
