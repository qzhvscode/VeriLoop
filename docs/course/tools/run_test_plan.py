"""测试驱动程序：执行《测试计划》（08b）中的白盒用例 WB 和黑盒用例 BB。

预期结果按 SPEC-003（判定）和 SPEC-010（自定义方法准入）手工写定，不取自程序运行结果；
本程序只调用被测函数、比对实际输出，并把结果写成 JSON 供填写测试记录。

    uv run python docs/course/tools/run_test_plan.py docs/course/dist/test_plan_result.json
"""

import json
import sys
from pathlib import Path

from veriloop.design.custom import admit
from veriloop.model.codec import load_yaml
from veriloop.model.execution import Actual, Prep, PrepFailure
from veriloop.model.schema import ConstraintModel
from veriloop.model.schema import TestCase as Case
from veriloop.oracle.judge import judge

MODEL_PATH = Path("core/tests/golden/trainlab/model.yaml")


def trainlab_model() -> ConstraintModel:
    return ConstraintModel.model_validate(load_yaml(MODEL_PATH.read_text(encoding="utf-8")))


# ---------------------------------------------------------------- 测试 1：判定函数 judge()

BOOKING = {
    "order.status": "待支付",
    "order.amount": "374.40",
    "order.payment_window_minutes": "15",
    "order.locked_seat_count_diff": "0",
}
FARE = {"var.fare": "124.80"}


def case(expected: str, requirements: tuple[str, ...] = ()) -> Case:
    return Case(
        id="TC-WB",
        method="ECP",
        constraint="dom.passenger_count",
        requirements=list(requirements),
        derivation={},
        derivation_key="wb",
        inputs={"var.passenger_count": "3"},
        preconditions=[],
        expected=expected,
        baseline="TL-B1",
    )


def ready(bindings: dict | None = None) -> Prep:
    return Prep(status="ready", bindings=bindings or {})


def failed(kind: str | None) -> Prep:
    failure = None if kind is None else PrepFailure(step="reset", kind=kind, message="前置失败")
    return Prep(status="failed", failure=failure)


def response(status: int, code: str | None = None, observed: dict | None = None) -> Actual:
    return Actual(transport="ok", http_status=status, error_code=code, observed=observed or {})


def bad_expression_model() -> ConstraintModel:
    """把 out.order_created 第 3 条断言改成白名单之外的函数 abs(15)。"""
    model = trainlab_model()
    outcome = next(item for item in model.outcomes if item.id == "out.order_created")
    outcome.assertions[2].expr = "abs(15)"
    return model


def white_box_cases(model: ConstraintModel) -> list[tuple]:
    no_window = {k: v for k, v in BOOKING.items() if k != "order.payment_window_minutes"}
    paid = {**BOOKING, "order.status": "已支付"}
    sold_out = response(422, "SOLD_OUT", {"order.new_locked_seat_count": "0"})
    created = "out.order_created"
    return [
        (
            "WB-01",
            case(created),
            model,
            ready(FARE),
            response(201, observed=BOOKING),
            (),
            "PASS/ALL_CHECKS_PASSED",
        ),
        (
            "WB-02",
            case(created),
            model,
            failed("precondition_unmet"),
            None,
            (),
            "BLOCKED/PREP_PRECONDITION",
        ),
        (
            "WB-03",
            case(created),
            model,
            ready(FARE),
            None,
            (),
            "ValueError/准备成功时必须提供执行结果",
        ),
        (
            "WB-04",
            case("out.not_defined"),
            model,
            ready(FARE),
            response(201, observed=BOOKING),
            (),
            "INCONCLUSIVE/NO_ORACLE",
        ),
        (
            "WB-05",
            case(created, ("REQ-ORD-01",)),
            model,
            ready(FARE),
            response(201, observed=BOOKING),
            ("REQ-ORD-01",),
            "INCONCLUSIVE/REQUIREMENT_UNCLEAR",
        ),
        (
            "WB-07",
            case(created),
            model,
            failed(None),
            None,
            (),
            "ValueError/准备失败时必须提供失败详情",
        ),
        (
            "WB-08",
            case(created),
            model,
            failed("environment_error"),
            None,
            (),
            "ERROR/PREP_ENVIRONMENT",
        ),
        (
            "WB-09",
            case(created),
            model,
            ready(FARE),
            Actual(transport="timeout"),
            (),
            "ERROR/TRANSPORT",
        ),
        (
            "WB-10",
            case("out.reject_req_ord_10"),
            model,
            ready(),
            sold_out,
            (),
            "PASS/ALL_CHECKS_PASSED",
        ),
        ("WB-11", case("out.accept"), model, ready(), response(200), (), "PASS/ALL_CHECKS_PASSED"),
        (
            "WB-12",
            case(created),
            model,
            ready(),
            response(201, observed=BOOKING),
            (),
            "ERROR/BINDING_MISSING",
        ),
        (
            "WB-13",
            case(created),
            model,
            ready(FARE),
            response(201, observed=paid),
            (),
            "FAIL/CHECK_FAILED",
        ),
        (
            "WB-16",
            case(created),
            bad_expression_model(),
            ready(FARE),
            response(201, observed=BOOKING),
            (),
            "INCONCLUSIVE/EXPR_INVALID",
        ),
        (
            "WB-17",
            case("out.reject_req_ord_01"),
            model,
            ready(),
            response(422, "WRONG_CODE"),
            (),
            "FAIL/CHECK_FAILED",
        ),
        (
            "WB-18",
            case(created),
            model,
            ready(FARE),
            response(201, observed=no_window),
            (),
            "ERROR/OBSERVATION_MISSING",
        ),
    ]


