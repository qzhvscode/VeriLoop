from __future__ import annotations

from copy import deepcopy
from decimal import Decimal
from pathlib import Path

import pytest
import yaml

from veriloop.model.codec import baseline_diff, canonical_json, content_hash, dump_yaml, load_yaml
from veriloop.model.expression import ExpressionError, evaluate_expression
from veriloop.model.schema import ConstraintModel
from veriloop.model.validation import validate_model


@pytest.fixture
def model():
    return load_yaml(Path("core/tests/golden/trainlab/model.yaml").read_text(encoding="utf-8"))


def test_trainlab_model_is_draft_and_covers_numbered_rules(model):
    assert validate_model(model) == []
    items = [
        item
        for group in ("variables", "domains", "decision_tables", "state_machines")
        for item in model[group]
    ]
    refs = {r for item in items for r in item["refines"]}
    expected = (
        {f"REQ-QRY-{i:02}" for i in (1, 2)}
        | {f"REQ-ORD-{i:02}" for i in range(1, 11)}
        | {"REQ-PAY-01", "REQ-RFD-01"}
    )
    assert expected <= refs
    variables = {item["id"]: item for item in model["variables"]}
    outcomes = {item["id"]: item for item in model["outcomes"]}
    reject_refs = {
        ref
        for domain in model["domains"]
        if outcomes[domain["on_invalid"]]["kind"] == "reject"
        for ref in domain["refines"]
    }
    assert expected <= reject_refs
    assert variables["var.refund_lead"]["unit"] == "分钟"
    assert all(x["origin"]["kind"] == "manual" and x["review"]["status"] == "draft" for x in items)
    table = next(x for x in model["decision_tables"] if x["id"] == "dt.refund_fee")
    assert "C5" in {x["id"] for x in table["conditions"]} and "A5" in {
        x["id"] for x in table["actions"]
    }
    sm = next(x for x in model["state_machines"] if x["id"] == "sm.refund_request")
    assert next(x for x in sm["states"] if x["name"] == "退款处理中")["observable"] is False


def test_trainlab_comparison_domains_preserve_numeric_boundaries(model):
    variables = {item["id"]: item for item in model["variables"]}
    domains = {item["id"]: item for item in model["domains"]}
    seat = variables["var.seat_margin"]
    payment = variables["var.payment_amount_diff"]
    assert seat["type"] == "int" and Decimal(str(seat["step"])) == Decimal("1")
    assert payment["type"] == "decimal" and Decimal(str(payment["step"])) == Decimal("0.01")
    seat_range = domains["dom.seat_margin"]["partitions"][0]["interval"]
    pay_range = domains["dom.payment_amount_diff"]["partitions"][0]["interval"]
    assert seat_range == {"lower": 0, "lower_closed": True, "upper": None, "upper_closed": False}
    assert pay_range == {"lower": 0, "lower_closed": True, "upper": 0, "upper_closed": True}


@pytest.mark.parametrize(
    ("outcome_id", "fare", "fee"),
    [
        ("out.refund_free", "124.80", "0"),
        ("out.refund_rate5", "124.80", "6"),
        ("out.refund_rate10", "124.80", "12.5"),
        ("out.refund_rate20", "124.80", "25"),
        ("out.refund_minimum", "30", "2"),
        ("out.refund_fare", "1.50", "1.50"),
    ],
)
def test_refund_outcomes_cover_amount_and_observable_effects(model, outcome_id, fare, fee):
    outcome = next(item for item in model["outcomes"] if item["id"] == outcome_id)
    assertions = {item["target"]: item["expr"] for item in outcome["assertions"]}
    assert set(assertions) == {"refund.fee", "refund.amount", "ticket.status", "seat.status"}
    variables = {"var.fare": Decimal(fare)}
    assert evaluate_expression(assertions["refund.fee"], variables) == Decimal(fee)
    assert evaluate_expression(assertions["refund.amount"], variables) == Decimal(fare) - Decimal(
        fee
    )
    assert evaluate_expression(assertions["ticket.status"], variables) == "已退票"
    assert evaluate_expression(assertions["seat.status"], variables) == "可售"


