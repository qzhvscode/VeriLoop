"""Deterministic breadth-first trace queries (SPEC-004)."""

from collections import defaultdict, deque
from typing import Literal

from veriloop.model.trace import ReachedNode, TraceGraph, TraceResult
from veriloop.trace._graph import EDGE_ENDPOINTS, validated_nodes

NODE_ORDER = {
    kind: position
    for position, kind in enumerate(
        ("requirement", "constraint", "test_case", "execution", "defect")
    )
}
EDGE_ORDER = {kind: position for position, kind in enumerate(EDGE_ENDPOINTS)}


def trace(
    graph: TraceGraph,
    start: str,
    direction: Literal["forward", "backward"],
    max_depth: int | None = None,
) -> TraceResult:
    """Trace from a node up to max_depth. Reject invalid graphs and unknown starts."""
    if max_depth is not None and max_depth < 0:
        raise ValueError("max_depth 不能为负数")
    if direction not in {"forward", "backward"}:
        raise ValueError("追溯方向必须为 forward 或 backward")
    kinds = validated_nodes(graph)
    if start not in kinds:
        raise KeyError(start)

    adjacent: dict[str, list[str]] = defaultdict(list)
    for edge in graph.edges:
        if direction == "forward":
            adjacent[edge.source].append(edge.target)
        else:
            adjacent[edge.target].append(edge.source)
    depths = {start: 0}
    queue = deque([start])
    while queue:
        node = queue.popleft()
        if max_depth is not None and depths[node] == max_depth:
            continue
        for neighbor in adjacent[node]:
            if neighbor not in depths:
                depths[neighbor] = depths[node] + 1
                queue.append(neighbor)

    identifiers = sorted(depths, key=lambda node: (depths[node], NODE_ORDER[kinds[node]], node))
    edges = sorted(
        (edge for edge in graph.edges if edge.source in depths and edge.target in depths),
        key=lambda edge: (EDGE_ORDER[edge.kind], edge.source, edge.target),
    )
    return TraceResult(
        start=start,
        direction=direction,
        nodes=[ReachedNode(kind=kinds[node], id=node, depth=depths[node]) for node in identifiers],
        edges=edges,
    )
