"""Assemble the baseline-scoped input for the pure trace engine."""

import logging
from typing import cast

from sqlalchemy import select
from sqlalchemy.orm import Session

from veriloop.model.trace import EdgeKind, NodeKind, TraceEdge, TraceGraph, TraceNode
from veriloop_api.db.models import (
    BaselineRow,
    DefectRow,
    ExecutionRow,
    TestCaseRow,
    TestRunRow,
    TraceLinkRow,
)

logger = logging.getLogger(__name__)


def load_trace_graph(
    session: Session, baseline: BaselineRow
) -> tuple[TraceGraph, dict[str, str | None]]:
    """Load trace inputs and display labels, removing duplicate and dangling persisted edges."""
    nodes = []
    labels = {}
    edges = {}

    def node(kind: NodeKind, identifier: str, label: str | None) -> None:
        nodes.append(TraceNode(kind=kind, id=identifier))
        labels[identifier] = label

    def edge(kind: EdgeKind, source: str, target: str) -> None:
        key = kind, source, target
        if key not in edges:
            edges[key] = TraceEdge(kind=kind, source=source, target=target)

    for requirement in baseline.snapshot["requirements"]:
        node("requirement", requirement["id"], requirement["text"][:40])
    for group in ("variables", "domains", "decision_tables", "state_machines"):
        for item in baseline.snapshot[group]:
            node("constraint", item["id"], item["excerpt"][:40])
            for requirement in item["refines"]:
                edge("refines", requirement, item["id"])

    for case in session.scalars(select(TestCaseRow).where(TestCaseRow.baseline_id == baseline.id)):
        node("test_case", case.case_id, case.content["expected"])
    for execution in session.scalars(
        select(ExecutionRow).join(TestRunRow).where(TestRunRow.baseline_id == baseline.id)
    ):
        node("execution", execution.id, execution.corrected_verdict or execution.verdict)
    for defect in session.scalars(
        select(DefectRow)
        .join(ExecutionRow)
        .join(TestRunRow)
        .where(TestRunRow.baseline_id == baseline.id)
    ):
        node("defect", defect.id, defect.status)

    persisted = select(TraceLinkRow).where(
        TraceLinkRow.baseline_id == baseline.id,
        TraceLinkRow.kind.in_(("derives", "verifies", "detects")),
    )
    for link in session.scalars(persisted):
        if link.source not in labels or link.target not in labels:
            logger.warning(
                "基线 %s 跳过端点不存在的 %s 边：%s → %s",
                baseline.id,
                link.kind,
                link.source,
                link.target,
            )
            continue
        edge(cast(EdgeKind, link.kind), link.source, link.target)

    return TraceGraph(baseline=baseline.id, nodes=nodes, edges=list(edges.values())), labels