def test_payment_transition_outcomes_cover_refund_and_duplicate_tickets(model):
    outcomes = {item["id"]: item for item in model["outcomes"]}
    late = {item["target"]: item["expr"] for item in outcomes["out.sm_order_t4"]["assertions"]}
    duplicate = {item["target"]: item["expr"] for item in outcomes["out.sm_order_t5"]["assertions"]}
    assert late["payment.new_full_refund_count"] == "1"
    assert late["payment.full_refund_amount_diff"] == "0"
    assert late["ticket.new_issued_count"] == "0"
    assert duplicate["ticket.new_issued_count"] == "0"
    assert duplicate["payment.response_difference_count"] == "0"


def test_t113_review_fixes_reject_and_refund_observable_effects(model):
    outcomes = {item["id"]: item for item in model["outcomes"]}

    def assertions(outcome_id):
        return {item["target"]: item["expr"] for item in outcomes[outcome_id]["assertions"]}

    assert assertions("out.reject_req_ord_10")["order.new_locked_seat_count"] == "0"
    assert assertions("out.reject_req_pay_01")["order.status"] == "'待支付'"
    assert assertions("out.reject_req_rfd_01")["refund.new_request_count"] == "0"
    failed = assertions("out.sm_refund_request_t3")
    assert failed["refund.status"] == "'退款失败'"
    assert failed["ticket.status"] == "'已退票'"
    assert failed["refund.original_seat_reclaimed_count"] == "0"
    machine = next(x for x in model["state_machines"] if x["id"] == "sm.refund_request")
    transitions = {t["id"]: t["outcome"] for t in machine["transitions"]}
    assert transitions["sm.refund_request/T1"] == "out.refund_accepted"
    assert transitions["sm.refund_request/T4"] == "out.refund_retry_accepted"
    assert assertions("out.refund_retry_accepted") == {
        "ticket.status": "'已退票'",
        "refund.original_seat_reclaimed_count": "0",
    }


def test_payment_success_and_order_cancellation_outcomes(model):
    outcomes = {item["id"]: item for item in model["outcomes"]}
    observations = {item["id"]: item for item in model["observations"]}
    success = {a["target"]: a["expr"] for a in outcomes["out.sm_order_t1"]["assertions"]}
    assert success["ticket.new_issued_count"] == "var.passenger_count"
    assert evaluate_expression(success["ticket.new_issued_count"], {"var.passenger_count": 2}) == 2
    assert success["ticket.new_nonvalid_count"] == "0"
    assert success["order.sold_seat_count_diff"] == "0"
    assert observations["order.sold_seat_count_diff"]["type"] == "int"
    assert observations["ticket.new_nonvalid_count"]["type"] == "int"
    assert observations["order.locked_seat_count"]["type"] == "int"
    assert observations["payment.response_difference_count"]["type"] == "int"
    for outcome_id in ("out.sm_order_t2", "out.sm_order_t3"):
        assertions = {a["target"]: a["expr"] for a in outcomes[outcome_id]["assertions"]}
        assert assertions["order.locked_seat_count"] == "0"


@pytest.mark.parametrize(
    ("target", "expr", "valid"),
    [
        ("refund.fee", "'abc'", False),
        ("refund.fee", "var.seat_class", False),
        ("refund.fee", "1 + '2'", False),
        ("refund.fee", "max(var.fare, 2)", True),
        ("order.status", "1", False),
        ("order.status", "var.seat_class", False),
        ("order.status", "'已支付'", True),
        ("order.payment_window_minutes", "15", True),
        ("order.payment_window_minutes", "'15'", False),
    ],
)
def test_v9_checks_assertion_type(model, target, expr, valid):
    outcome = next(x for x in model["outcomes"] if x["id"] == "out.sm_order_t1")
    outcome["assertions"].append({"target": target, "op": "eq", "expr": expr})
    path = f"outcomes.out.sm_order_t1.assertions.{len(outcome['assertions']) - 1}.expr"
    errors = validate_model(model)
    assert any(e["rule"] == "V9" and e["path"] == path for e in errors) is (not valid)


