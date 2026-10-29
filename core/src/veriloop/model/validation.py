from __future__ import annotations

import re
from decimal import ROUND_CEILING, ROUND_FLOOR, Decimal

from pydantic import ValidationError

from veriloop.model.expression import ExpressionError, validate_assertion_type, validate_expression
from veriloop.model.schema import (
    ConstraintModel,
    DecisionTable,
    FieldDomain,
    Interval,
    Observation,
    Outcome,
    Requirement,
    StateMachine,
    Variable,
)


def _valid_submodels(data: dict) -> tuple[dict, set[str]]:
    """保留结构正确的条目，使其他条目损坏时仍可检查独立语义错误。"""
    classes = {
        "requirements": Requirement,
        "variables": Variable,
        "domains": FieldDomain,
        "decision_tables": DecisionTable,
        "state_machines": StateMachine,
        "outcomes": Outcome,
        "observations": Observation,
    }
    partial = {group: [] for group in classes}
    raw_variable_ids: set[str] = set()
    if not isinstance(data, dict):
        return partial, raw_variable_ids
    for group, cls in classes.items():
        entries = data.get(group, [])
        if not isinstance(entries, list):
            continue
        for entry in entries:
            if not isinstance(entry, dict):
                continue
            identifier = entry.get("id")
            if group == "variables" and isinstance(identifier, str):
                raw_variable_ids.add(identifier)
            try:
                partial[group].append(cls.model_validate(entry).model_dump(mode="python"))
            except ValidationError:
                # Retain declared IDs for reference checks; do not accept malformed items.
                if isinstance(identifier, str) and group == "requirements":
                    partial[group].append({"id": identifier, "text": ""})
                elif isinstance(identifier, str) and group == "outcomes":
                    partial[group].append({"id": identifier, "kind": "accept"})
    return partial, raw_variable_ids


