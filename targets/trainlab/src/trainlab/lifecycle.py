from __future__ import annotations

from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from trainlab.domain import OrderStatus, RefundStatus, SeatStatus, TicketStatus
from trainlab.models import (
    LateRefund,
    Order,
    OrderPassenger,
    Payment,
    RefundRequest,
    Seat,
    Ticket,
    TrainRun,
)
from trainlab.rules import RuleError
from trainlab.services import ResourceError

TRANSITIONS = {
    "seat": {
        ("可售", "lock"): "锁定",
        ("锁定", "pay"): "已售",
        ("锁定", "cancel"): "可售",
        ("已售", "refund"): "可售",
    },
    "order": {
        ("待支付", "pay"): "已支付",
        ("待支付", "cancel"): "已取消",
        ("已取消", "late"): "已取消",
        ("已支付", "duplicate"): "已支付",
    },
    "ticket": {("有效", "refund"): "已退票"},
    "refund": {
        ("退款处理中", "success"): "退款成功",
        ("退款处理中", "failure"): "退款失败",
        ("退款失败", "retry"): "退款处理中",
    },
}


def transition(entity, kind: str, event: str) -> None:
    """按基线第 6 节执行转换；非法事件不更改状态。"""
    next_state = TRANSITIONS[kind].get((entity.status, event))
    if next_state is None:
        raise ResourceError("INVALID_TRANSITION", "当前状态不允许该操作", 409)
    entity.status = next_state


def fee(
    price: Decimal, departure: datetime, requested: datetime, fault: bool = False
) -> tuple[Decimal, Decimal]:
    """REQ-RFD-02、03：按分钟精度计算费率和 0.5 元舍入手续费。"""
    minutes = Decimal(str((departure - requested).total_seconds())) / Decimal(60)
    if minutes >= 192 * 60:
        rate = Decimal("0")
    elif minutes >= 48 * 60 and not (fault and minutes == 48 * 60):
        rate = Decimal("0.05")
    elif minutes >= 24 * 60:
        rate = Decimal("0.10")
    else:
        rate = Decimal("0.20")
    rounded = (price * rate * 2).quantize(Decimal("1"), rounding=ROUND_HALF_UP) / 2
    amount = min(price, max(Decimal("2"), rounded)) if rate else Decimal("0")
    return rate, amount.quantize(Decimal("0.01"))


def expire_in_transaction(session: Session, now: datetime) -> None:
    """REQ-PAY-03：截止后取消并释放席位，等于截止时不超时。"""
    for order in session.scalars(
        select(Order).where(Order.status == OrderStatus.PENDING, Order.deadline < now)
    ):
        for seat in session.scalars(
            select(Seat).where(Seat.order_id == order.id, Seat.status == SeatStatus.LOCKED)
        ):
            transition(seat, "seat", "cancel")
            seat.order_id = None
        transition(order, "order", "cancel")


def expire(engine, clock) -> None:
    with Session(engine) as session:
        session.execute(text("BEGIN IMMEDIATE"))
        expire_in_transaction(session, clock.now().replace(tzinfo=None))
        session.commit()


def issue_tickets(session: Session, order: Order, fault: bool = False) -> list[int]:
    ids = []
    for link in session.scalars(select(OrderPassenger).where(OrderPassenger.order_id == order.id)):
        seat = session.get(Seat, link.seat_id)
        if not fault:
            transition(seat, "seat", "pay")
        ticket = Ticket(
            order_id=order.id,
            passenger_id=link.passenger_id,
            seat_id=seat.id,
            price=seat.price,
            status=TicketStatus.VALID,
        )
        session.add(ticket)
        session.flush()
        ids.append(ticket.id)
    return ids


