from __future__ import annotations

import asyncio
import logging
import os
from contextlib import asynccontextmanager, suppress
from datetime import date, datetime, timedelta
from decimal import Decimal
from html import escape
from pathlib import Path
from threading import Lock
from typing import Annotated

from fastapi import FastAPI, Form, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel, model_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from trainlab.database import database, ensure_seeded, seed
from trainlab.domain import SHANGHAI, ControlledClock, SystemClock
from trainlab.lifecycle import expire, fee, payment_callback, request_refund, retry_refund
from trainlab.models import (
    LateRefund,
    Order,
    Passenger,
    Payment,
    RefundRequest,
    Seat,
    Ticket,
    TrainRun,
)
from trainlab.rules import RuleError
from trainlab.services import ResourceError, book, cancel, detail, search

ROOT = Path(__file__).parent

auto = Jinja2Templates(directory=str(ROOT / "templates"))
logger = logging.getLogger(__name__)


async def timeout_worker(engine, clock, request_lock: asyncio.Lock):
    """REQ-PAY-03：服务运行期间自动检查超时；业务时间仍只来自 Clock。"""
    while True:
        await asyncio.sleep(1)
        try:
            async with request_lock:
                await asyncio.to_thread(expire, engine, clock)
        except Exception:
            logger.exception("支付超时检查失败，将继续重试")


class Booking(BaseModel):
    account_id: int
    number: str
    travel_date: date
    origin: str
    destination: str
    seat_class: str
    passenger_ids: list[int]


class ClockChange(BaseModel):
    set_time: datetime | None = None
    advance_minutes: int | None = None

    @model_validator(mode="after")
    def exclusive(self):
        if (self.set_time is None) == (self.advance_minutes is None):
            raise ValueError("请提供 set_time 或 advance_minutes")
        return self


class Callback(BaseModel):
    serial: str
    order_id: int
    amount: Decimal


class FaultChange(BaseModel):
    faults: dict[str, bool]


class RefundResult(BaseModel):
    success: bool