def run_white_box() -> list[dict]:
    rows = []
    for cid, c, model, prep, actual, unclear, want in white_box_cases(trainlab_model()):
        try:
            verdict = judge(c, model, prep, actual, frozenset(unclear))
            got, message = f"{verdict.verdict}/{verdict.reason}", verdict.message
        except ValueError as exc:
            got, message = f"ValueError/{exc}", ""
        rows.append({"id": cid, "want": want, "got": got, "ok": got == want, "message": message})
    return rows


# ---------------------------------------------------------------- 测试 2：自定义方法准入 admit()

ADMITTED = "通过"
SEAT_CLASS = {"key": "members", "name": "全成员", "strategy": "ecp_members"}
SEAT_CLASS["scope"] = ["dom.seat_class"]


def robust(**override) -> dict:
    definition = {
        "key": "rob_x",
        "name": "健壮边界",
        "strategy": "bva_robust",
        "params": {"distance": 3},
    }
    return definition | override


def with_cases(count: int) -> ConstraintModel:
    """dom.seat_class 的有效划分改为 1 + count 个成员，ecp_members 恰好生成 count 条用例。"""
    model = trainlab_model()
    domain = next(item for item in model.domains if item.id == "dom.seat_class")
    first = domain.partitions[0].members[0]
    domain.partitions[0].members = [first] + [f"席别{i:03d}" for i in range(1, count + 1)]
    return model


def without_tables() -> ConstraintModel:
    model = trainlab_model()
    model.decision_tables = []
    return model


def black_box_cases(model: ConstraintModel) -> list[tuple]:
    no_name = {k: v for k, v in robust().items() if k != "name"}
    pairwise = {"key": "pw", "name": "成对", "strategy": "dt_pairwise"}
    return [
        ("BB-01", robust(), model, ADMITTED),
        ("BB-02", pairwise | {"scope": ["dt.refund_fee"]}, model, ADMITTED),
        ("BB-03", SEAT_CLASS, model, ADMITTED),
        ("BB-04", robust(key="a"), model, "A1"),
        ("BB-05", robust(key="a" * 25), model, "A1"),
        ("BB-06", robust(key="1abc"), model, "A1"),
        ("BB-07", robust(key="_abc"), model, "A1"),
        ("BB-08", robust(key="Robust"), model, "A1"),
        ("BB-09", robust(key="rob-x"), model, "A1"),
        ("BB-10", robust(key="ecp"), model, "A1"),
        ("BB-11", robust(key=123), model, "A1"),
        ("BB-12", robust(name=""), model, "A1"),
        ("BB-13", robust(name="   "), model, "A1"),
        ("BB-14", no_name, model, "A1"),
        ("BB-15", robust(code="print(1)"), model, "A1"),
        ("BB-16", robust(strategy="random", params={}), model, "A2"),
        ("BB-17", robust(params={"d": 3}), model, "A2"),
        ("BB-18", robust(params={"distance": 1}), model, "A2"),
        ("BB-19", robust(params={"distance": 6}), model, "A2"),
        ("BB-20", robust(params={"distance": 2.5}), model, "A2"),
        ("BB-21", robust(params={"distance": "3"}), model, "A2"),
        ("BB-22", robust(params={"distance": True}), model, "A2"),
        ("BB-23", robust(scope=["dom.not_exist"]), model, "A3"),
        ("BB-24", robust(scope=["dt.refund_fee"]), model, "A3"),
        ("BB-25", pairwise, without_tables(), "A3"),
        ("BB-26", SEAT_CLASS, with_cases(0), "A8"),
        ("BB-27", SEAT_CLASS, with_cases(501), "A8"),
        ("BB-28", robust(key="ab"), model, ADMITTED),
        ("BB-29", robust(key="abc"), model, ADMITTED),
        ("BB-30", robust(key="a" * 23), model, ADMITTED),
        ("BB-31", robust(key="a" * 24), model, ADMITTED),
        ("BB-32", robust(params={"distance": 2}), model, ADMITTED),
        ("BB-33", robust(params={"distance": 4}), model, ADMITTED),
        ("BB-34", robust(params={"distance": 5}), model, ADMITTED),
        ("BB-35", SEAT_CLASS, with_cases(1), ADMITTED),
        ("BB-36", SEAT_CLASS, with_cases(2), ADMITTED),
        ("BB-37", SEAT_CLASS, with_cases(499), ADMITTED),
        ("BB-38", SEAT_CLASS, with_cases(500), ADMITTED),
    ]


def run_black_box() -> list[dict]:
    rows = []
    for cid, definition, model, want in black_box_cases(trainlab_model()):
        report = admit(definition, model, "TL-B1")
        failed_checks = [check.code for check in report.checks if not check.passed]
        got = ADMITTED if report.admitted else "、".join(failed_checks)
        rows.append(
            {
                "id": cid,
                "want": want,
                "got": got,
                "ok": got == want,
                "cases": len(report.cases),
                "message": next((c.detail for c in report.checks if not c.passed), ""),
            }
        )
    return rows


def main() -> int:
    result = {"white_box": run_white_box(), "black_box": run_black_box()}
    rows = [row for part in result.values() for row in part]
    for row in rows:
        mark = "通过  " if row["ok"] else "不通过"
        print(f"{mark} {row['id']}  预期 {row['want']}  实际 {row['got']}")
    passed = sum(row["ok"] for row in rows)
    print(f"共 {len(rows)} 条，通过 {passed} 条")
    if len(sys.argv) > 1:
        Path(sys.argv[1]).write_text(json.dumps(result, ensure_ascii=False, indent=1), "utf-8")
    return 0 if passed == len(rows) else 1


if __name__ == "__main__":
    sys.exit(main())