def test_v9_enum_observation_requires_string_literal(model):
    model["observations"].append({"id": "seat.kind", "type": "enum", "definition": "席别"})
    outcome = next(x for x in model["outcomes"] if x["id"] == "out.sm_order_t1")
    outcome["assertions"].append({"target": "seat.kind", "op": "eq", "expr": "'二等座'"})
    assert not any(e["rule"] == "V9" for e in validate_model(model))
    outcome["assertions"][-1]["expr"] = "2"
    assert any(e["rule"] == "V9" and e["path"].endswith(".expr") for e in validate_model(model))


@pytest.mark.parametrize(
    ("change", "rule", "path"),
    [
        ("duplicate", "V1", "requirements."),
        ("refines", "V2", ".refines"),
        ("interval", "V3", ".interval"),
        ("overlap", "V4", ".interval"),
        ("step", "V5", ".step"),
        ("condition", "V6", ".when"),
        ("state", "V7", ".states"),
        ("outcome", "V8", ".outcome"),
        ("expr", "V9", ".expr"),
        ("review", "V10", ".review.status"),
    ],
)
def test_validation_rejects_each_violation_with_path(model, change, rule, path):
    assert not validate_model(model)
    m = deepcopy(model)
    if change == "duplicate":
        m["requirements"].append(deepcopy(m["requirements"][0]))
    elif change == "refines":
        m["variables"][0]["refines"] = ["REQ-NO-99"]
    elif change == "interval":
        m["domains"][-1]["partitions"][0]["interval"] = {
            "lower": 12,
            "lower_closed": True,
            "upper": 1,
            "upper_closed": True,
        }
    elif change == "overlap":
        d = next(x for x in m["domains"] if x["id"] == "dom.refund_lead")
        d["partitions"][1]["interval"]["upper"] = 12000
    elif change == "step":
        next(x for x in m["variables"] if x["type"] == "int")["step"] = None
    elif change == "condition":
        m["decision_tables"][0]["rules"][0]["when"]["C99"] = "是"
    elif change == "state":
        m["state_machines"][0]["states"][0]["initial"] = False
    elif change == "outcome":
        m["decision_tables"][0]["actions"][0]["outcome"] = "out.missing"
    elif change == "expr":
        next(x for x in m["outcomes"] if x.get("assertions"))["assertions"][0]["expr"] = (
            "__import__('os')"
        )
    errors = validate_model(m, for_baseline=(change == "review"))
    assert any(e["rule"] == rule and path in e["path"] for e in errors), errors


def test_validation_reports_multiple_errors(model):
    model["variables"][0]["refines"] = []
    model["decision_tables"][0]["rules"][0]["when"]["C99"] = "是"
    rules = {e["rule"] for e in validate_model(model)}
    assert {"V2", "V6"} <= rules


@pytest.mark.parametrize(
    ("price", "expected"),
    [
        ("124.80", "6.00"),
        ("125.00", "6.50"),
        ("134.80", "6.50"),
        ("135.00", "7.00"),
        ("24.50", "2.00"),
        ("40.00", "2.00"),
        ("1.50", "1.50"),
    ],
)
def test_expression_decimal_refund_examples(price, expected):
    expr = "min(var.fare, max(2, round_to(var.fare * 0.05, 0.5, half_up)))"
    assert evaluate_expression(expr, {"var.fare": Decimal(price)}) == Decimal(expected)


@pytest.mark.parametrize(
    "expr", ["__import__('os')", "var.fare.real", "open(1)", "round_to(1, 1, foo)", "(1).__class__"]
)
def test_expression_rejects_forbidden_syntax(expr):
    with pytest.raises(ExpressionError):
        evaluate_expression(expr, {"var.fare": Decimal(1)})


def test_expression_exact_decimal():
    assert evaluate_expression("0.1 + 0.2", {}) == Decimal("0.3")


