"""User-defined derivation methods: declarative strategies admitted before use.

A custom method never runs user code. It picks one of the parameterised strategies
below and names which constraints it applies to. Cases it derives keep one of the
four base method labels (``BVA``/``DT``/``ECP``), so execution, judging, tracing and
script compilation treat them exactly like built-in cases; the derivation records
``custom_method`` so they stay distinguishable. Expected results still come only from
the constraint model.

Before a method can be stored or applied it passes :func:`admit`, a fixed list of
checks over the model it will run on (format, applicability, determinism, expected
results, no clash with built-in cases, bounded size).
"""

from __future__ import annotations

import hashlib
import json
import re
from collections.abc import Callable
from dataclasses import dataclass, field
from itertools import combinations, product
from math import ceil, floor
from typing import Any, Literal

from pydantic import Field, ValidationError

from veriloop.design.decision_table import _matches, _region
from veriloop.design.derive import derive as derive_builtin
from veriloop.design.ecp_bva import NUMERIC, _number, numeric_layout
from veriloop.model.schema import ConstraintModel, StrictModel, TestCase

KEY_PATTERN = re.compile(r"^[a-z][a-z0-9_]{1,23}$")
RESERVED = {"ecp", "bva", "dt", "st"}
MAX_CASES = 500

type Category = Literal["domains", "decision_tables"]


class CustomMethod(StrictModel):
    """What a user writes to define a method."""

    key: str
    name: str
    description: str = ""
    strategy: str
    params: dict[str, Any] = Field(default_factory=dict)
    scope: list[str] = Field(default_factory=list)
    """Constraint ids to apply to; empty means every applicable constraint."""


@dataclass(frozen=True)
class Param:
    key: str
    label: str
    minimum: int
    maximum: int
    default: int


@dataclass(frozen=True)
class Strategy:
    key: str
    name: str
    base: Literal["ECP", "BVA", "DT"]
    category: Category
    summary: str
    principle: str
    params: tuple[Param, ...] = ()
    derive: Callable[
        [ConstraintModel, list[str], dict[str, int], CustomMethod, str], list[TestCase]
    ] = field(repr=False, default=lambda *_: [])

    def applicable(self, model: ConstraintModel) -> list[str]:
        if self.category == "decision_tables":
            return sorted(table.id for table in model.decision_tables)
        variables = {item.id: item for item in model.variables}
        numeric = self.key == "bva_robust"
        return sorted(
            domain.id
            for domain in model.domains
            if (variables[domain.variable].type in NUMERIC) == numeric
        )


def _key(constraint: str, method: CustomMethod, base: str, derivation: dict) -> str:
    canonical = json.dumps(
        {"constraint": constraint, "method": base, "derivation": derivation},
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:12]


def _case(method: CustomMethod, base: str, constraint: str, index: int, **fields) -> TestCase:
    derivation = {**fields.pop("derivation"), "custom_method": method.key}
    return TestCase(
        id=f"TC-{constraint}-X.{method.key}-{index:02d}",
        method=base,
        constraint=constraint,
        derivation=derivation,
        derivation_key=_key(constraint, method, base, derivation),
        **fields,
    )


def _bva_robust(model, targets, params, method, baseline_id):
    """Points 2..d grid steps outside each valid-partition boundary (robust BVA)."""
    distance = params["distance"]
    variables = {item.id: item for item in model.variables}
    cases = []
    for domain in sorted(model.domains, key=lambda item: item.id):
        if domain.id not in targets:
            continue
        variable = variables[domain.variable]
        layout = numeric_layout(domain, variable)
        # 已被内置 ECP 代表值占用的点也跳过，自定义方法只补充新的输入
        standard = {item.span.representative() for item in layout.classes}
        sources: dict[int, list[dict]] = {}
        for boundary in layout.boundaries:
            index = layout.grid.index(boundary)
            low, high = ceil(index), floor(index)
            # 内置 BVA 已取的点：边界内外各一步，边界恰在网格上时再加边界本身
            standard.update(
                {low - 1, high + 1} | ({int(index)} if index.denominator == 1 else set())
            )
            for offset in range(2, distance + 1):
                for signed, point in ((-offset, low - offset), (offset, high + offset)):
                    if layout.bounds.includes(point):
                        sources.setdefault(point, []).append(
                            {"boundary": _number(boundary), "offset": signed}
                        )
        index = 0
        for point, origins in sorted(sources.items()):
            if point in standard:
                continue
            outcome = layout.outcome_at(point)
            if outcome is None:
                continue
            index += 1
            value = layout.grid.value(point)
            cases.append(
                _case(
                    method,
                    "BVA",
                    domain.id,
                    index,
                    requirements=list(domain.refines),
                    derivation={"value": value, "sources": origins},
                    inputs={variable.id: value},
                    preconditions=[],
                    expected=outcome,
                    baseline=baseline_id,
                )
            )
    return cases


