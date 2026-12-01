from copy import deepcopy
from pathlib import Path
from time import perf_counter

import pytest

from veriloop.design.derive import derive
from veriloop.model.codec import load_yaml
from veriloop.model.expression import ExpressionError, referenced_variables
from veriloop.model.schema import ConstraintModel
from veriloop.model.schema import TestCase as Case
from veriloop.model.trace import TraceEdge, TraceGraph, TraceNode
from veriloop.trace.impact import analyze_impact

REQ = "REQ-RFD-02"
DOMAIN = "dom.refund_lead"
FARE = "var.fare"


@pytest.fixture
def model():
    path = Path(__file__).parents[1] / "golden/trainlab/model.yaml"
    return load_yaml(path.read_text(encoding="utf-8"))


def case(identifier, key, baseline, expected="out.refund_rate10", constraint=DOMAIN):
    return Case(
        id=identifier,
        method="ECP",
        constraint=constraint,
        requirements=[REQ],
        derivation={},
        derivation_key=key,
        inputs={},
        preconditions=[],
        expected=expected,
        baseline=baseline,
    )


def graph(*, cases=("retained", "replaced", "order")):
    return TraceGraph.model_validate(
        {
            "baseline": "TL-B1",
            "nodes": [
                {"id": key, "kind": kind}
                for key, kind in (
                    (REQ, "requirement"),
                    (DOMAIN, "constraint"),
                    (FARE, "constraint"),
                    ("dom.passenger_count", "constraint"),
                    ("exec", "execution"),
                    ("defect", "defect"),
                    *((key, "test_case") for key in cases),
                )
            ],
            "edges": [
                {"kind": kind, "source": src, "target": dst}
                for kind, src, dst in (
                    ("refines", REQ, DOMAIN),
                    ("refines", REQ, FARE),
                    ("derives", DOMAIN, "retained"),
                    ("derives", DOMAIN, "replaced"),
                    ("derives", "dom.passenger_count", "order"),
                    ("verifies", "retained", "exec"),
                    ("detects", "exec", "defect"),
                )
            ],
        }
    )


def analyze(old, new, old_cases, new_cases, depth=None, trace=None):
    return analyze_impact(
        ConstraintModel.model_validate(old),
        ConstraintModel.model_validate(new),
        trace or graph(),
        old_cases,
        new_cases,
        depth,
    )


def test_requirement_change_does_not_follow_dependencies_from_unchanged_variable(model):
    new = deepcopy(model)
    next(req for req in new["requirements"] if req["id"] == REQ)["text"] = "补充退票费率"
    old_cases = [
        case("retained", "keep", "TL-B1"),
        case("replaced", "old", "TL-B1"),
        case("order", "unaffected", "TL-B1", "out.order_created", "dom.passenger_count"),
    ]
    new_cases = [
        case("replaced", "new", "TL-B2"),
        case("order", "unaffected", "TL-B2", "out.order_created", "dom.passenger_count"),
        case("renamed", "keep", "TL-B2"),
    ]
    result = analyze(model, new, old_cases, new_cases)
    assert [item.model_dump() for item in result.changes] == [
        {"id": REQ, "group": "requirement", "change": "modified"}
    ]
    assert result.constraints == [DOMAIN, FARE]
    assert [(row.id, row.status, row.path) for row in result.suspicious_cases] == [
        ("replaced", "obsolete", [REQ, DOMAIN, "replaced"]),
        ("retained", "affected", [REQ, DOMAIN, "retained"]),
    ]
    assert result.defects == ["defect"]
    assert result.regression_case_ids == ["replaced", "renamed"]
    assert not result.truncated and result == analyze(model, new, old_cases, new_cases)
    limited = analyze(model, new, old_cases, new_cases, 2)
    assert limited.suspicious_cases == result.suspicious_cases
    assert limited.truncated and limited.defects == []


@pytest.mark.parametrize(
    ("group", "identifier", "edit", "paths"),
    [
        (
            "variables",
            FARE,
            "modify",
            {
                "order": [FARE, "out.order_created", "order"],
                "replaced": [FARE, "out.refund_rate10", "replaced"],
                "retained": [FARE, "out.refund_rate10", "retained"],
            },
        ),
        (
            "observations",
            "order.amount",
            "remove",
            {"order": ["order.amount", "out.order_created", "order"]},
        ),
        (
            "outcomes",
            "out.refund_rate10",
            "modify",
            {
                "replaced": ["out.refund_rate10", "replaced"],
                "retained": ["out.refund_rate10", "retained"],
            },
        ),
    ],
)
def test_dependency_paths_and_change_categories(model, group, identifier, edit, paths):
    new = deepcopy(model)
    item = next(entry for entry in new[group] if entry["id"] == identifier)
    if edit == "remove":
        new[group].remove(item)
    elif group == "variables":
        item["definition"] += "修订"
        # Also give the fare variable a direct domain dependency.
        for version in (model, new):
            next(entry for entry in version["domains"] if entry["id"] == DOMAIN)["variable"] = FARE
        # Equal-depth paths from the variable prefer the lexicographically first neighbor.
        paths = {
            **paths,
            "replaced": [FARE, DOMAIN, "replaced"],
            "retained": [FARE, DOMAIN, "retained"],
        }
    else:
        item["assertions"][0]["expr"] = "7"
    new["requirements"].append({"id": "REQ-ORD-99", "text": "新增且旧图没有下游"})
    old_cases = [
        case("retained", "keep", "TL-B1"),
        case("replaced", "old", "TL-B1"),
        case("order", "order", "TL-B1", "out.order_created", "dom.passenger_count"),
    ]
    new_cases = [item.model_copy(update={"baseline": "TL-B2"}) for item in old_cases]
    result = analyze(model, new, old_cases, new_cases)
    assert [(row.id, row.change) for row in result.changes] == [
        ("REQ-ORD-99", "added"),
        (identifier, "removed" if edit == "remove" else "modified"),
    ]
    assert {row.id: row.path for row in result.suspicious_cases} == paths
    assert result.regression_case_ids == [item.id for item in new_cases if item.id in paths]


