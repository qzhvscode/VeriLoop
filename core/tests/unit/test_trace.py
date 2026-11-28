import pytest

from veriloop.model.trace import TraceEdge, TraceGraph, TraceNode
from veriloop.trace.coverage import coverage_gaps
from veriloop.trace.query import trace


@pytest.fixture
def graph():
    return TraceGraph(
        baseline="B1",
        nodes=[
            TraceNode(kind=kind, id=node)
            for kind, node in (
                ("defect", "D"),
                ("execution", "E"),
                ("test_case", "T2"),
                ("constraint", "dom.b"),
                ("requirement", "R"),
                ("constraint", "dom.a"),
                ("test_case", "T1"),
                ("constraint", "var.a"),
                ("constraint", "sm.empty"),
                ("requirement", "R2"),
            )
        ],
        edges=[
            TraceEdge(kind=kind, source=source, target=target)
            for kind, source, target in (
                ("detects", "E", "D"),
                ("refines", "R", "dom.b"),
                ("derives", "dom.b", "T1"),
                ("verifies", "T1", "E"),
                ("derives", "dom.a", "T2"),
                ("derives", "dom.a", "T1"),
                ("refines", "R", "dom.a"),
            )
        ],
    )


def test_forward_result_keeps_edges_to_already_visited_nodes(graph):
    result = trace(graph, "R", "forward")
    assert [(n.id, n.depth) for n in result.nodes] == [
        ("R", 0),
        ("dom.a", 1),
        ("dom.b", 1),
        ("T1", 2),
        ("T2", 2),
        ("E", 3),
        ("D", 4),
    ]
    assert [(e.source, e.target) for e in result.edges] == [
        ("R", "dom.a"),
        ("R", "dom.b"),
        ("dom.a", "T1"),
        ("dom.a", "T2"),
        ("dom.b", "T1"),
        ("T1", "E"),
        ("E", "D"),
    ]
    reordered = graph.model_copy(update={"nodes": graph.nodes[::-1], "edges": graph.edges[::-1]})
    assert trace(reordered, "R", "forward") == result


def test_backward_keeps_edge_orientation_and_obeys_depth_limit(graph):
    result = trace(graph, "D", "backward", 2)
    assert [(n.id, n.depth) for n in result.nodes] == [("D", 0), ("E", 1), ("T1", 2)]
    assert [(e.source, e.target) for e in result.edges] == [("T1", "E"), ("E", "D")]
    assert [n.id for n in trace(graph, "D", "backward").nodes] == [
        "D",
        "E",
        "T1",
        "dom.a",
        "dom.b",
        "R",
    ]
    assert [n.id for n in trace(graph, "D", "backward", 0).nodes] == ["D"]


def test_trace_reports_bad_query_parameters(graph):
    with pytest.raises(KeyError, match="absent"):
        trace(graph, "absent", "forward")
    with pytest.raises(ValueError, match="max_depth"):
        trace(graph, "R", "forward", -1)


def test_coverage_reports_three_gaps_and_excludes_variables(graph):
    assert coverage_gaps(graph).model_dump() == {
        "requirements_without_constraints": ["R2"],
        "constraints_without_cases": ["sm.empty"],
        "cases_without_executions": ["T2"],
    }


@pytest.mark.parametrize(
    ("nodes", "edges", "message"),
    [
        ([("defect", "R")], [], "编号重复"),
        ([], [("verifies", "T2", "absent")], "端点不存在"),
        ([], [("derives", "R", "T2")], "种类不匹配"),
    ],
)
def test_both_entry_points_reject_malformed_graph(graph, nodes, edges, message):
    graph.nodes.extend(TraceNode(kind=kind, id=node) for kind, node in nodes)
    graph.edges.extend(TraceEdge(kind=kind, source=a, target=b) for kind, a, b in edges)
    with pytest.raises(ValueError, match=message):
        trace(graph, "R", "forward")
    with pytest.raises(ValueError, match=message):
        coverage_gaps(graph)
