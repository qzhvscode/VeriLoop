"""HTTP entry points for the injected trace engine."""

import logging
from collections.abc import Callable
from typing import Annotated, Literal

from fastapi import Depends, HTTPException, Query
from sqlalchemy.orm import Session

from veriloop.model.trace import CoverageGaps, TraceGraph, TraceResult
from veriloop.trace.coverage import coverage_gaps
from veriloop.trace.query import trace
from veriloop_api.db.models import BaselineRow
from veriloop_api.trace_graph import load_trace_graph

logger = logging.getLogger(__name__)
type Direction = Literal["forward", "backward"]
type TraceQuery = Callable[[TraceGraph, str, Direction, int | None], TraceResult]
type CoverageQuery = Callable[[TraceGraph], CoverageGaps]


def get_trace():
    return trace


def get_coverage_gaps():
    return coverage_gaps


def _baseline_graph(session: Session, identifier: str):
    baseline = session.get(BaselineRow, identifier)
    if baseline is None:
        raise HTTPException(404, detail="基线不存在")
    return load_trace_graph(session, baseline)


def install_trace_routes(app, engine) -> None:
    @app.get("/api/baselines/{id}/trace")
    def trace_view(
        id: str,
        node: str,
        direction: Direction,
        query: Annotated[TraceQuery, Depends(get_trace)],
        max_depth: Annotated[int | None, Query(ge=0)] = None,
    ):
        try:
            with Session(engine) as session:
                graph, labels = _baseline_graph(session, id)
            try:
                result = query(graph, node, direction, max_depth)
            except KeyError as exc:
                raise HTTPException(404, detail="追溯起点不存在") from exc
            payload = result.model_dump(mode="json")
            for reached in payload["nodes"]:
                reached["label"] = labels[reached["id"]]
            return payload
        except NotImplementedError as exc:
            raise HTTPException(501, detail="追溯查询尚未实现") from exc
        except (ValueError, KeyError, TypeError) as exc:
            logger.exception("基线 %s 追溯数据不一致", id)
            raise HTTPException(500, detail="追溯数据不一致") from exc

    @app.get("/api/baselines/{id}/coverage-gaps")
    def gaps_view(id: str, query: Annotated[CoverageQuery, Depends(get_coverage_gaps)]):
        try:
            with Session(engine) as session:
                graph, _ = _baseline_graph(session, id)
            return query(graph)
        except NotImplementedError as exc:
            raise HTTPException(501, detail="覆盖缺口查询尚未实现") from exc
        except (ValueError, KeyError, TypeError) as exc:
            logger.exception("基线 %s 追溯数据不一致", id)
            raise HTTPException(500, detail="追溯数据不一致") from exc