def create_app(db_path: str | None = None, test_mode: bool | None = None) -> FastAPI:
    engine = database(db_path or os.environ.get("TRAINLAB_DB_PATH", "trainlab.sqlite3"))
    clock = ControlledClock(SystemClock())
    faults: set[str] = set()
    next_refund_result: list[bool] = []
    refund_lock = Lock()
    enabled = (os.environ.get("TRAINLAB_TEST_MODE") == "1") if test_mode is None else test_mode
    preserve_faults_on_reset = (
        enabled and os.environ.get("TRAINLAB_PRESERVE_FAULTS_ON_RESET") == "1"
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        ensure_seeded(engine, clock.now())
        request_lock = asyncio.Lock()
        app.state.request_lock = request_lock
        worker = asyncio.create_task(timeout_worker(engine, clock, request_lock))
        try:
            yield
        finally:
            worker.cancel()
            with suppress(asyncio.CancelledError):
                await worker
            engine.dispose()

    app = FastAPI(title="TrainLab", lifespan=lifespan)
    app.state.engine = engine
    app.state.clock = clock
    app.mount("/static", StaticFiles(directory=str(ROOT / "static")), name="static")

    @app.middleware("http")
    async def hide_test_routes(request: Request, call_next):
        if not enabled and request.url.path.startswith("/__test__/"):
            return JSONResponse(status_code=404, content={"detail": "Not Found"})
        if enabled:
            # 测试复位会重建表，须与后台超时检查及其他请求互斥。
            async with request.app.state.request_lock:
                expire(engine, clock)
                return await call_next(request)
        expire(engine, clock)
        return await call_next(request)

    @app.exception_handler(RuleError)
    async def rule_error(request: Request, exc: RuleError):
        return JSONResponse(status_code=422, content={"code": exc.code, "message": exc.message})

    @app.exception_handler(ResourceError)
    async def resource_error(request: Request, exc: ResourceError):
        return JSONResponse(
            status_code=exc.status_code, content={"code": exc.code, "message": exc.message}
        )

    @app.get("/api/trains")
    def trains(origin: str, destination: str, day: date):
        with Session(engine) as session:
            return search(session, clock, origin, destination, day)

    @app.post("/api/orders", status_code=201)
    def create_order(data: Booking):
        with Session(engine) as session:
            order_id = book(
                session,
                clock,
                data.account_id,
                data.number,
                data.travel_date,
                data.origin,
                data.destination,
                data.seat_class,
                data.passenger_ids,
                faults,
            )
            return detail(session, order_id)

    @app.get("/api/orders/{order_id}")
    def get_order(order_id: int):
        with Session(engine) as session:
            return detail(session, order_id)

    @app.post("/api/orders/{order_id}/cancel")
    def cancel_order(order_id: int):
        with Session(engine) as session:
            cancel(session, order_id)
            return detail(session, order_id)

    @app.post("/__test__/reset")
    def reset():
        if not enabled:
            raise HTTPException(status_code=404)
        seed(engine, clock.now())
        if not preserve_faults_on_reset:
            faults.clear()
        with refund_lock:
            next_refund_result.clear()
        return {"status": "ok"}

    @app.post("/__test__/clock")
    def set_clock(change: ClockChange):
        if not enabled:
            raise HTTPException(status_code=404)
        if change.set_time is not None:
            value = change.set_time
            clock.value = (
                value.replace(tzinfo=SHANGHAI)
                if value.tzinfo is None
                else value.astimezone(SHANGHAI)
            ).replace(second=0, microsecond=0)
        else:
            clock.value = clock.now() + timedelta(minutes=change.advance_minutes)
        expire(engine, clock)
        return {"now": clock.now().isoformat()}

    @app.get("/__test__/observations")
    def test_observations(order_id: int | None = None, ticket_id: int | None = None):
        """Expose test-mode state for independently measuring execution observations."""
        with Session(engine) as session:
            result = {}
            if order_id is not None:
                result["locked_seat_count"] = session.scalar(
                    select(func.count(Seat.id)).where(
                        Seat.order_id == order_id, Seat.status == "锁定"
                    )
                )
                result["sold_seat_count"] = session.scalar(
                    select(func.count(Seat.id)).where(
                        Seat.order_id == order_id, Seat.status == "已售"
                    )
                )
                refund_count, refund_amount = session.execute(
                    select(func.count(LateRefund.id), func.sum(LateRefund.amount))
                    .join(Payment, Payment.id == LateRefund.payment_id)
                    .where(Payment.order_id == order_id)
                ).one()
                result["late_refund_count"] = refund_count
                result["late_refund_amount"] = str(refund_amount or Decimal("0.00"))
            if ticket_id is not None:
                ticket = session.get(Ticket, ticket_id)
                if ticket is None:
                    raise HTTPException(status_code=404, detail="客票不存在")
                seat = session.get(Seat, ticket.seat_id)
                result["ticket_status"] = ticket.status
                result["seat_status"] = seat.status if seat else None
                result["refund_request_count"] = session.scalar(
                    select(func.count(RefundRequest.id)).where(RefundRequest.ticket_id == ticket_id)
                )
                result["original_seat_reclaimed"] = (
                    result["refund_request_count"] > 0
                    and seat.order_id == ticket.order_id
                    and seat.status != "可售"
                    if seat
                    else None
                )
            return result

    @app.post("/__test__/faults")
    def set_faults(change: FaultChange):
        if not enabled:
            raise HTTPException(status_code=404)
        if any(key not in {f"F-0{i}" for i in range(1, 7)} for key in change.faults):
            raise HTTPException(status_code=422, detail="未知故障开关")
        for key, value in change.faults.items():
            if value:
                faults.add(key)
            else:
                faults.discard(key)
        return {"enabled": sorted(faults)}

    @app.post("/__test__/payment-callback")
    def callback(data: Callback):
        if not enabled:
            raise HTTPException(status_code=404)
        with Session(engine) as session:
            return payment_callback(session, clock, data.serial, data.order_id, data.amount, faults)

    @app.post("/__test__/refund-result")
    def set_refund_result(data: RefundResult):
        if not enabled:
            raise HTTPException(status_code=404)
        with refund_lock:
            next_refund_result[:] = [data.success]
        return {"next_success": data.success}

    @app.post("/api/orders/{order_id}/pay")
    def pay(order_id: int):
        with Session(engine) as session:
            order = session.get(Order, order_id)
            if order is None:
                raise ResourceError("ORDER_NOT_FOUND", "订单不存在")
            amount = order.amount
        with Session(engine) as session:
            return payment_callback(session, clock, f"ui-{order_id}", order_id, amount, faults)

    @app.get("/api/tickets")
    def tickets(account_id: int = 1):
        with Session(engine) as session:
            items = session.scalars(
                select(Ticket).join(Order).where(Order.account_id == account_id)
            ).all()
            return [
                {
                    "id": x.id,
                    "order_id": x.order_id,
                    "passenger_id": x.passenger_id,
                    "status": x.status,
                    "price": str(x.price),
                }
                for x in items
            ]

    @app.post("/api/tickets/{ticket_id}/refund")
    def refund(ticket_id: int):
        with refund_lock:
            success = next_refund_result[0] if next_refund_result else True
            with Session(engine) as session:
                result = request_refund(session, clock, ticket_id, faults, success)
            next_refund_result.clear()
        return result

    @app.get("/api/refunds/{refund_id}")
    def get_refund(refund_id: int):
        with Session(engine) as session:
            item = session.get(RefundRequest, refund_id)
            if item is None:
                raise ResourceError("REFUND_NOT_FOUND", "退票申请不存在")
            return {
                "id": item.id,
                "ticket_id": item.ticket_id,
                "status": item.status,
                "fee": str(item.fee),
                "amount": str(item.amount),
            }

    @app.post("/api/refunds/{refund_id}/retry")
    def retry(refund_id: int):
        with refund_lock:
            success = next_refund_result[0] if next_refund_result else True
            with Session(engine) as session:
                result = retry_refund(session, refund_id, faults, success)
            next_refund_result.clear()
        return result

    @app.get("/pay/{order_id}", response_class=HTMLResponse)
    def payment_page(request: Request, order_id: int):
        with Session(engine) as session:
            order = detail(session, order_id)
        return auto.TemplateResponse(request=request, name="pay.html", context={"order": order})

    @app.post("/pages/pay/{order_id}", response_class=HTMLResponse)
    def page_pay(order_id: int):
        try:
            result = pay(order_id)
            order_status = "已支付" if result["result"] == "已支付" else "已取消"
            return HTMLResponse(
                f"支付结果：{escape(result['result'])} <a href='/tickets'>查看我的客票</a>"
                f'<span id="order-status" hx-swap-oob="true">{order_status}</span>'
            )
        except (RuleError, ResourceError) as exc:
            return HTMLResponse(
                f"{escape(exc.message)}（{escape(exc.code)}）",
                status_code=getattr(exc, "status_code", 422),
            )

    @app.get("/tickets", response_class=HTMLResponse)
    def ticket_page(request: Request):
        return auto.TemplateResponse(
            request=request, name="tickets.html", context={"tickets": tickets()}
        )

    @app.get("/tickets/{ticket_id}/refund", response_class=HTMLResponse)
    def refund_page(request: Request, ticket_id: int):
        with Session(engine) as session:
            ticket = session.get(Ticket, ticket_id)
            if ticket is None:
                raise ResourceError("TICKET_NOT_FOUND", "客票不存在")
            order = session.get(Order, ticket.order_id)
            run = session.get(TrainRun, order.run_id)
            rate, fee_amount = fee(
                ticket.price, run.departure, clock.now().replace(tzinfo=None), "F-04" in faults
            )
            return auto.TemplateResponse(
                request=request,
                name="refund.html",
                context={
                    "ticket": ticket,
                    "rate": rate * 100,
                    "fee": fee_amount,
                    "amount": ticket.price - fee_amount,
                },
            )

    @app.post("/pages/tickets/{ticket_id}/refund", response_class=HTMLResponse)
    def page_refund(ticket_id: int):
        try:
            result = refund(ticket_id)
            with Session(engine) as session:
                ticket_status = session.get(Ticket, ticket_id).status
            return HTMLResponse(
                f"退票申请 {result['id']}：{escape(str(result['status']))}，"
                f"手续费 {escape(result['fee'])} 元。 "
                f"<a href='/refunds/{result['id']}'>查看退票状态</a>"
                f'<span id="ticket-status" hx-swap-oob="true">{escape(ticket_status)}</span>'
            )
        except (RuleError, ResourceError) as exc:
            return HTMLResponse(
                f"{escape(exc.message)}（{escape(exc.code)}）",
                status_code=getattr(exc, "status_code", 422),
            )

    @app.get("/refunds/{refund_id}", response_class=HTMLResponse)
    def refund_status_page(request: Request, refund_id: int):
        return auto.TemplateResponse(
            request=request, name="refund_status.html", context={"refund": get_refund(refund_id)}
        )

    @app.post("/pages/refunds/{refund_id}/retry", response_class=HTMLResponse)
    def page_retry(refund_id: int):
        try:
            result = retry(refund_id)
            status = escape(str(result["status"]))
            return HTMLResponse(
                f'申请状态：{status}<span id="refund-status" hx-swap-oob="true">{status}</span>'
            )
        except ResourceError as exc:
            return HTMLResponse(
                f"{escape(exc.message)}（{escape(exc.code)}）", status_code=exc.status_code
            )

    @app.get("/", response_class=HTMLResponse)
    def home(request: Request):
        return auto.TemplateResponse(
            request=request, name="home.html", context={"today": clock.now().date().isoformat()}
        )

    @app.post("/pages/search", response_class=HTMLResponse)
    def page_search(
        request: Request,
        origin: Annotated[str, Form()],
        destination: Annotated[str, Form()],
        day: Annotated[date, Form()],
    ):
        with Session(engine) as session:
            try:
                results = search(session, clock, origin, destination, day)
                return auto.TemplateResponse(
                    request=request, name="results.html", context={"results": results}
                )
            except RuleError as exc:
                return HTMLResponse(f"{escape(exc.message)}（{escape(exc.code)}）", status_code=422)

    @app.get("/booking/{run_id}", response_class=HTMLResponse)
    def booking_page(request: Request, run_id: int):
        with Session(engine) as session:
            run = session.get(TrainRun, run_id)
            if run is None:
                raise ResourceError("RUN_NOT_FOUND", "运行车次不存在")
            passengers = list(
                session.scalars(
                    select(Passenger).where(Passenger.account_id == 1).order_by(Passenger.id)
                )
            )
        return auto.TemplateResponse(
            request=request, name="booking.html", context={"run": run, "passengers": passengers}
        )

    @app.post("/pages/orders", response_class=HTMLResponse)
    def page_order(
        request: Request,
        account_id: Annotated[int, Form()],
        number: Annotated[str, Form()],
        travel_date: Annotated[date, Form()],
        origin: Annotated[str, Form()],
        destination: Annotated[str, Form()],
        seat_class: Annotated[str, Form()],
        passenger_ids: Annotated[list[int] | None, Form()] = None,
    ):
        try:
            with Session(engine) as session:
                order_id = book(
                    session,
                    clock,
                    account_id,
                    number,
                    travel_date,
                    origin,
                    destination,
                    seat_class,
                    passenger_ids or [],
                    faults,
                )
                order = detail(session, order_id)
            return auto.TemplateResponse(
                request=request, name="order_fragment.html", context={"order": order}
            )
        except (RuleError, ResourceError) as exc:
            return HTMLResponse(
                f"{escape(exc.message)}（{escape(exc.code)}）",
                status_code=getattr(exc, "status_code", 422),
            )

    @app.get("/orders/{order_id}", response_class=HTMLResponse)
    def order_page(request: Request, order_id: int):
        with Session(engine) as session:
            order = detail(session, order_id)
        return auto.TemplateResponse(request=request, name="order.html", context={"order": order})

    return app


app = create_app()