def _pairwise(values: dict[str, list[str]], blocked) -> tuple[list[dict[str, str]], int]:
    """Greedy all-pairs covering set over feasible full combinations, in a fixed order."""
    keys = list(values)
    feasible = [
        dict(zip(keys, combo, strict=True))
        for combo in product(*values.values())
        if not any(_matches(dict(zip(keys, combo, strict=True)), region) for region in blocked)
    ]
    wanted = {
        ((a, va), (b, vb)) for a, b in combinations(keys, 2) for va in values[a] for vb in values[b]
    }
    coverable = {
        ((a, point[a]), (b, point[b])) for point in feasible for a, b in combinations(keys, 2)
    }
    remaining = set(coverable)
    chosen = []
    while remaining:
        best = max(
            feasible,
            key=lambda point: sum(
                ((a, point[a]), (b, point[b])) in remaining for a, b in combinations(keys, 2)
            ),
        )
        chosen.append(best)
        remaining -= {((a, best[a]), (b, best[b])) for a, b in combinations(keys, 2)}
    return chosen, len(wanted - coverable)


def _dt_pairwise(model, targets, params, method, baseline_id):
    """Every feasible pair of condition values appears in at least one case."""
    builtin = {
        (case.constraint, json.dumps(case.derivation["conditions"], sort_keys=True))
        for case in derive_builtin(model, baseline_id)
        if case.method == "DT"
    }
    cases = []
    for table in sorted(model.decision_tables, key=lambda item: item.id):
        if table.id not in targets:
            continue
        values = {condition.id: condition.values for condition in table.conditions}
        blocked = [_region(item) for item in table.infeasible]
        rules = [(rule, _region(rule.when)) for rule in table.rules]
        actions = {action.id: action.outcome for action in table.actions}
        points, _ = _pairwise(values, blocked)
        index = 0
        for point in points:
            if (table.id, json.dumps(point, sort_keys=True)) in builtin:
                continue
            rule = next((rule for rule, region in rules if _matches(point, region)), None)
            if rule is None:
                continue
            index += 1
            cases.append(
                _case(
                    method,
                    "DT",
                    table.id,
                    index,
                    requirements=list(table.refines),
                    derivation={"rule": rule.id, "conditions": point},
                    inputs={},
                    preconditions=[],
                    expected=actions[rule.then[0]],
                    baseline=baseline_id,
                )
            )
    return cases


def _ecp_members(model, targets, params, method, baseline_id):
    """Every member of every enumerated partition, not only its first representative."""
    variables = {item.id: item for item in model.variables}
    cases = []
    for domain in sorted(model.domains, key=lambda item: item.id):
        if domain.id not in targets:
            continue
        variable = variables[domain.variable]
        index = 0
        for part in domain.partitions:
            expected = part.outcome or (domain.on_valid if part.valid else domain.on_invalid)
            if expected is None:
                raise ValueError(f"{domain.id} 缺少有效划分的预期结果")
            for member in part.members[1:]:
                index += 1
                cases.append(
                    _case(
                        method,
                        "ECP",
                        domain.id,
                        index,
                        requirements=list(domain.refines),
                        derivation={"class": part.name, "valid": part.valid, "member": member},
                        inputs={variable.id: member},
                        preconditions=[],
                        expected=expected,
                        baseline=baseline_id,
                    )
                )
    return cases


STRATEGIES: dict[str, Strategy] = {
    item.key: item
    for item in (
        Strategy(
            "bva_robust",
            "健壮边界值",
            "BVA",
            "domains",
            "在每个有效划分边界外侧再取 2 到 d 个步长的点，补充内置 BVA 只取 ±1 步的不足。",
            "缺陷常聚集在边界附近；健壮性测试把探测范围从紧邻边界扩展到边界外若干步，"
            "检查系统对稍远的越界值是否同样拒绝。",
            (Param("distance", "最远步长 d", 2, 5, 2),),
            _bva_robust,
        ),
        Strategy(
            "dt_pairwise",
            "判定表成对组合",
            "DT",
            "decision_tables",
            "按成对组合覆盖生成条件取值，任意两个条件的每对可行取值至少出现一次；"
            "内置 DT 每条规则只取一个点。",
            "多数交互缺陷由两个因素共同触发；成对覆盖用远少于全组合的用例检查所有两两交互。",
            (),
            _dt_pairwise,
        ),
        Strategy(
            "ecp_members",
            "等价类全成员",
            "ECP",
            "domains",
            "枚举型划分中的每个成员各取一条用例；内置 ECP 每个划分只取第一个成员。",
            "等价类假设同类成员行为一致；逐个成员验证可以发现划分写错或实现漏判某个取值。",
            (),
            _ecp_members,
        ),
    )
}


# ---------------------------------------------------------------- admission


@dataclass(frozen=True)
class Check:
    code: str
    title: str
    passed: bool
    detail: str


