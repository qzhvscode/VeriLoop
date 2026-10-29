from __future__ import annotations

from datetime import date, timedelta

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from trainlab.domain import Clock, OrderStatus, SeatStatus
from trainlab.models import Account, Order, OrderPassenger, Passenger, Seat, TrainRun
from trainlab.rules import booking_request_rules, booking_rules, query_rules


class ResourceError(Exception):
    def __init__(self, code: str, message: str, status_code: int = 404):
        self.code, self.message, self.status_code = code, message, status_code
        super().__init__(message)


def search(session: Session, clock: Clock, origin: str, destination: str, day: date) -> list[dict]:
    """REQ-QRY-01、02、03: 查询车次与可售席位数。"""
    query_rules(origin, destination, day, clock.now())
    runs = session.scalars(
        select(TrainRun).where(
            TrainRun.origin == origin,
            TrainRun.destination == destination,
            TrainRun.travel_date == day,
        )
    ).all()
    result = []
    for run in runs:
        counts = session.execute(
            select(Seat.seat_class, func.count(Seat.id))
            .where(Seat.run_id == run.id, Seat.status == SeatStatus.AVAILABLE)
            .group_by(Seat.seat_class)
        ).all()
        result.append(
            {
                "id": run.id,
                "number": run.number,
                "date": run.travel_date.isoformat(),
                "origin": run.origin,
                "destination": run.destination,
                "departure": run.departure.isoformat(),
                "available": {c: dict(counts).get(c, 0) for c in ("二等座", "一等座", "商务座")},
            }
        )
    return result


def book(
    session: Session,
    clock: Clock,
    account_id: int,
    number: str,
    travel_date: date,
    origin: str,
    destination: str,
    seat_class: str,
    ids: list[int],
    faults: set[str] | None = None,
) -> int:
    """REQ-ORD-01 至 11: 原子校验、锁座并创建待支付订单。"""
    session.execute(text("BEGIN IMMEDIATE"))
    now = clock.now()
    booking_request_rules(ids, travel_date, origin, destination, now, faults)
    run = session.scalar(
        select(TrainRun).where(
            TrainRun.number == number,
            TrainRun.travel_date == travel_date,
            TrainRun.origin == origin,
            TrainRun.destination == destination,
        )
    )
    if run is None:
        raise ResourceError("RUN_NOT_FOUND", "运行车次不存在")
    if session.get(Account, account_id) is None:
        raise ResourceError("ACCOUNT_NOT_FOUND", "账户不存在")
    passengers = list(
        session.scalars(
            select(Passenger).where(Passenger.id.in_(ids), Passenger.account_id == account_id)
        )
    )
    if len(passengers) != len(set(ids)):
        raise ResourceError("PASSENGER_NOT_FOUND", "乘车人不存在或不属于账户")
    seats = booking_rules(session, run, seat_class, ids, passengers, now)
    created = now.replace(tzinfo=None)
    order = Order(
        account_id=account_id,
        run_id=run.id,
        seat_class=seat_class,
        amount=sum(s.price for s in seats),
        created_at=created,
        deadline=created + timedelta(minutes=15),
        status=OrderStatus.PENDING,
    )
    session.add(order)
    session.flush()
    from trainlab.lifecycle import transition

    for passenger_id, seat in zip(ids, seats, strict=True):
        transition(seat, "seat", "lock")
        seat.order_id = order.id
        session.add(OrderPassenger(order_id=order.id, passenger_id=passenger_id, seat_id=seat.id))
    session.commit()
    return order.id


def detail(session: Session, order_id: int) -> dict:
    order = session.get(Order, order_id)
    if order is None:
        raise ResourceError("ORDER_NOT_FOUND", "订单不存在")
    ids = session.scalars(
        select(OrderPassenger.passenger_id)
        .where(OrderPassenger.order_id == order_id)
        .order_by(OrderPassenger.passenger_id)
    ).all()
    return {
        "id": order.id,
        "account_id": order.account_id,
        "run_id": order.run_id,
        "seat_class": order.seat_class,
        "passenger_ids": ids,
        "amount": str(order.amount),
        "created_at": order.created_at.isoformat(),
        "deadline": order.deadline.isoformat(),
        "status": order.status,
    }


def cancel(session: Session, order_id: int) -> None:
    """REQ-PAY-06: 取消待支付订单并恢复锁定席位。"""
    session.execute(text("BEGIN IMMEDIATE"))
    order = session.get(Order, order_id)
    if order is None:
        raise ResourceError("ORDER_NOT_FOUND", "订单不存在")
    if order.status != OrderStatus.PENDING:
        raise ResourceError("ORDER_NOT_CANCELLABLE", "仅待支付订单可以取消", 409)
    from trainlab.lifecycle import transition

    for seat in session.scalars(
        select(Seat).where(Seat.order_id == order.id, Seat.status == SeatStatus.LOCKED)
    ):
        transition(seat, "seat", "cancel")
        seat.order_id = None
    transition(order, "order", "cancel")
    session.commit()
