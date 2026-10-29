from __future__ import annotations

from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from trainlab.domain import OrderStatus, SeatStatus, TicketStatus
from trainlab.models import Order, OrderPassenger, Passenger, Seat, Ticket, TrainRun

CLASSES = ("二等座", "一等座", "商务座")
WEIGHTS = (7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2)
CHECKS = "10X98765432"


class RuleError(Exception):
    def __init__(self, code: str, message: str):
        self.code, self.message = code, message
        super().__init__(message)


def identity_valid(value: str) -> bool:
    """REQ-ORD-08: 18 位格式与校验码。"""
    return (
        len(value) == 18
        and value[:17].isascii()
        and value[:17].isdigit()
        and value[-1]
        == CHECKS[sum(int(c) * w for c, w in zip(value[:17], WEIGHTS, strict=True)) % 11]
    )


def query_rules(origin: str, destination: str, day: date, now: datetime) -> None:
    """REQ-QRY-01、REQ-QRY-02: 按编号检查查询条件。"""
    if origin == destination:
        raise RuleError("SAME_STATION", "出发站与到达站不能相同")
    if not 0 <= (day - now.date()).days <= 14:
        raise RuleError("DATE_OUT_OF_PRESALE", "乘车日期不在预售期内")


def booking_request_rules(
    ids: list[int],
    day: date,
    origin: str,
    destination: str,
    now: datetime,
    faults: set[str] | None = None,
) -> None:
    """REQ-ORD-01、02、03: 在资源查询之前按请求字段检查。"""
    faults = faults or set()
    if not 1 <= len(ids) <= (6 if "F-01" in faults else 5):
        raise RuleError("PASSENGER_COUNT_INVALID", "乘车人数必须为 1 至 5 人")
    if not 0 <= (day - now.date()).days <= (13 if "F-02" in faults else 14):
        raise RuleError("DATE_OUT_OF_PRESALE", "乘车日期不在预售期内")
    if origin == destination and "F-03" not in faults:
        raise RuleError("SAME_STATION", "出发站与到达站不能相同")


def booking_rules(
    session: Session,
    run: TrainRun,
    seat_class: str,
    ids: list[int],
    passengers: list[Passenger],
    now: datetime,
) -> list[Seat]:
    """REQ-ORD-04 至 REQ-ORD-10: 依次验证，并返回可锁定的席位。"""
    if now.replace(tzinfo=None) >= run.departure - timedelta(minutes=30):
        raise RuleError("SALES_CLOSED", "已停止售票")
    if seat_class not in CLASSES:
        raise RuleError("SEAT_CLASS_INVALID", "席别无效")
    if len(ids) != len(set(ids)):
        raise RuleError("DUPLICATE_PASSENGER", "乘车人不能重复")
    if any(not p.verified for p in passengers):
        raise RuleError("PASSENGER_NOT_VERIFIED", "乘车人未实名核验")
    if any(not identity_valid(p.identity) for p in passengers):
        raise RuleError("ID_INVALID", "乘车人证件号无效")
    pending = session.scalar(
        select(OrderPassenger.passenger_id)
        .join(Order, Order.id == OrderPassenger.order_id)
        .where(
            Order.run_id == run.id,
            Order.status == OrderStatus.PENDING,
            OrderPassenger.passenger_id.in_(ids),
        )
        .limit(1)
    )
    valid = session.scalar(
        select(Ticket.passenger_id)
        .join(Order, Order.id == Ticket.order_id)
        .where(
            Order.run_id == run.id,
            Ticket.status == TicketStatus.VALID,
            Ticket.passenger_id.in_(ids),
        )
        .limit(1)
    )
    if pending is not None or valid is not None:
        raise RuleError("DUPLICATE_TICKET", "乘车人已持票或有待支付订单")
    seats = list(
        session.scalars(
            select(Seat)
            .where(
                Seat.run_id == run.id,
                Seat.seat_class == seat_class,
                Seat.status == SeatStatus.AVAILABLE,
            )
            .order_by(Seat.id)
            .limit(len(ids))
        )
    )
    if len(seats) < len(ids):
        raise RuleError("SOLD_OUT", "余票不足")
    return seats