def _raw_independent_errors(data: dict, for_baseline: bool) -> list[dict[str, str]]:
    """检查受结构错误影响的条目中仍可独立判断的规则。"""
    if not isinstance(data, dict):
        return []
    errors = []

    def add(rule, path, message):
        errors.append({"rule": rule, "path": path, "message": message})

    def entries(group):
        value = data.get(group, [])
        return [x for x in value if isinstance(x, dict)] if isinstance(value, list) else []

    requirements = {x.get("id") for x in entries("requirements") if isinstance(x.get("id"), str)}
    variables = {x.get("id") for x in entries("variables") if isinstance(x.get("id"), str)}
    outcomes = {x.get("id") for x in entries("outcomes") if isinstance(x.get("id"), str)}
    patterns = {
        "requirements": r"REQ-[A-Z]+-\d+",
        "variables": r"var\.[a-z][a-z0-9_]*",
        "domains": r"dom\.[a-z][a-z0-9_]*",
        "decision_tables": r"dt\.[a-z][a-z0-9_]*",
        "state_machines": r"sm\.[a-z][a-z0-9_]*",
        "outcomes": r"out\.[a-z][a-z0-9_]*",
    }
    seen = set()
    for group, pattern in patterns.items():
        for item in entries(group):
            item_id = item.get("id")
            if not isinstance(item_id, str):
                continue
            path = f"{group}.{item_id}"
            if item_id in seen or not re.fullmatch(pattern, item_id):
                add("V1", path + ".id", "标识符重复或格式错误")
            seen.add(item_id)
            if group not in ("requirements", "outcomes"):
                refs = item.get("refines")
                if isinstance(refs, list) and (
                    not refs or any(ref not in requirements for ref in refs if isinstance(ref, str))
                ):
                    add("V2", path + ".refines", "需求引用为空或不存在")
                review = item.get("review")
                if (
                    for_baseline
                    and isinstance(review, dict)
                    and review.get("status") in ("draft", "rejected", "needs_change")
                ):
                    add("V10", path + ".review.status", "建立基线前须批准")
                if (
                    for_baseline
                    and isinstance(review, dict)
                    and review.get("status") == "approved"
                    and not (review.get("reviewer") and review.get("at"))
                ):
                    add("V10", path + ".review", "批准记录须包含评审人和时间")
            if group == "variables":
                kind, step = item.get("type"), item.get("step")
                if kind in ("int", "decimal", "date", "duration"):
                    try:
                        number = Decimal(str(step))
                        if not number.is_finite() or number <= 0:
                            raise ValueError
                        if kind in ("int", "date", "duration") and number != 1:
                            add("V5", path + ".step", "整数、日期和时长的步长须为 1")
                    except (ValueError, ArithmeticError):
                        add("V5", path + ".step", "数值类型须有正步长")
                if kind in ("enum", "string", "bool") and step is not None:
                    add("V5", path + ".step", "非数值类型不填写步长")
                if kind == "enum" and not item.get("values"):
                    add("V5", path + ".values", "枚举须声明取值")
    for outcome in entries("outcomes"):
        oid = outcome.get("id")
        if not isinstance(oid, str):
            continue
        if outcome.get("kind") == "reject" and (
            not outcome.get("error_code") or outcome.get("http_status") is None
        ):
            add("V8", "outcomes." + oid, "拒绝结果缺少错误码或状态码")
        assertions = outcome.get("assertions", [])
        for index, assertion in enumerate(assertions if isinstance(assertions, list) else []):
            if isinstance(assertion, dict) and isinstance(assertion.get("expr"), str):
                try:
                    validate_expression(assertion["expr"], variables)
                except ExpressionError as exc:
                    add("V9", f"outcomes.{oid}.assertions.{index}.expr", str(exc))
    for table in entries("decision_tables"):
        table_id = table.get("id")
        if not isinstance(table_id, str):
            continue
        conditions = (
            {
                x.get("id"): x
                for x in table.get("conditions", [])
                if isinstance(x, dict) and isinstance(x.get("id"), str)
            }
            if isinstance(table.get("conditions", []), list)
            else {}
        )
        actions = (
            {
                x.get("id")
                for x in table.get("actions", [])
                if isinstance(x, dict) and isinstance(x.get("id"), str)
            }
            if isinstance(table.get("actions", []), list)
            else set()
        )
        for action in (
            table.get("actions", []) if isinstance(table.get("actions", []), list) else []
        ):
            if (
                isinstance(action, dict)
                and isinstance(action.get("id"), str)
                and isinstance(action.get("outcome"), str)
                and action["outcome"] not in outcomes
            ):
                add(
                    "V8",
                    f"decision_tables.{table_id}.actions.{action['id']}.outcome",
                    "预期结果不存在",
                )
        for rule in table.get("rules", []) if isinstance(table.get("rules", []), list) else []:
            if not isinstance(rule, dict) or not isinstance(rule.get("id"), str):
                continue
            path = f"decision_tables.{table_id}/{rule['id']}"
            when = rule.get("when")
            if isinstance(when, dict):
                for key, value in when.items():
                    if key not in conditions:
                        add("V6", path + ".when." + str(key), "条件未声明")
                    elif isinstance(conditions[key].get("values"), list):
                        vals = value if isinstance(value, list) else [value]
                        if any(v not in conditions[key]["values"] for v in vals):
                            add("V6", path + ".when." + str(key), "条件取值未声明")
            if isinstance(rule.get("then"), list) and any(
                a not in actions for a in rule["then"] if isinstance(a, str)
            ):
                add("V6", path + ".then", "动作未声明")
    for machine in entries("state_machines"):
        mid = machine.get("id")
        states = machine.get("states")
        if (
            isinstance(mid, str)
            and isinstance(states, list)
            and all(
                isinstance(x, dict) and isinstance(x.get("initial", False), bool) for x in states
            )
            and sum(bool(x.get("initial", False)) for x in states) != 1
        ):
            add("V7", f"state_machines.{mid}.states", "必须恰有一个初始状态")
    return errors


