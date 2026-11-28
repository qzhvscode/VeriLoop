"""Identify missing trace coverage (SPEC-004)."""

from collections import defaultdict

from veriloop.model.trace import CoverageGaps, EdgeKind, TraceGraph
from veriloop.trace._graph import validated_nodes


def coverage_gaps(graph: TraceGraph) -> CoverageGaps:
    """Return sorted uncovered IDs. Raise ValueError for invalid graphs."""
    nodes = validated_nodes(graph)
    linked: dict[EdgeKind, set[str]] = defaultdict(set)
    for edge in graph.edges:
        linked[edge.kind].add(edge.source)
    return CoverageGaps(
        requirements_without_constraints=sorted(
            node
            for node, kind in nodes.items()
            if kind == "requirement" and node not in linked["refines"]
        ),
        constraints_without_cases=sorted(
            node
            for node, kind in nodes.items()
            if kind == "constraint"
            and node.startswith(("dom.", "dt.", "sm."))
            and node not in linked["derives"]
        ),
        cases_without_executions=sorted(
            node
            for node, kind in nodes.items()
            if kind == "test_case" and node not in linked["verifies"]
        ),
    )
