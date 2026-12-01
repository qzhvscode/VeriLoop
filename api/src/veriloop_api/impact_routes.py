"""Prepare baseline-scoped inputs for the injected impact analyzer."""

import logging
from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException
from sqlalchemy import Engine, select, text
from sqlalchemy.orm import Session

from veriloop.model.codec import baseline_diff
from veriloop.model.schema import ConstraintModel, TestCase
from veriloop.model.trace import ImpactResult, TraceGraph
from veriloop.trace.impact import analyze_impact
from veriloop_api.db.models import BaselineRow, DerivationRow, TestCaseRow
from veriloop_api.trace_graph import load_trace_graph

logger = logging.getLogger(__name__)
type Analyzer = Callable[
    [ConstraintModel, ConstraintModel, TraceGraph, list[TestCase], list[TestCase], int | None],
    ImpactResult,
]


def get_analyzer() -> Analyzer:
    """Supply the owner analyzer or its placeholder."""
    return analyze_impact


def _cases(session: Session, baseline_id: str) -> list[TestCase]:
    rows = session.scalars(
        select(TestCaseRow.content)
        .where(TestCaseRow.baseline_id == baseline_id)
        .order_by(TestCaseRow.position)
    )
    return [TestCase.model_validate(row) for row in rows]


def _depth(raw: str | None) -> int | None:
    if raw is None:
        return None
    try:
        depth = int(raw)
    except ValueError as exc:
        raise HTTPException(422, detail="max_depth 必须是非负整数") from exc
    if depth < 0:
        raise HTTPException(422, detail="max_depth 必须是非负整数")
    return depth


def install_impact_routes(app: FastAPI, engine: Engine | None) -> None:
    """Expose SPEC-007 comparison and regression selection."""

    @app.get("/api/baselines/{id}/impact")
    def impact_view(
        id: str,
        analyzer: Annotated[Analyzer, Depends(get_analyzer)],
        against: str | None = None,
        max_depth: str | None = None,
    ):
        try:
            with Session(engine) as session, session.begin():
                if engine.dialect.name == "sqlite":
                    session.execute(text("BEGIN"))
                new = session.get(BaselineRow, id)
                old = session.get(BaselineRow, against) if against else None
                if new is None or (against and old is None):
                    raise HTTPException(404, detail="旧基线或新基线不存在")
                if old is None or against == id or old.model_id != new.model_id:
                    raise HTTPException(422, detail="须指定当前模型内不同的旧基线")
                depth = _depth(max_depth)
                difference = baseline_diff(old.snapshot, new.snapshot)
                old_derived = (
                    session.scalar(
                        select(TestCaseRow.pk).where(TestCaseRow.baseline_id == old.id).limit(1)
                    )
                    is not None
                )
                if not any(difference[key] for key in ("added", "removed", "modified")):
                    result = ImpactResult(
                        from_baseline=old.id,
                        to_baseline=new.id,
                        identical=True,
                        changes=[],
                        review_changed=difference["review_changed"],
                        constraints=[],
                        suspicious_cases=[],
                        defects=[],
                        regression_case_ids=[],
                        truncated=False,
                    )
                    return {
                        **result.model_dump(mode="json"),
                        "old_baseline_derived": old_derived,
                        "defect_status": {},
                    }
                if session.get(DerivationRow, id) is None:
                    raise HTTPException(409, detail="新基线尚未推导用例")
                old_model = ConstraintModel.model_validate(old.snapshot)
                new_model = ConstraintModel.model_validate(new.snapshot)
                old_graph, labels = load_trace_graph(session, old)
                old_cases, new_cases = _cases(session, old.id), _cases(session, new.id)
            result = ImpactResult.model_validate(
                analyzer(old_model, new_model, old_graph, old_cases, new_cases, depth)
            )
            if not new_cases and not result.to_baseline:
                result = result.model_copy(update={"to_baseline": id})
            defect_ids = {node.id for node in old_graph.nodes if node.kind == "defect"}
            if not defect_ids.issuperset(result.defects):
                raise ValueError("影响分析返回了旧基线追溯图之外的缺陷")
            return {
                **result.model_dump(mode="json"),
                "old_baseline_derived": old_derived,
                "defect_status": {defect: labels[defect] for defect in result.defects},
            }
        except NotImplementedError as exc:
            raise HTTPException(501, detail="影响分析尚未实现") from exc
        except (ValueError, KeyError, TypeError) as exc:
            logger.exception("基线 %s → %s 的影响分析数据不一致", against, id)
            raise HTTPException(500, detail="影响分析数据不一致") from exc