def validate_model(data: dict, *, for_baseline: bool = False) -> list[dict[str, str]]:
    """执行 V1–V10，错误包含规格编号、数据路径和说明。"""
    errors: list[dict[str, str]] = []

    def add(rule, path, message):
        errors.append({"rule": rule, "path": path, "message": message})

    try:
        model = ConstraintModel.model_validate(data)
    except ValidationError as exc:
        for error in exc.errors(include_url=False):
            rule = "V3" if error["loc"][-1] in ("lower_closed", "upper_closed") else "schema"
            add(rule, ".".join(map(str, error["loc"])), error["msg"])
        partial, raw_variable_ids = _valid_submodels(data)
        domain_variables = (
            {
                item.get("id"): item.get("variable")
                for item in data.get("domains", [])
                if isinstance(item, dict)
            }
            if isinstance(data, dict) and isinstance(data.get("domains", []), list)
            else {}
        )
        candidates = validate_model(partial, for_baseline=for_baseline)
        candidates.extend(_raw_independent_errors(data, for_baseline))
        seen = {(error["rule"], error["path"]) for error in errors}
        for error in candidates:
            if error["rule"] == "schema" and error["path"].endswith(".variable"):
                domain_id = error["path"].removeprefix("domains.").removesuffix(".variable")
                if domain_variables.get(domain_id) in raw_variable_ids:
                    continue
            if (
                error["rule"] == "V9"
                and error["message"].startswith("未知变量 ")
                and error["message"].removeprefix("未知变量 ") in raw_variable_ids
            ):
                continue
            key = (error["rule"], error["path"])
            if key not in seen:
                errors.append(error)
                seen.add(key)
        return errors
    requirements = {x.id for x in model.requirements}
    variables = {x.id: x for x in model.variables}
    outcomes = {x.id for x in model.outcomes}
    observations = {x.id: x for x in model.observations}
    seen = set()
    groups = [
        ("requirements", model.requirements, r"REQ-[A-Z]+-\d+"),
        ("variables", model.variables, r"var\.[a-z][a-z0-9_]*"),
        ("domains", model.domains, r"dom\.[a-z][a-z0-9_]*"),
        ("decision_tables", model.decision_tables, r"dt\.[a-z][a-z0-9_]*"),
        ("state_machines", model.state_machines, r"sm\.[a-z][a-z0-9_]*"),
        ("outcomes", model.outcomes, r"out\.[a-z][a-z0-9_]*"),
        ("observations", model.observations, r"[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*"),
    ]
    for group, items, pattern in groups:
        for item in items:
            path = f"{group}.{item.id}"
            if item.id in seen or not re.fullmatch(pattern, item.id):
                add("V1", path + ".id", "标识符重复或格式错误")
            seen.add(item.id)
            if group not in ("requirements", "outcomes", "observations"):
                if not item.refines or any(ref not in requirements for ref in item.refines):
                    add("V2", path + ".refines", "需求引用为空或不存在")
                if for_baseline and item.review.status != "approved":
                    add("V10", path + ".review.status", "建立基线前须批准")
                if (
                    for_baseline
                    and item.review.status == "approved"
                    and not (item.review.reviewer and item.review.at)
                ):
                    add("V10", path + ".review", "批准记录须包含评审人和时间")
                if item.origin.kind == "llm" and not (
                    item.origin.model and item.origin.prompt_version and item.origin.generated_at
                ):
                    add("schema", path + ".origin", "LLM 来源元数据不完整")

    def check_interval(i: Interval, path: str, bounds: Interval | None = None):
        if (
            i.lower is not None
            and i.upper is not None
            and (
                i.lower > i.upper
                or (i.lower == i.upper and not (i.lower_closed and i.upper_closed))
            )
        ):
            add("V3", path, "区间为空或下界大于上界")
        if bounds:
            if bounds.lower is not None and (
                i.lower is None
                or i.lower < bounds.lower
                or (i.lower == bounds.lower and i.lower_closed and not bounds.lower_closed)
            ):
                add("V3", path + ".lower", "低于变量范围")
            if bounds.upper is not None and (
                i.upper is None
                or i.upper > bounds.upper
                or (i.upper == bounds.upper and i.upper_closed and not bounds.upper_closed)
            ):
                add("V3", path + ".upper", "高于变量范围")

    for var in model.variables:
        path = f"variables.{var.id}"
        if var.type in ("int", "decimal", "date", "duration") and (
            var.step is None or var.step <= 0
        ):
            add("V5", path + ".step", "数值类型须有正步长")
        if var.type in ("int", "date", "duration") and var.step is not None and var.step != 1:
            add("V5", path + ".step", "整数、日期和时长的步长须为 1")
        if var.type in ("enum", "string", "bool") and var.step is not None:
            add("V5", path + ".step", "非数值类型不填写步长")
        if var.type == "enum" and not var.values:
            add("V5", path + ".values", "枚举须声明取值")
        if var.bounds:
            check_interval(var.bounds, path + ".bounds")
    for dom in model.domains:
        path = f"domains.{dom.id}"
        var = variables.get(dom.variable)
        if not var:
            add("schema", path + ".variable", "变量不存在")
        if dom.on_invalid not in outcomes:
            add("V8", path + ".on_invalid", "预期结果不存在")
        if dom.on_valid and dom.on_valid not in outcomes:
            add("V8", path + ".on_valid", "预期结果不存在")
        partitions = set()
        valid = []
        valid_members: dict[str, str] = {}
        for part in dom.partitions:
            pp = path + ".partitions." + part.name
            if part.name in partitions:
                add("V1", pp, "划分名称重复")
            partitions.add(part.name)
            if part.outcome and part.outcome not in outcomes:
                add("V8", pp + ".outcome", "预期结果不存在")
            if part.valid and not (part.outcome or dom.on_valid):
                add("V8", pp + ".outcome", "有效划分缺少预期结果")
            if part.valid:
                for member in part.members:
                    if member in valid_members:
                        add("V4", pp + ".members", f"与 {valid_members[member]} 重叠")
                    else:
                        valid_members[member] = part.name
            if part.interval:
                check_interval(part.interval, pp + ".interval", var.bounds if var else None)
                if part.valid and var and var.step and var.step > 0:
                    i = part.interval
                    step = var.step
                    anchor = (
                        var.bounds.lower
                        if var.bounds is not None and var.bounds.lower is not None
                        else Decimal(0)
                    )
                    lo = (
                        None
                        if i.lower is None
                        else ((i.lower - anchor) / step).to_integral_value(rounding=ROUND_CEILING)
                    )
                    hi = (
                        None
                        if i.upper is None
                        else ((i.upper - anchor) / step).to_integral_value(rounding=ROUND_FLOOR)
                    )
                    if lo is not None and not i.lower_closed and anchor + lo * step == i.lower:
                        lo += 1
                    if hi is not None and not i.upper_closed and anchor + hi * step == i.upper:
                        hi -= 1
                    if lo is not None and hi is not None and lo > hi:
                        add("V3", pp + ".interval", "有效划分按步长离散化后为空")
                        continue
                    for prev_name, prev_lo, prev_hi in valid:
                        if (lo is None or prev_hi is None or lo <= prev_hi) and (
                            prev_lo is None or hi is None or prev_lo <= hi
                        ):
                            add("V4", pp + ".interval", f"与 {prev_name} 重叠")
                    valid.append((part.name, lo, hi))
    for table in model.decision_tables:
        path = f"decision_tables.{table.id}"
        conditions = {c.id: c for c in table.conditions}
        actions = {a.id: a for a in table.actions}
        for label, values, pattern in [
            ("conditions", table.conditions, r"C[1-9]\d*"),
            ("actions", table.actions, r"A[1-9]\d*"),
            ("rules", table.rules, r"R[1-9]\d*"),
        ]:
            ids = [x.id for x in values]
            if len(ids) != len(set(ids)) or any(not re.fullmatch(pattern, x) for x in ids):
                add("V1", path + "." + label, "表内标识符重复或格式错误")
        for action in table.actions:
            if action.outcome not in outcomes:
                add("V8", path + ".actions." + action.id + ".outcome", "预期结果不存在")

        def check_values(when, pp, conditions=conditions):
            for key, value in when.items():
                if key not in conditions:
                    add("V6", pp + "." + key, "条件未声明")
                    continue
                vals = value if isinstance(value, list) else [value]
                if any(v not in conditions[key].values for v in vals):
                    add("V6", pp + "." + key, "条件取值未声明")

        for rule in table.rules:
            check_values(rule.when, path + "/" + rule.id + ".when")
            if any(a not in actions for a in rule.then):
                add("V6", path + "/" + rule.id + ".then", "动作未声明")
        for n, when in enumerate(table.infeasible):
            check_values(when, f"{path}.infeasible.{n}")
    for sm in model.state_machines:
        path = f"state_machines.{sm.id}"
        names = [x.name for x in sm.states]
        if len(names) != len(set(names)):
            add("V1", path + ".states", "状态名称重复")
        if sum(x.initial for x in sm.states) != 1:
            add("V7", path + ".states", "必须恰有一个初始状态")
        if sm.illegal_event_outcome not in outcomes:
            add("V8", path + ".illegal_event_outcome", "预期结果不存在")
        illegal_pairs = set()
        for index, illegal in enumerate(sm.illegal_events):
            ip = f"{path}.illegal_events.{index}"
            pair = (illegal.state, illegal.event)
            if (
                illegal.state not in names
                or illegal.event not in sm.events
                or pair in illegal_pairs
                or any(
                    t.source == illegal.state and t.event == illegal.event for t in sm.transitions
                )
            ):
                add("V7", ip, "非法事件重复、状态或事件不存在，或该组合已有迁移")
            illegal_pairs.add(pair)
            if illegal.outcome not in outcomes:
                add("V8", ip + ".outcome", "预期结果不存在")
            if not illegal.refines or any(ref not in requirements for ref in illegal.refines):
                add("V2", ip + ".refines", "需求引用为空或不存在")
        ids = set()
        for t in sm.transitions:
            tp = "state_machines." + t.id
            if t.id in ids or not re.fullmatch(re.escape(sm.id) + r"/T[1-9]\d*", t.id):
                add("V1", tp, "迁移编号重复或格式错误")
            ids.add(t.id)
            if t.source not in names or t.target not in names or t.event not in sm.events:
                add("V7", tp, "状态或事件不存在")
            if t.outcome not in outcomes:
                add("V8", tp + ".outcome", "预期结果不存在")
    for out in model.outcomes:
        path = "outcomes." + out.id
        if out.kind == "reject" and (not out.error_code or out.http_status is None):
            add("V8", path, "拒绝结果缺少错误码或状态码")
        for n, assertion in enumerate(out.assertions):
            if assertion.target not in observations:
                add("V9", f"{path}.assertions.{n}.target", "观察量未声明")
            try:
                validate_expression(assertion.expr, set(variables))
                if assertion.target in observations:
                    validate_assertion_type(
                        assertion.expr,
                        {key: value.type for key, value in variables.items()},
                        observations[assertion.target].type,
                    )
            except ExpressionError as exc:
                add("V9", f"{path}.assertions.{n}.expr", str(exc))
    return errors
