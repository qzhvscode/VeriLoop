from decimal import Decimal
from pathlib import Path

import pytest

from veriloop.model.codec import load_yaml
from veriloop.model.execution import Actual, Prep, PrepFailure
from veriloop.model.schema import ConstraintModel
from veriloop.model.schema import TestCase as Case
from veriloop.oracle.expressions import ExpressionError, evaluate
from veriloop.oracle.judge import judge

BOOKING = {
    "order.status": "待支付",
    "order.amount": "374.40",
    "order.payment_window_minutes": "15",
    "order.locked_seat_count_diff": "0",
}
REFUND = {"ticket.status": "已退票", "seat.status": "可售"}


@pytest.fixture
def model():
    root = Path(__file__).parents[1] / "golden/trainlab/model.yaml"
    return ConstraintModel.model_validate(load_yaml(root.read_text(encoding="utf-8")))


def case(expected, count=3):
    return Case(
        id="TC",
        method="ECP",
        constraint="dom.passenger_count",
        requirements=[],
        derivation={},
        derivation_key="test",
        inputs={"var.passenger_count": str(count)},
        preconditions=[],
        expected=f"out.{expected}",
        baseline="TL-B1",
    )


def ready(**bindings):
    return Prep(status="ready", bindings=bindings)


def response(status, code=None, observed=None):
    return Actual(transport="ok", http_status=status, error_code=code, observed=observed or {})


@pytest.mark.parametrize(
    ("status", "code", "expected"),
    [
        (422, "PASSENGER_COUNT_INVALID", "PASS"),
        (201, None, "FAIL"),
        (422, "WRONG", "FAIL"),
        (503, None, "FAIL"),
    ],
)
def test_reject_checks_status_and_code(model, status, code, expected):
    result = judge(case("reject_req_ord_01", 6), model, ready(), response(status, code))
    assert result.verdict == expected
    assert [check.kind for check in result.checks] == ["http_status", "error_code"]


@pytest.mark.parametrize(
    ("kind", "verdict", "reason"),
    [
        ("environment_error", "ERROR", "PREP_ENVIRONMENT"),
        ("precondition_unmet", "BLOCKED", "PREP_PRECONDITION"),
    ],
)
def test_preparation_failures(model, kind, verdict, reason):
    prep = Prep(status="failed", failure=PrepFailure(step="夹具", kind=kind, message="失败"))
    result = judge(case("order_created"), model, prep, None)
    assert (result.verdict, result.reason, result.checks) == (verdict, reason, [])
    assert judge(case("unknown"), model, prep, None).reason == "NO_ORACLE"


def test_transport_and_invalid_input(model):
    c = case("order_created")
    for kind in ("timeout", "error"):
        result = judge(c, model, ready(), Actual(transport=kind))
        assert (result.verdict, result.reason, result.checks) == ("ERROR", "TRANSPORT", [])
    with pytest.raises(ValueError, match="必须提供"):
        judge(c, model, ready(), None)


@pytest.mark.parametrize("kind", ["environment_error", "precondition_unmet"])
def test_unclear_requirement_priority(model, kind):
    prep = Prep(status="failed", failure=PrepFailure(step="夹具", kind=kind, message="失败"))
    c = case("order_created").model_copy(update={"requirements": ["REQ-ORD-02", "REQ-ORD-01"]})
    unclear = frozenset({"REQ-ORD-02", "REQ-ORD-01", "REQ-RFD-01"})
    result = judge(c, model, prep, None, unclear)
    assert (result.verdict, result.reason, result.checks) == (
        "INCONCLUSIVE",
        "REQUIREMENT_UNCLEAR",
        [],
    )
    assert result.message.endswith("REQ-ORD-01, REQ-ORD-02")
    missing = c.model_copy(update={"expected": "out.unknown"})
    assert judge(missing, model, prep, None, unclear).reason == "NO_ORACLE"
    assert judge(c, model, prep, None, frozenset({"REQ-RFD-01"})) == judge(c, model, prep, None)
    assert (
        judge(c, model, ready(), Actual(transport="timeout"), unclear).reason
        == "REQUIREMENT_UNCLEAR"
    )


def test_accept_missing_and_explicit_null(model):
    c = case("order_created")
    prep = ready(**{"var.fare": "124.80"})
    accepted = response(201, observed=BOOKING)
    result = judge(c, model, prep, accepted)
    assert result.verdict == "PASS" and result == judge(c, model, prep, accepted)
    missing = dict(BOOKING)
    del missing["order.payment_window_minutes"]
    assert judge(c, model, prep, response(201, observed=missing)).reason == "OBSERVATION_MISSING"
    assert judge(c, model, prep, response(422)).reason == "CHECK_FAILED"
    missing["order.payment_window_minutes"] = None
    assert judge(c, model, prep, response(201, observed=missing)).reason == "CHECK_FAILED"