def test_empty_old_cases_and_review_only(model):
    changed = deepcopy(model)
    next(req for req in changed["requirements"] if req["id"] == REQ)["text"] += "修订"
    trace = TraceGraph.model_validate(
        {
            "baseline": "TL-B1",
            "nodes": [{"id": REQ, "kind": "requirement"}, {"id": DOMAIN, "kind": "constraint"}],
            "edges": [{"kind": "refines", "source": REQ, "target": DOMAIN}],
        }
    )
    next_cases = [case("fresh", "new", "TL-B2")]
    result = analyze(model, changed, [], next_cases, trace=trace)
    assert result.constraints == [DOMAIN]
    assert result.suspicious_cases == result.regression_case_ids == []
    review_only = deepcopy(model)
    item = review_only["variables"][0]
    item["review"]["status"] = "needs_change"
    same = analyze(model, review_only, [], next_cases, depth=0, trace=trace)
    assert same.identical and same.review_changed == [item["id"]]
    assert same.changes == same.regression_case_ids == [] and not same.truncated


def test_validates_graph_baseline_ids_and_depth(model):
    with pytest.raises(ValueError, match="负数"):
        analyze(model, model, [], [], -1)
    with pytest.raises(ValueError, match="旧用例"):
        analyze(model, model, [case("old", "k", "B0")], [])
    with pytest.raises(ValueError, match="新用例"):
        analyze(model, model, [], [case("a", "k", "B2"), case("b", "l", "B3")])
    invalid = graph()
    invalid.nodes.append(invalid.nodes[0])
    with pytest.raises(ValueError, match="重复"):
        analyze(model, model, [], [], trace=invalid)


def test_variable_references_are_parsed():
    assert referenced_variables("min(var.fare, round_to(var.total, 0.5, half_up))") == {
        "var.fare",
        "var.total",
    }
    assert referenced_variables("['var.ignored', var.real]") == {"var.real"}
    assert referenced_variables("'var.ignored'") == set()
    with pytest.raises(ExpressionError):
        referenced_variables("var.fare.value")


def test_impact_handles_5000_nodes_within_two_seconds(model):
    new = deepcopy(model)
    next(req for req in new["requirements"] if req["id"] == REQ)["text"] += "修订"
    constraints = [f"generated-{i:04}" for i in range(4999)]
    trace = TraceGraph.model_validate(
        {
            "baseline": "TL-B1",
            "nodes": [{"id": REQ, "kind": "requirement"}]
            + [{"id": key, "kind": "constraint"} for key in constraints],
            "edges": [{"kind": "refines", "source": REQ, "target": key} for key in constraints],
        }
    )
    start = perf_counter()
    result = analyze(model, new, [], [], trace=trace)
    elapsed = perf_counter() - start
    assert result.constraints == constraints
    assert elapsed < 2


@pytest.mark.parametrize("change", ["requirement_change", "outcome_change"])
def test_trainlab_impact_reference_examples(model, change):
    path = Path(__file__).parents[1] / "golden/trainlab/expected_impact.yaml"
    expected = load_yaml(path.read_text(encoding="utf-8"))[change]
    new = deepcopy(model)
    if change == "requirement_change":
        requirement = next(req for req in new["requirements"] if req["id"] == expected["id"])
        requirement["text"] += " 补充费率说明。"
    else:
        outcome = next(item for item in new["outcomes"] if item["id"] == expected["id"])
        outcome["assertions"][0]["expr"] = "12.50"
    old_model = ConstraintModel.model_validate(model)
    new_model = ConstraintModel.model_validate(new)
    # SPEC-007 §7 fixes these particular reference examples at the 118-case baseline.
    old_cases = [case for case in derive(old_model, "TL-B1") if case.method != "DT"]
    new_cases = [case for case in derive(new_model, "TL-B2") if case.method != "DT"]
    constraints = (
        model["variables"] + model["domains"] + model["decision_tables"] + model["state_machines"]
    )
    trace = TraceGraph(
        baseline="TL-B1",
        nodes=[
            *[TraceNode(id=req["id"], kind="requirement") for req in model["requirements"]],
            *[TraceNode(id=item["id"], kind="constraint") for item in constraints],
            *[TraceNode(id=item.id, kind="test_case") for item in old_cases],
        ],
        edges=[
            *[
                TraceEdge(kind="refines", source=req, target=item["id"])
                for item in constraints
                for req in item["refines"]
            ],
            *[
                TraceEdge(kind="derives", source=item.constraint, target=item.id)
                for item in old_cases
            ],
        ],
    )
    result = analyze_impact(old_model, new_model, trace, old_cases, new_cases)
    assert {item.id for item in result.suspicious_cases} == set(expected["affected"])
