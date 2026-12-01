"""Shared trace graph and query results (SPEC-004)."""

from typing import Literal

from veriloop.model.schema import StrictModel

NodeKind = Literal["requirement", "constraint", "test_case", "execution", "defect"]
EdgeKind = Literal["refines", "derives", "verifies", "detects"]


class TraceNode(StrictModel):
    kind: NodeKind
    id: str


class TraceEdge(StrictModel):
    kind: EdgeKind
    source: str
    target: str


class TraceGraph(StrictModel):
    baseline: str
    nodes: list[TraceNode]
    edges: list[TraceEdge]


class ReachedNode(StrictModel):
    kind: NodeKind
    id: str
    depth: int


class TraceResult(StrictModel):
    start: str
    direction: Literal["forward", "backward"]
    nodes: list[ReachedNode]
    edges: list[TraceEdge]


class CoverageGaps(StrictModel):
    requirements_without_constraints: list[str]
    constraints_without_cases: list[str]
    cases_without_executions: list[str]


ChangeGroup = Literal[
    "requirement",
    "variable",
    "domain",
    "decision_table",
    "state_machine",
    "outcome",
    "observation",
]


class ChangedItem(StrictModel):
    id: str
    group: ChangeGroup
    change: Literal["added", "removed", "modified"]


class SuspiciousCase(StrictModel):
    id: str
    status: Literal["affected", "obsolete"]
    path: list[str]


class ImpactResult(StrictModel):
    from_baseline: str
    to_baseline: str
    identical: bool
    changes: list[ChangedItem]
    review_changed: list[str]
    constraints: list[str]
    suspicious_cases: list[SuspiciousCase]
    defects: list[str]
    regression_case_ids: list[str]
    truncated: bool
