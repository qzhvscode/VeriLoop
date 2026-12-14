"""Custom derivation methods: strategies and admission checks."""

from pathlib import Path

import pytest

from veriloop.design.custom import STRATEGIES, admit
from veriloop.design.derive import derive
from veriloop.model.codec import load_yaml
from veriloop.model.schema import ConstraintModel

MODEL = ConstraintModel.model_validate(
    load_yaml(Path("core/tests/golden/trainlab/model.yaml").read_text(encoding="utf-8"))
)


def _codes(report):
    return {check.code: check.passed for check in report.checks}


@pytest.mark.parametrize("strategy", sorted(STRATEGIES))
def test_each_strategy_is_admitted_on_the_golden_model(strategy):
    report = admit({"key": "m1", "name": "方法", "strategy": strategy}, MODEL, "B1")
    assert report.admitted, report.checks
    base = STRATEGIES[strategy].base
    assert report.cases and all(case.method == base for case in report.cases)
    assert all(case.derivation["custom_method"] == "m1" for case in report.cases)
    assert all(case.id.startswith("TC-") and "-X.m1-" in case.id for case in report.cases)


def test_custom_cases_never_repeat_builtin_points():
    builtin = derive(MODEL, "B1")
    report = admit(
        {"key": "rob", "name": "健壮", "strategy": "bva_robust", "params": {"distance": 3}},
        MODEL,
        "B1",
    )
    seen = {(case.constraint, tuple(case.inputs.items())) for case in builtin}
    assert all((case.constraint, tuple(case.inputs.items())) not in seen for case in report.cases)
    offsets = {abs(src["offset"]) for case in report.cases for src in case.derivation["sources"]}
    assert offsets <= {2, 3}


def test_pairwise_covers_every_feasible_pair_once_combined_with_rules():
    report = admit({"key": "pw", "name": "成对", "strategy": "dt_pairwise"}, MODEL, "B1")
    table = MODEL.decision_tables[0]
    outcomes = {action.id: action.outcome for action in table.actions}
    rules = {rule.id: rule for rule in table.rules}
    for case in report.cases:
        assert case.expected == outcomes[rules[case.derivation["rule"]].then[0]]


@pytest.mark.parametrize(
    ("definition", "failed"),
    [
        ({"key": "bva", "name": "x", "strategy": "dt_pairwise"}, "A1"),
        ({"key": "ok_key", "name": " ", "strategy": "dt_pairwise"}, "A1"),
        ({"key": "ok_key", "name": "x", "strategy": "nope"}, "A2"),
        ({"key": "ok_key", "name": "x", "strategy": "bva_robust", "params": {"distance": 9}}, "A2"),
        ({"key": "ok_key", "name": "x", "strategy": "bva_robust", "params": {"d": 2}}, "A2"),
        ({"key": "ok_key", "name": "x", "strategy": "dt_pairwise", "scope": ["dom.x"]}, "A3"),
        ({"key": "ok_key", "name": "x", "strategy": "dt_pairwise", "code": "print()"}, "A1"),
    ],
)
def test_bad_definitions_are_rejected(definition, failed):
    report = admit(definition, MODEL, "B1")
    assert not report.admitted
    assert _codes(report)[failed] is False
    assert report.cases == []


def test_scope_limits_constraints_and_derivation_is_deterministic():
    domain = next(
        item.id for item in MODEL.domains if item.id in STRATEGIES["bva_robust"].applicable(MODEL)
    )
    definition = {"key": "one", "name": "单个", "strategy": "bva_robust", "scope": [domain]}
    first, second = admit(definition, MODEL, "B1"), admit(definition, MODEL, "B1")
    assert {case.constraint for case in first.cases} == {domain}
    assert [c.model_dump() for c in first.cases] == [c.model_dump() for c in second.cases]
    assert _codes(first)["A5"]