def test_hash_roundtrip_key_order_and_change(model):
    parsed = ConstraintModel.model_validate(model)
    reordered = dict(reversed(list(model.items())))
    assert (
        content_hash(parsed)
        == content_hash(reordered)
        == content_hash(load_yaml(dump_yaml(parsed)))
    )
    other = deepcopy(model)
    other["requirements"][0]["text"] += "x"
    assert content_hash(other) != content_hash(model)
    assert canonical_json(model) == canonical_json(reordered)
    assert model["requirements"][0]["id"] in baseline_diff(model, other)["modified"]


def test_v10_accepts_reviewed_items_and_rejects_missing_evidence(model):
    for group in ("variables", "domains", "decision_tables", "state_machines"):
        for item in model[group]:
            item["review"] = {
                "status": "approved",
                "reviewer": "负责人",
                "at": "2026-11-09T00:00:00Z",
                "comment": "已核对",
            }
    assert validate_model(model, for_baseline=True) == []
    model["variables"][0]["review"]["reviewer"] = None
    assert any(
        x["rule"] == "V10" and x["path"].endswith(".review")
        for x in validate_model(model, for_baseline=True)
    )


def test_v3_v4_discrete_open_boundary(model):
    domain = next(x for x in model["domains"] if x["id"] == "dom.refund_lead")
    assert not [x for x in validate_model(model) if x["rule"] == "V4"]
    domain["partitions"][1]["interval"]["upper_closed"] = True
    assert any(x["rule"] == "V4" for x in validate_model(model))


def test_v3_rejects_valid_interval_without_a_grid_point(model):
    domain = next(x for x in model["domains"] if x["id"] == "dom.passenger_count")
    domain["partitions"][0]["interval"] = {
        "lower": 1,
        "lower_closed": False,
        "upper": 2,
        "upper_closed": False,
    }
    errors = validate_model(model)
    assert any(error["rule"] == "V3" and "dom.passenger_count" in error["path"] for error in errors)


def test_yaml_rejects_duplicate_keys_and_unsafe_tags():
    with pytest.raises(ValueError):
        load_yaml("requirements: []\nrequirements: []\n")
    with pytest.raises(yaml.constructor.ConstructorError):
        load_yaml('value: !!python/object/apply:os.system ["echo forbidden"]')


def test_v4_rejects_overlapping_enum_members(model):
    domain = next(x for x in model["domains"] if x["id"] == "dom.seat_class")
    domain["partitions"].append({"name": "other_valid", "valid": True, "members": ["一等座"]})
    assert any(x["rule"] == "V4" and x["path"].endswith(".members") for x in validate_model(model))


def test_v8_reject_outcome_must_specify_error_and_http_status(model):
    outcome = next(x for x in model["outcomes"] if x["kind"] == "reject")
    outcome["error_code"] = None
    outcome["http_status"] = None
    assert any(x["rule"] == "V8" and outcome["id"] in x["path"] for x in validate_model(model))


def test_integer_variables_are_exact_and_float_variables_rejected():
    assert evaluate_expression("var.count + 1", {"var.count": 2}) == Decimal(3)
    with pytest.raises(ExpressionError):
        evaluate_expression("var.fare + 1", {"var.fare": 0.1})


def test_golden_reject_outcomes_match_baseline(model):
    import re

    baseline = Path("docs/trainlab/业务规则基线.md").read_text(encoding="utf-8")
    codes = {}
    for line in baseline.splitlines():
        match = re.match(r"\| (REQ-(?:QRY|ORD|PAY|RFD)-\d+) \| .*? \| `([A-Z_]+)` \|$", line)
        if match:
            codes[match.group(1)] = match.group(2)
    expected = (
        {f"REQ-QRY-{i:02}" for i in (1, 2)}
        | {f"REQ-ORD-{i:02}" for i in range(1, 11)}
        | {"REQ-PAY-01", "REQ-RFD-01"}
    )
    outs = {outcome["id"]: outcome for outcome in model["outcomes"]}
    for req in expected:
        assert req in codes
        assert any(
            req in domain["refines"]
            and outs[domain["on_invalid"]]["kind"] == "reject"
            and outs[domain["on_invalid"]]["error_code"] == codes[req]
            and outs[domain["on_invalid"]]["http_status"] == 422
            for domain in model["domains"]
        ), req


