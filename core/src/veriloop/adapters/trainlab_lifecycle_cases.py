"""Public request mappings for TrainLab seat transitions and refund decision tables."""

from dataclasses import dataclass, replace
from datetime import datetime
from decimal import Decimal

from veriloop.adapters.trainlab import PassengerFixture
from veriloop.adapters.trainlab_domains import (
    Send,
    read_observations,
    seed_availability,
    seed_query,
)
from veriloop.adapters.trainlab_fixtures import (
    BOOKING_FIXTURE,
    G7101_SEATS,
    REFUND_TABLE_AFTER_DEPARTURE,
    REFUND_TABLE_DEFAULTS,
    REFUND_TABLE_LEADS,
    REFUND_TABLE_SEATS,
)
from veriloop.execution import PrepProblem
from veriloop.model.execution import Evidence
from veriloop.model.schema import TestCase

SEAT_UNREACHABLE = {
    ("可售", "支付成功"): "可售席位没有待支付订单，支付回执接口不能指定席位",
    ("可售", "订单取消或超时"): "可售席位没有关联订单，无法对该席位施加取消或超时",
    ("锁定", "下单锁定"): "订票接口自动选座，无法指定已锁定的席位",
    ("锁定", "退票受理"): "锁定席位尚未出票，退票接口没有可关联的客票",
    ("已售", "下单锁定"): "订票接口自动选座，无法指定已售席位",
}


@dataclass(frozen=True)
class SeatRequest:
    path: str
    payload: dict | None = None
    order_id: int | None = None
    ticket_id: int | None = None


@dataclass(frozen=True)
class RefundTableFixture:
    booking: PassengerFixture
    departure: datetime
    fare: Decimal
    lead: int
    ticket_valid: bool


def plan_refund_table(case: TestCase) -> RefundTableFixture:
    """Choose the §6.1 fixture from derivation.conditions."""
    supplied = case.derivation.get("conditions")
    if not isinstance(supplied, dict) or not supplied.keys() <= REFUND_TABLE_DEFAULTS.keys():
        raise PrepProblem("判定表条件", "precondition_unmet", "缺少条件映射或包含未知条件")
    conditions = REFUND_TABLE_DEFAULTS | supplied
    c1, c2, c3, c4, c5 = (conditions[key] for key in REFUND_TABLE_DEFAULTS)
    for number, value in (("C1", c1), ("C2", c2), ("C4", c4), ("C5", c5)):
        if value not in ("是", "否"):
            raise PrepProblem(
                "判定表条件", "precondition_unmet", f"{number} 无法构造取值 {value!r}"
            )
    if c3 not in REFUND_TABLE_LEADS:
        raise PrepProblem("判定表条件", "precondition_unmet", f"C3 无法构造取值 {c3!r}")
    if c2 == "是" and "C3" in supplied:
        raise PrepProblem("判定表条件", "precondition_unmet", "C2 已开车时 C3 不适用")
    seat = REFUND_TABLE_SEATS.get((c4, c5))
    if seat is None:
        raise PrepProblem("判定表票价", "precondition_unmet", "C4=否、C5=是没有可行票价")
    if c3 in {"24to48h", "lt24h"} and (c4, c5) != ("否", "否"):
        raise PrepProblem(
            "判定表票价", "precondition_unmet", f"{c3} 的 C4/C5 组合没有第 6.1 节映射"
        )
    if c3 == "ge192h" and "C4" in supplied:
        raise PrepProblem("判定表票价", "precondition_unmet", "免费档 C4 不适用")
    booking, departure, seat_class, fare = seat
    lead = REFUND_TABLE_AFTER_DEPARTURE if c2 == "是" else REFUND_TABLE_LEADS[c3]
    return RefundTableFixture(
        replace(booking, seat_class=seat_class), departure, fare, lead, c1 == "是"
    )


def observe_seat(request: SeatRequest, send: Send) -> tuple[Evidence, dict]:
    """Measure the one-seat fixture through order counts and public availability."""
    result = send("POST", request.path, request.payload)
    if result.status_code >= 300:
        return result, {}
    if request.ticket_id is not None:
        status = read_observations(send, {"ticket_id": request.ticket_id}).get("seat_status")
        return result, {"seat.status": status} if isinstance(status, str) else {}
    observed = {}
    order_id = request.order_id
    if order_id is None and isinstance(result.response, dict):
        order_id = result.response.get("id")
    if isinstance(order_id, int):
        counts = read_observations(send, {"order_id": order_id})
        locked, sold = counts.get("locked_seat_count"), counts.get("sold_seat_count")
        if (locked, sold) == (1, 0):
            observed["seat.status"] = "锁定"
        elif (locked, sold) == (0, 1):
            observed["seat.status"] = "已售"
        elif (locked, sold) == (0, 0):
            result_set = send("GET", "/api/trains", seed_query())
            available = seed_availability(result_set.response)
            seat_class = BOOKING_FIXTURE.seat_class
            if (
                result_set.status_code == 200
                and available.get(seat_class) == G7101_SEATS[seat_class]
            ):
                observed["seat.status"] = "可售"
    return result, observed
