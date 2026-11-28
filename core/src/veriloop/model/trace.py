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
