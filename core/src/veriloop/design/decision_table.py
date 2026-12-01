"""Derive one test case per feasible decision-table rule (SPEC-006)."""

import hashlib
import json
from itertools import combinations, product
from math import prod

from veriloop.model.schema import ConstraintModel, DecisionTable, TestCase

type Point = dict[str, str]
type Region = dict[str, frozenset[str]]


def _region(raw: dict[str, str | list[str]]) -> Region:
    return {
        key: frozenset([value] if isinstance(value, str) else value) for key, value in raw.items()
    }


def _matches(point: Point, region: Region) -> bool:
    return all(point.get(key) in values for key, values in region.items())


def _first_point(
    values: dict[str, list[str]], region: Region, impossible: list[Region]
) -> Point | None:
    if not region.keys() <= values.keys():
        return None
    dimensions = [
        (key, [value for value in choices if value in region[key]])
        for key, choices in values.items()
        if key in region
    ]
    if any(not choices for _, choices in dimensions):
        return None
    applicable = [blocked for blocked in impossible if blocked.keys() <= region.keys()]
    if not applicable:
        return {key: choices[0] for key, choices in dimensions}

    point: Point = {}

    def find(index: int) -> Point | None:
        # A partial assignment can be discarded once an infeasible region already matches.
        if any(_matches(point, blocked) for blocked in applicable):
            return None
        if index == len(dimensions):
            return dict(point)
        key, choices = dimensions[index]
        for value in choices:
            point[key] = value
            selected = find(index + 1)
            if selected is not None:
                return selected
        point.pop(key, None)
        return None

    return find(0)


def _rule_points(
    table: DecisionTable,
    values: dict[str, list[str]],
    impossible: list[Region],
    rules: list[Region],
) -> list[Point]:
    points = []
    for rule, region in zip(table.rules, rules, strict=True):
        point = _first_point(values, region, impossible)
        if point is None:
            raise ValueError(f"{table.id} 的规则 {rule.id} 无可行取值")
        points.append(point)
    return points


def _check_overlap(
    table: DecisionTable,
    values: dict[str, list[str]],
    impossible: list[Region],
    rules: list[Region],
) -> None:
    overlapping = []
    for first, second in combinations(range(len(rules)), 2):
        left, right = rules[first], rules[second]
        intersection = {**left, **right}
        for common in left.keys() & right.keys():
            intersection[common] = left[common] & right[common]
        if (
            all(intersection.values())
            and _first_point(values, intersection, impossible) is not None
        ):
            overlapping.append(f"{table.rules[first].id}/{table.rules[second].id}")
    if overlapping:
        raise ValueError(f"{table.id} 的规则重叠：{', '.join(overlapping)}")


def _check_coverage(
    table: DecisionTable,
    values: dict[str, list[str]],
    impossible: list[Region],
    rules: list[Region],
) -> None:
    if prod(len(choices) for choices in values.values()) > 4096:
        raise ValueError(f"{table.id} 的完整组合超过 4096，请拆分判定表")
    examples = []
    missing = 0
    for combination in product(*values.values()):
        point = dict(zip(values, combination, strict=True))
        if any(_matches(point, blocked) for blocked in impossible):
            continue
        if not any(_matches(point, rule) for rule in rules):
            missing += 1
            if len(examples) < 10:
                examples.append(point)
    if missing:
        raise ValueError(f"{table.id} 有 {missing} 个完整组合未被覆盖：{examples}")


def derive_decision_tables(model: ConstraintModel, baseline_id: str) -> list[TestCase]:
    """Return ordered rule cases, or raise ValueError when a table fails SPEC-006 checks."""
    cases = []
    for table in sorted(model.decision_tables, key=lambda item: item.id):
        values = {condition.id: condition.values for condition in table.conditions}
        impossible = [_region(item) for item in table.infeasible]
        rules = [_region(rule.when) for rule in table.rules]
        points = _rule_points(table, values, impossible, rules)
        _check_overlap(table, values, impossible, rules)
        _check_coverage(table, values, impossible, rules)
        actions = {action.id: action.outcome for action in table.actions}
        for index, (rule, point) in enumerate(zip(table.rules, points, strict=True), 1):
            outcomes = {actions[action_id] for action_id in rule.then}
            if len(outcomes) != 1:
                raise ValueError(f"{table.id} 的规则 {rule.id} 必须对应唯一预期结果")
            derivation = {"rule": rule.id, "conditions": point}
            canonical = json.dumps(
                {"constraint": table.id, "method": "DT", "derivation": derivation},
                ensure_ascii=False,
                sort_keys=True,
                separators=(",", ":"),
            )
            cases.append(
                TestCase(
                    id=f"TC-{table.id}-DT-{index:02d}",
                    method="DT",
                    constraint=table.id,
                    requirements=list(table.refines),
                    derivation=derivation,
                    derivation_key=hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:12],
                    inputs={},
                    preconditions=[],
                    expected=outcomes.pop(),
                    baseline=baseline_id,
                )
            )
    return cases