@pytest.mark.parametrize(
    ("mode", "expected"), [("down", "-1.0"), ("up", "-1.5"), ("half_up", "-1.5")]
)
def test_round_to_negative_direction(mode, expected):
    assert evaluate_expression(f"round_to(-1.25, 0.5, {mode})", {}) == Decimal(expected)


def test_v4_grid_uses_bounds_lower_as_anchor(model):
    variable = next(x for x in model["variables"] if x["id"] == "var.presale_day")
    domain = next(x for x in model["domains"] if x["id"] == "dom.presale_day")
    variable["type"] = "decimal"
    variable["step"] = "2"
    variable["bounds"] = {"lower": "1", "lower_closed": True, "upper": None, "upper_closed": False}
    domain["partitions"] = [
        {
            "name": "one",
            "valid": True,
            "interval": {"lower": "2", "lower_closed": True, "upper": "3", "upper_closed": True},
        },
        {
            "name": "two",
            "valid": True,
            "interval": {"lower": "3", "lower_closed": True, "upper": "4", "upper_closed": True},
        },
    ]
    assert any(x["rule"] == "V4" and "dom.presale_day" in x["path"] for x in validate_model(model))
    variable["bounds"] = None
    assert not any(
        x["rule"] == "V4" and "dom.presale_day" in x["path"] for x in validate_model(model)
    )


def test_v4_unbounded_grid_anchors_zero(model):
    variable = next(x for x in model["variables"] if x["id"] == "var.presale_day")
    domain = next(x for x in model["domains"] if x["id"] == "dom.presale_day")
    variable["type"] = "decimal"
    variable["step"] = "2"
    variable["bounds"] = None
    domain["partitions"] = [
        {
            "name": "one",
            "valid": True,
            "interval": {"lower": "1", "lower_closed": True, "upper": "2", "upper_closed": True},
        },
        {
            "name": "two",
            "valid": True,
            "interval": {"lower": "2", "lower_closed": True, "upper": "3", "upper_closed": True},
        },
    ]
    assert any(x["rule"] == "V4" and "dom.presale_day" in x["path"] for x in validate_model(model))


def test_structural_and_independent_semantic_errors_are_all_reported(model):
    domain = next(x for x in model["domains"] if x["id"] == "dom.passenger_count")
    del domain["partitions"][0]["interval"]["lower_closed"]
    model["variables"][0]["refines"] = []
    model["decision_tables"][0]["rules"][0]["when"]["C99"] = "是"
    errors = validate_model(model)
    assert {"V2", "V3", "V6"} <= {error["rule"] for error in errors}
    assert any("lower_closed" in error["path"] for error in errors)


def test_v9_does_not_evaluate_expressions_with_invented_values(model):
    outcome = next(x for x in model["outcomes"] if x.get("assertions"))
    outcome["assertions"][0]["expr"] = "1 / (var.fare - 1)"
    assert not any(error["rule"] == "V9" for error in validate_model(model))
    with pytest.raises(ExpressionError):
        evaluate_expression("1 / (var.fare - 1)", {"var.fare": Decimal("1")})
    assert evaluate_expression("1 / (var.fare - 1)", {"var.fare": Decimal("2")}) == Decimal("1")


def test_baseline_diff_added_removed_and_changed_ids():
    old = {
        "requirements": [
            {"id": "REQ-QRY-01", "text": "old"},
            {"id": "REQ-QRY-02", "text": "remove"},
        ]
    }
    new = {
        "requirements": [{"id": "REQ-QRY-01", "text": "new"}, {"id": "REQ-QRY-03", "text": "add"}]
    }
    assert baseline_diff(old, new) == {
        "added": ["REQ-QRY-03"],
        "removed": ["REQ-QRY-02"],
        "modified": ["REQ-QRY-01"],
        "review_changed": [],
    }


def test_same_structurally_invalid_item_reports_independent_errors(model):
    item = next(x for x in model["variables"] if x["id"] == "var.passenger_count")
    item["origin"] = {"kind": "bad"}
    item["refines"] = []
    item["step"] = None
    errors = validate_model(model, for_baseline=True)
    assert {"schema", "V2", "V5", "V10"} <= {x["rule"] for x in errors}
    assert any(x["path"].endswith("var.passenger_count.refines") for x in errors)