def payment_callback(
    session: Session, clock, serial: str, order_id: int, amount: Decimal, faults: set[str]
) -> dict:
    """REQ-PAY-01～05：回执金额、截止时间、幂等与迟到退款。"""
    session.execute(text("BEGIN IMMEDIATE"))
    now = clock.now().replace(tzinfo=None)
    expire_in_transaction(session, now)
    existing = session.scalar(select(Payment).where(Payment.serial == serial))
    if existing:
        if "F-05" in faults and existing.result == "已支付":
            issue_tickets(session, session.get(Order, existing.order_id), fault=True)
        result = {
            "serial": existing.serial,
            "order_id": existing.order_id,
            "result": existing.result,
        }
        session.commit()
        return result
    order = session.get(Order, order_id)
    if order is None:
        raise ResourceError("ORDER_NOT_FOUND", "订单不存在")
    if amount != order.amount:
        session.commit()
        raise RuleError("AMOUNT_MISMATCH", "回执金额与订单金额不一致")
    if order.status == OrderStatus.PENDING:
        transition(order, "order", "pay")
        issue_tickets(session, order)
        result = "已支付"
    elif order.status == OrderStatus.CANCELLED:
        transition(order, "order", "late")
        result = "迟到支付退款"
    else:
        raise ResourceError("INVALID_TRANSITION", "订单已支付，不能处理新的支付流水", 409)
    payment = Payment(
        serial=serial, order_id=order.id, amount=amount, arrived_at=now, result=result
    )
    session.add(payment)
    session.flush()
    if result == "迟到支付退款":
        session.add(LateRefund(payment_id=payment.id, amount=amount))
    session.commit()
    return {"serial": serial, "order_id": order_id, "result": result}


def request_refund(session: Session, clock, ticket_id: int, faults: set[str]) -> dict:
    """REQ-RFD-01～04：判断可退条件、费用并原子受理。"""
    session.execute(text("BEGIN IMMEDIATE"))
    ticket = session.get(Ticket, ticket_id)
    if ticket is None:
        raise ResourceError("TICKET_NOT_FOUND", "客票不存在")
    order = session.get(Order, ticket.order_id)
    run = session.get(TrainRun, order.run_id)
    now = clock.now().replace(tzinfo=None)
    if ticket.status != TicketStatus.VALID or now >= run.departure:
        raise RuleError("REFUND_NOT_ALLOWED", "客票不可退或列车已开车")
    rate, amount = fee(ticket.price, run.departure, now, "F-04" in faults)
    transition(ticket, "ticket", "refund")
    seat = session.get(Seat, ticket.seat_id)
    transition(seat, "seat", "refund")
    seat.order_id = None
    item = RefundRequest(
        ticket_id=ticket.id,
        requested_at=now,
        fee=amount,
        amount=ticket.price - amount,
        status=RefundStatus.PROCESSING,
    )
    session.add(item)
    session.flush()
    result = {
        "id": item.id,
        "ticket_id": ticket.id,
        "status": item.status,
        "rate": str(rate),
        "fee": str(amount),
        "amount": str(item.amount),
    }
    session.commit()
    return result


def refund_result(session: Session, refund_id: int, success: bool, faults: set[str]) -> dict:
    """REQ-RFD-05：退款结果不改变已退客票及已释放的席位。"""
    session.execute(text("BEGIN IMMEDIATE"))
    item = session.get(RefundRequest, refund_id)
    if item is None:
        raise ResourceError("REFUND_NOT_FOUND", "退票申请不存在")
    transition(item, "refund", "success" if success else "failure")
    if not success and "F-06" in faults:
        session.get(Ticket, item.ticket_id).status = TicketStatus.VALID
    result = {
        "id": item.id,
        "ticket_id": item.ticket_id,
        "status": item.status,
        "fee": str(item.fee),
        "amount": str(item.amount),
    }
    session.commit()
    return result


def retry_refund(session: Session, refund_id: int) -> dict:
    """REQ-RFD-06：仅失败的申请可重新进入处理状态。"""
    session.execute(text("BEGIN IMMEDIATE"))
    item = session.get(RefundRequest, refund_id)
    if item is None:
        raise ResourceError("REFUND_NOT_FOUND", "退票申请不存在")
    transition(item, "refund", "retry")
    result = {"id": item.id, "status": item.status}
    session.commit()
    return result