@dataclass
class Admission:
    checks: list[Check]
    cases: list[TestCase]
    coverage: dict[str, int]

    @property
    def admitted(self) -> bool:
        return all(check.passed for check in self.checks)

    def to_dict(self, preview: int = 20) -> dict:
        return {
            "admitted": self.admitted,
            "checks": [check.__dict__ for check in self.checks],
            "case_count": len(self.cases),
            "coverage": self.coverage,
            "preview": [case.model_dump(mode="json") for case in self.cases[:preview]],
        }


def _canonical(cases: list[TestCase]) -> str:
    return json.dumps([case.model_dump(mode="json") for case in cases], sort_keys=True)


def admit(raw: dict, model: ConstraintModel, baseline_id: str) -> Admission:
    """Run the admission checks; derivation happens only if earlier checks pass."""
    checks: list[Check] = []

    def add(code, title, passed, detail):
        checks.append(Check(code, title, bool(passed), detail))
        return passed

    try:
        method = CustomMethod.model_validate(raw)
    except ValidationError as exc:
        add("A1", "定义格式", False, "; ".join(err["msg"] for err in exc.errors()))
        return Admission(checks, [], {})
    ok = add(
        "A1",
        "标识与名称",
        valid := bool(
            KEY_PATTERN.match(method.key) and method.key not in RESERVED and method.name.strip()
        ),
        f"标识 {method.key}，名称 {method.name}"
        if valid
        else "标识须为 2 到 24 位小写字母、数字或下划线并以字母开头，"
        "不能是 ecp/bva/dt/st；名称不能为空",
    )
    strategy = STRATEGIES.get(method.strategy)
    params: dict[str, int] = {}
    problems = []
    if strategy is None:
        problems.append(f"未知策略 {method.strategy}")
    else:
        known = {param.key for param in strategy.params}
        problems += [f"未知参数 {key}" for key in method.params if key not in known]
        for param in strategy.params:
            value = method.params.get(param.key, param.default)
            if (
                not isinstance(value, int)
                or isinstance(value, bool)
                or not param.minimum <= value <= param.maximum
            ):
                problems.append(f"{param.label} 须为 {param.minimum} 到 {param.maximum} 的整数")
            params[param.key] = value
    ok = (
        add(
            "A2",
            "策略与参数",
            not problems,
            "；".join(problems) or f"策略 {strategy.name}，参数 {params or '无'}",
        )
        and ok
    )
    if not ok:
        return Admission(checks, [], {})

    applicable = strategy.applicable(model)
    wrong = [item for item in method.scope if item not in applicable]
    targets = method.scope or applicable
    if not add(
        "A3",
        "适用对象",
        targets and not wrong,
        f"不适用或不存在：{', '.join(wrong)}"
        if wrong
        else f"作用于 {len(targets)} 个约束：{', '.join(targets[:8])}"
        + (" 等" if len(targets) > 8 else "")
        if targets
        else "模型中没有可用的约束",
    ):
        return Admission(checks, [], {})

    try:
        cases = strategy.derive(model, targets, params, method, baseline_id)
        builtin = derive_builtin(model, baseline_id)
    except ValueError as exc:
        add("A4", "可推导", False, str(exc))
        return Admission(checks, [], {})
    add("A4", "可推导", True, f"推导出 {len(cases)} 条用例")
    again = strategy.derive(model, targets, params, method, baseline_id)
    add("A5", "确定性", _canonical(cases) == _canonical(again), "同一模型推导两次，结果逐字节一致")
    outcomes = {item.id for item in model.outcomes}
    bad = sorted({case.expected for case in cases if case.expected not in outcomes})
    add(
        "A6",
        "预期来自约束",
        not bad,
        f"不存在的预期结果：{', '.join(bad)}" if bad else "每条用例的预期结果都取自模型的预期结果",
    )
    ids = {case.id for case in builtin}
    keys = {case.derivation_key for case in builtin}
    clash = [case.id for case in cases if case.id in ids or case.derivation_key in keys]
    dup = len(cases) - len({case.id for case in cases})
    add(
        "A7",
        "不与内置用例重复",
        not clash and not dup,
        f"冲突：{', '.join(clash[:5])}" if clash else "用例编号与推导键均与内置用例不同",
    )
    add("A8", "规模", 1 <= len(cases) <= MAX_CASES, f"{len(cases)} 条，须在 1 到 {MAX_CASES} 之间")
    per = {}
    for case in cases:
        per[case.constraint] = per.get(case.constraint, 0) + 1
    return Admission(checks, cases, per)


def strategies_view() -> list[dict]:
    return [
        {
            "key": item.key,
            "name": item.name,
            "base": item.base,
            "category": item.category,
            "summary": item.summary,
            "principle": item.principle,
            "params": [param.__dict__ for param in item.params],
        }
        for item in STRATEGIES.values()
    ]