def test_illegal_events_match_specific_baseline_errors(model):
    machines = {x["id"]: x for x in model["state_machines"]}
    outcomes = {x["id"]: x for x in model["outcomes"]}
    for state in ("已支付", "已取消"):
        item = next(x for x in machines["sm.order"]["illegal_events"] if x["state"] == state)
        assert item["event"] == "用户取消" and item["refines"] == ["REQ-PAY-06"]
        assert (
            outcomes[item["outcome"]]["error_code"],
            outcomes[item["outcome"]]["http_status"],
        ) == ("ORDER_NOT_CANCELLABLE", 409)
    item = machines["sm.ticket"]["illegal_events"][0]
    assert (item["state"], item["event"], item["refines"]) == ("已退票", "退票受理", ["REQ-RFD-01"])
    assert (outcomes[item["outcome"]]["error_code"], outcomes[item["outcome"]]["http_status"]) == (
        "REFUND_NOT_ALLOWED",
        422,
    )


def test_valid_outcomes_cover_query_order_and_refund_requirements(model):
    domains = {d["id"]: d for d in model["domains"]}
    outcomes = {o["id"]: o for o in model["outcomes"]}
    assert "REQ-QRY-03" in domains["dom.same_station"]["refines"]
    assert domains["dom.same_station"]["on_valid"] == "out.query_success"
    assert {a["target"] for a in outcomes["out.query_success"]["assertions"]} == {
        "query.nonmatching_count",
        "query.missing_matching_count",
        "query.available_seat_count_diff",
    }
    assert "REQ-ORD-11" in domains["dom.passenger_count"]["refines"]
    assert domains["dom.passenger_count"]["on_valid"] == "out.order_created"
    order = {a["target"]: a["expr"] for a in outcomes["out.order_created"]["assertions"]}
    assert evaluate_expression(
        order["order.amount"], {"var.fare": Decimal("124.80"), "var.passenger_count": 2}
    ) == Decimal("249.60")
    assert order["order.payment_window_minutes"] == "15"
    assert order["order.locked_seat_count_diff"] == "0"
    assert [p["outcome"] for p in domains["dom.refund_lead"]["partitions"]] == [
        "out.refund_free",
        "out.refund_rate5",
        "out.refund_rate10",
        "out.refund_rate20",
    ]


def test_v02_checks_invalid_event_outcome_and_observation_references(model):
    sm = next(x for x in model["state_machines"] if x["id"] == "sm.order")
    sm["illegal_events"][0]["state"] = "待支付"
    sm["illegal_events"][0]["outcome"] = "out.missing"
    domain = next(x for x in model["domains"] if x["id"] == "dom.passenger_count")
    domain["on_valid"] = None
    outcome = next(x for x in model["outcomes"] if x.get("assertions"))
    outcome["assertions"][0]["target"] = "missing.value"
    errors = validate_model(model)
    assert any(e["rule"] == "V7" and "illegal_events" in e["path"] for e in errors)
    assert any(e["rule"] == "V8" and "illegal_events" in e["path"] for e in errors)
    assert any(e["rule"] == "V8" and "dom.passenger_count" in e["path"] for e in errors)
    assert any(e["rule"] == "V9" and e["path"].endswith(".target") for e in errors)


def test_baseline_diff_separates_review_from_content_and_ignores_origin():
    old = {
        "variables": [
            {"id": "var.x", "type": "int", "review": {"status": "draft"}, "origin": {"kind": "llm"}}
        ]
    }
    new = deepcopy(old)
    new["variables"][0]["origin"] = {"kind": "manual"}
    new["variables"][0]["review"]["status"] = "approved"
    assert baseline_diff(old, new) == {
        "added": [],
        "removed": [],
        "modified": [],
        "review_changed": ["var.x"],
    }
    new["variables"][0]["type"] = "decimal"
    assert baseline_diff(old, new)["modified"] == ["var.x"]
    assert baseline_diff(old, new)["review_changed"] == []
