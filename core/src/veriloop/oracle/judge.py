"""Evaluate a single observation against a frozen baseline (SPEC-003)."""

import json
from datetime import date
from decimal import Decimal, InvalidOperation
from fractions import Fraction

from veriloop.model.execution import Actual, Check, Prep, Verdict
from veriloop.model.schema import Assertion, ConstraintModel, TestCase
from veriloop.oracle.expressions import ExpressionError, MissingBinding, evaluate, render_value


def _convert(value, kind):
    if kind in {"int", "decimal", "duration"}:
        if isinstance(value, Fraction):
            return value
        try:
            number = Decimal(value)
        except (InvalidOperation, TypeError, ValueError) as exc:
            raise ValueError("不是有效数值") from exc
        if not number.is_finite():
            raise ValueError("不是有限数值")
        return number
    if not isinstance(value, str):
        raise ValueError("不是字符串")
    if kind == "bool" and value not in {"true", "false"}:
        raise ValueError("不是布尔字面量")
    if kind == "date" and date.fromisoformat(value).isoformat() != value:
        raise ValueError("不是规范 ISO 日期")
    return value


def _assertion(assertion: Assertion, kind, actual: Actual, types, bindings):
    target, operator = assertion.target, assertion.op
    check = Check(
        kind="assertion",
        target=target,
        op=operator,
        expected=assertion.expr,
        actual=actual.observed.get(target),
        result="unknown",
        note=None,
    )
    present = target in actual.observed
    observed = None
    if present and kind is not None:
        try:
            if check.actual is None:
                raise ValueError("观察值为空")
            observed = _convert(check.actual, kind)
        except ValueError:
            check.result = "fail"
            # A bad observation determines the result, but the expected value still aids review.
    try:
        if kind is None:
            raise ExpressionError(f"未声明观察量 {target}")
        expected = evaluate(assertion.expr, operator == "in", types, bindings)
        if operator == "in":
            compared = [_convert(item, kind) for item in expected]
            check.expected = json.dumps(
                [render_value(item) for item in expected], ensure_ascii=False
            )
        else:
            compared = _convert(expected, kind)
            check.expected = render_value(expected)
    except MissingBinding as exc:
        if check.result == "fail":
            return check, None
        check.note = str(exc)
        return check, "BINDING_MISSING"
    except ValueError as exc:
        if check.result == "fail":
            return check, None
        check.note = str(exc)
        return check, "EXPR_INVALID"
    if check.result == "fail":
        return check, None
    if not present:
        check.note = f"缺少观察量 {target}"
        return check, "OBSERVATION_MISSING"
    if operator == "in":
        matches = observed in compared
    else:
        matches = observed == compared if operator == "eq" else observed != compared
    check.result = "pass" if matches else "fail"
    return check, None


def _response_check(kind, op, expected, actual, passed):
    return Check(
        kind=kind,
        target=None,
        op=op,
        expected=str(expected),
        actual=None if actual is None else str(actual),
        result="pass" if passed else "fail",
        note=None,
    )


def judge(
    case: TestCase,
    model: ConstraintModel,
    prep: Prep,
    actual: Actual | None,
    unclear_requirements: frozenset[str] = frozenset(),
) -> Verdict:
    """Judge recorded evidence without consulting the system under test."""
    if prep.status == "ready" and actual is None:
        raise ValueError("准备成功时必须提供执行结果")
    outcome = next((item for item in model.outcomes if item.id == case.expected), None)
    if outcome is None:
        return Verdict(
            verdict="INCONCLUSIVE",
            reason="NO_ORACLE",
            message=f"找不到预期结果 {case.expected}",
            checks=[],
        )
    unclear = sorted(unclear_requirements.intersection(case.requirements))
    if unclear:
        return Verdict(
            verdict="INCONCLUSIVE",
            reason="REQUIREMENT_UNCLEAR",
            message=f"需求需澄清：{', '.join(unclear)}",
            checks=[],
        )
    if prep.status == "failed":
        if prep.failure is None:
            raise ValueError("准备失败时必须提供失败详情")
        blocked = prep.failure.kind == "precondition_unmet"
        return Verdict(
            verdict="BLOCKED" if blocked else "ERROR",
            reason="PREP_PRECONDITION" if blocked else "PREP_ENVIRONMENT",
            message=prep.failure.message,
            checks=[],
        )
    if actual.transport != "ok":
        return Verdict(
            verdict="ERROR",
            reason="TRANSPORT",
            message=f"未获得业务响应（{actual.transport}）",
            checks=[],
        )

    status = actual.http_status
    if outcome.kind == "reject":
        status_ok = status is not None and status < 500 and status == outcome.http_status
        checks = [
            _response_check("http_status", "eq", outcome.http_status, status, status_ok),
            _response_check(
                "error_code",
                "eq",
                outcome.error_code,
                actual.error_code,
                actual.error_code == outcome.error_code,
            ),
        ]
    else:
        checks = [
            _response_check(
                "http_status", "in", "200–299", status, status is not None and 200 <= status <= 299
            )
        ]
    types = {item.id: item.type for item in model.variables}
    observations = {item.id: item.type for item in model.observations}
    bindings = prep.bindings | case.inputs
    unknown = {}
    for assertion in outcome.assertions:
        check, reason = _assertion(
            assertion, observations.get(assertion.target), actual, types, bindings
        )
        checks.append(check)
        if reason:
            unknown.setdefault(reason, check.note)
    failure = next((check for check in checks if check.result == "fail"), None)
    if failure is not None:
        return Verdict(
            verdict="FAIL",
            reason="CHECK_FAILED",
            message=(
                f"{failure.target or failure.kind}：预期 {failure.expected}，实际 {failure.actual}"
            ),
            checks=checks,
        )
    for reason in ("EXPR_INVALID", "BINDING_MISSING", "OBSERVATION_MISSING"):
        if reason in unknown:
            return Verdict(
                verdict="INCONCLUSIVE" if reason == "EXPR_INVALID" else "ERROR",
                reason=reason,
                message=unknown[reason],
                checks=checks,
            )
    return Verdict(
        verdict="PASS", reason="ALL_CHECKS_PASSED", message="全部检查通过", checks=checks
    )
