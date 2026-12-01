from pathlib import Path

import pytest

from veriloop.design.decision_table import derive_decision_tables
from veriloop.design.derive import derive
from veriloop.model.codec import load_yaml
from veriloop.model.schema import Condition, ConstraintModel, Rule

ROOT = Path(__file__).parent / "trainlab"


@pytest.fixture
def model():
    return ConstraintModel.model_validate(
        load_yaml((ROOT / "model.yaml").read_text(encoding="utf-8"))
    )


def test_trainlab_decision_table_golden(model):
    reference = load_yaml((ROOT / "expected_dt.yaml").read_text(encoding="utf-8"))
    table = next(item for item in model.decision_tables if item.id == reference["table"])
    cases = derive_decision_tables(model, "TL-B1")
    assert len(cases) == 8
    for position, (case, expected) in enumerate(zip(cases, reference["cases"], strict=True), 1):
        assert case.id == f"TC-{table.id}-DT-{position:02d}"
        assert case.derivation == {"rule": expected["rule"], "conditions": expected["conditions"]}
        assert case.expected == expected["expected"]
        assert case.method == "DT" and case.constraint == table.id and case.baseline == "TL-B1"
        assert case.requirements == table.refines and case.inputs == {} and case.preconditions == []
    assert cases[3].derivation_key == "aaf50a1be909"
    assert cases == derive_decision_tables(model, "TL-B1") == derive(model, "TL-B1")[118:]


@pytest.fixture
def two_conditions(model):
    model.decision_tables[0].conditions = [
        Condition(id="C1", text="C1", values=["b", "a"]),
        Condition(id="C2", text="C2", values=["x", "y"]),
    ]
    model.decision_tables[0].infeasible = []
    return model, model.decision_tables[0]


def rule(id, when, *then):
    return Rule(id=id, when=when, then=list(then) or ["A1"])


def test_condition_and_value_order_with_infeasible_points(two_conditions):
    model, table = two_conditions
    table.rules = [rule("R1", {"C2": ["y", "x"], "C1": ["a", "b"]})]
    table.infeasible = [{"C1": "b", "C2": "x"}]
    case = derive_decision_tables(model, "TL-B1")[0]
    assert list(case.derivation["conditions"].items()) == [("C1", "b"), ("C2", "y")]


def test_empty_intersection_region_is_not_overlap(two_conditions):
    model, table = two_conditions
    table.rules = [
        rule("R1", {"C1": "b"}),
        rule("R2", {"C2": "x"}),
        rule("R3", {"C1": "a", "C2": "y"}),
    ]
    table.infeasible = [{"C1": "b", "C2": "x"}]
    cases = derive_decision_tables(model, "TL-B1")
    assert cases[0].derivation["conditions"] == {"C1": "b"}
    assert cases[1].derivation["conditions"] == {"C2": "x"}


@pytest.mark.parametrize(
    ("error", "rules", "impossible"),
    [
        ("R1 无可行取值", [rule("R1", {"C1": "b"})], [{"C1": "b"}]),
        (
            "重叠：R1/R2, R1/R3, R2/R3",
            [rule("R1", {}), rule("R2", {"C1": "b"}), rule("R3", {"C2": "x"})],
            [],
        ),
        ("3 个完整组合未被覆盖", [rule("R1", {"C1": "b", "C2": "x"})], []),
        ("R1 必须对应唯一预期结果", [rule("R1", {}, "A1", "A2")], []),
    ],
)
def test_rejects_invalid_tables_in_spec_order(two_conditions, error, rules, impossible):
    model, table = two_conditions
    table.rules = rules
    table.infeasible = impossible
    with pytest.raises(ValueError, match=f"{table.id}.*{error}"):
        derive_decision_tables(model, "TL-B1")


def test_complete_combination_limit(two_conditions):
    model, table = two_conditions
    table.conditions = [
        Condition(id=f"C{index}", text="condition", values=["0", "1"]) for index in range(13)
    ]
    table.rules = [rule("R1", {})]
    with pytest.raises(ValueError, match="完整组合超过 4096"):
        derive_decision_tables(model, "TL-B1")
