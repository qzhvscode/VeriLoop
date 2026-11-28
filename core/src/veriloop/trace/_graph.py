"""Checks shared by trace queries and coverage analysis."""

from veriloop.model.trace import NodeKind, TraceGraph

EDGE_ENDPOINTS = {
    "refines": ("requirement", "constraint"),
    "derives": ("constraint", "test_case"),
    "verifies": ("test_case", "execution"),
    "detects": ("execution", "defect"),
}


def validated_nodes(graph: TraceGraph) -> dict[str, NodeKind]:
    nodes = {}
    for node in graph.nodes:
        if node.id in nodes:
            raise ValueError(f"追溯节点编号重复：{node.id}")
        nodes[node.id] = node.kind
    for edge in graph.edges:
        source = nodes.get(edge.source)
        target = nodes.get(edge.target)
        if source is None or target is None:
            raise ValueError(f"追溯边端点不存在：{edge.source} → {edge.target}")
        if (source, target) != EDGE_ENDPOINTS[edge.kind]:
            raise ValueError(f"追溯边种类不匹配：{edge.kind} {edge.source} → {edge.target}")
    return nodes
