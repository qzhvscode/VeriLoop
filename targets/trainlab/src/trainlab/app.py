from __future__ import annotations

import os
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta
from html import escape
from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, Form, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from trainlab.database import database, ensure_seeded, seed
from trainlab.domain import SHANGHAI, ControlledClock, SystemClock
from trainlab.models import Passenger, TrainRun
from trainlab.rules import RuleError
from trainlab.services import ResourceError, book, cancel, detail, search

ROOT = Path(__file__).parent

auto = Jinja2Templates(directory=str(ROOT / "templates"))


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


def create_app(db_path: str | None = None, test_mode: bool | None = None) -> FastAPI:
    engine = database(db_path or os.environ.get("TRAINLAB_DB_PATH", "trainlab.sqlite3"))
    clock = ControlledClock(SystemClock())
    enabled = (os.environ.get("TRAINLAB_TEST_MODE") == "1") if test_mode is None else test_mode

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        ensure_seeded(engine, clock.now())
        yield
        engine.dispose()

    app = FastAPI(title="TrainLab", lifespan=lifespan)
    app.state.engine = engine
    app.state.clock = clock
    app.mount("/static", StaticFiles(directory=str(ROOT / "static")), name="static")

    @app.middleware("http")
    async def hide_test_routes(request: Request, call_next):
        if not enabled and request.url.path.startswith("/__test__/"):
            return JSONResponse(status_code=404, content={"detail": "Not Found"})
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
        return {"now": clock.now().isoformat()}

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