@pytest.mark.parametrize(
    ("name", "fee", "amount"),
    [
        ("free", "0", "124.80"),
        ("rate5", "6.00", "118.80"),
        ("rate10", "12.50", "112.30"),
        ("rate20", "25.00", "99.80"),
    ],
)
def test_refund_fares(model, name, fee, amount):
    c = case(f"refund_{name}").model_copy(update={"inputs": {"var.refund_lead": "720"}})
    prep = ready(**{"var.fare": "124.80"})
    observed = {**REFUND, "refund.fee": fee, "refund.amount": amount}
    assert judge(c, model, prep, response(200, observed=observed)).verdict == "PASS"
    assert (
        judge(c, model, prep, response(200, observed={**observed, "refund.fee": "24.5"})).verdict
        == "FAIL"
    )
    assert judge(c, model, ready(), response(200, observed=observed)).reason == "BINDING_MISSING"


@pytest.mark.parametrize("fee", [None, "abc"])
def test_invalid_refund_fee_fails_even_without_fare_binding(model, fee):
    outcome = case("refund_rate20").model_copy(update={"inputs": {"var.refund_lead": "720"}})
    actual = response(200, observed={**REFUND, "refund.fee": fee, "refund.amount": "99.80"})

    result = judge(outcome, model, ready(), actual)

    assert (result.verdict, result.reason) == ("FAIL", "CHECK_FAILED")
    fee_check = next(check for check in result.checks if check.target == "refund.fee")
    assert (fee_check.result, fee_check.actual) == ("fail", fee)
    outcome_model = next(item for item in model.outcomes if item.id == outcome.expected)
    fee_assertion = next(item for item in outcome_model.assertions if item.target == "refund.fee")
    assert fee_check.expected == fee_assertion.expr
    amount_check = next(check for check in result.checks if check.target == "refund.amount")
    assert amount_check.result == "unknown" and "var.fare" in amount_check.note


def test_missing_refund_fee_displays_calculated_expected_value(model):
    outcome = case("refund_rate20").model_copy(update={"inputs": {"var.refund_lead": "720"}})
    prep = ready(**{"var.fare": "124.80"})
    actual = response(200, observed={**REFUND, "refund.fee": None, "refund.amount": "99.80"})

    result = judge(outcome, model, prep, actual)

    assert (result.verdict, result.reason) == ("FAIL", "CHECK_FAILED")
    fee_check = next(check for check in result.checks if check.target == "refund.fee")
    assert (fee_check.result, fee_check.expected, fee_check.actual) == ("fail", "25", None)
    assert "预期 25" in result.message


def test_diagnoses_binding_and_expression_before_missing_observation(model):
    c = case("order_created")
    observed = {key: value for key, value in BOOKING.items() if key.endswith("status")}
    actual = response(201, observed=observed)
    assert judge(c, model, ready(), actual).reason == "BINDING_MISSING"
    outcome = next(o for o in model.outcomes if o.id == c.expected)
    outcome.assertions[2].expr = "abs(15)"
    result = judge(c, model, ready(), actual)
    assert result.reason == "EXPR_INVALID"
    assert result.checks[3].expected == "abs(15)" and result.checks[3].note
    assert judge(c, model, ready(), response(500)).reason == "CHECK_FAILED"


@pytest.mark.parametrize(
    ("mode", "positive", "negative"),
    [
        ("half_up", "6.5", "-6.5"),
        ("down", "6.0", "-6.0"),
        ("up", "6.5", "-6.5"),
    ],
)
def test_rounding(mode, positive, negative):
    assert evaluate(f"round_to(6.25, 0.5, {mode})", False, {}, {}) == Decimal(positive)
    assert evaluate(f"round_to(-6.25, 0.5, {mode})", False, {}, {}) == Decimal(negative)


@pytest.mark.parametrize(
    "expr", ["1e2", "1/0", "min(1, 2, 3)", "'x' + 1", "[1]", "round_to(1, 0, up)"]
)
def test_expression_whitelist(expr):
    with pytest.raises(ExpressionError):
        evaluate(expr, False, {}, {})


def test_in_and_arithmetic_precedence():
    assert evaluate("[1+2*3, (1+2)*3, '值']", True, {}, {}) == [Decimal(7), Decimal(9), "值"]
    assert evaluate("(1/3)*3", False, {}, {}) == Decimal(1)
