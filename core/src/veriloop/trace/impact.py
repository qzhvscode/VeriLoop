"""Owner implementation entry point for SPEC-007."""

from veriloop.model.schema import ConstraintModel, TestCase
from veriloop.model.trace import ImpactResult, TraceGraph


def analyze_impact(
    old: ConstraintModel,
    new: ConstraintModel,
    old_graph: TraceGraph,
    old_cases: list[TestCase],
    new_cases: list[TestCase],
    max_depth: int | None = None,
) -> ImpactResult:
    """Analyze baseline changes after the T15.1 engine is implemented."""
    raise NotImplementedError
