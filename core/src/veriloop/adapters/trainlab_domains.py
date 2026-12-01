"""Build TrainLab field-domain requests and collect their public observations."""

from contextlib import suppress
from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation
from typing import Protocol

from veriloop.adapters.trainlab import PassengerFixture
from veriloop.adapters.trainlab_fixtures import (
    BOOKING_FIXTURE,
    DEPARTURE,
    G7101_FARES,
    G7101_SEATS,
    IDENTITY_INVALID_PASSENGERS,
    NOW,
    STATE_PASSENGER_IDS,
    UNVERIFIED_PASSENGER_ID,
)
from veriloop.execution import PrepProblem
from veriloop.model.execution import Evidence, Prep
from veriloop.model.schema import TestCase

QUERY_DOMAINS = {"dom.same_station": "var.same_station", "dom.presale_day": "var.presale_day"}
BOOKING_DOMAINS = {
    "dom.order_same_station": "var.order_same_station",
    "dom.order_presale_day": "var.order_presale_day",
    "dom.seat_class": "var.seat_class",
    "dom.passenger_unique": "var.passenger_unique",
    "dom.passenger_verified": "var.passenger_verified",
    "dom.identity_valid": "var.identity_valid",
    "dom.no_duplicate_ticket": "var.no_duplicate_ticket",
    "dom.seat_margin": "var.seat_margin",
    "dom.sales_lead": "var.sales_lead",
}
DOMAIN_INPUTS = {
    **QUERY_DOMAINS,
    **BOOKING_DOMAINS,
    "dom.payment_amount_diff": "var.payment_amount_diff",
    "dom.refund_eligible": "var.refund_eligible",
}


class Send(Protocol):
    def __call__(self, method: str, path: str, data: dict | None = None) -> Evidence: ...


class Step(Protocol):
    def __call__(self, name: str, method: str, path: str, payload: dict | None = None): ...


@dataclass(frozen=True)
class QueryFixture:
    params: dict


@dataclass(frozen=True)
class BookingRequest:
    payload: dict
    available_before: int | None = None


@dataclass(frozen=True)
class RefundRequest:
    ticket_id: int


type DomainFixture = QueryFixture | BookingRequest | RefundRequest


def _blocked(step: str, message: str) -> PrepProblem:
    return PrepProblem(step, "precondition_unmet", message)


def bind(case: TestCase, prep: Prep, values: dict[str, str]) -> None:
    """Add established, independently sourced bindings without replacing case inputs."""
    prep.bindings.update({key: value for key, value in values.items() if key not in case.inputs})


def input_value(case: TestCase) -> str:
    """Read the single declared field-domain input."""
    name = DOMAIN_INPUTS[case.constraint]
    if set(case.inputs) != {name}:
        raise _blocked("字段域输入", f"用例须只提供 {name}")
    return case.inputs[name]


def _integer(value: str) -> int:
    try:
        return int(value)
    except ValueError as exc:
        raise _blocked("字段域输入", f"须提供整数：{value!r}") from exc


def _violates(value: str) -> bool:
    if value not in {"符合", "违反"}:
        raise _blocked("字段域输入", f"未知的划分代表值：{value!r}")
    return value == "违反"


def set_case_clock(step: Step, when: datetime) -> None:
    """Set and verify the controlled clock without using it as a business response."""
    result = step("设置用例时钟", "post", "/__test__/clock", {"set_time": when.isoformat()})
    if not isinstance(result, dict) or result.get("now") != when.isoformat():
        raise PrepProblem("设置用例时钟", "environment_error", "时钟响应不匹配")


def _query(origin: str, destination: str, day: str) -> dict:
    return {"origin": origin, "destination": destination, "day": day}


def query_fixture(case: TestCase, value: str) -> QueryFixture:
    """Map query input to a route and date from the reset seed (REQ-QRY-01/02/03)."""
    seed = BOOKING_FIXTURE
    destination, day = seed.destination, seed.travel_date
    if case.constraint == "dom.same_station":
        if _violates(value):
            destination = seed.origin
    else:
        day = (NOW.date() + timedelta(days=_integer(value))).isoformat()
    return QueryFixture(_query(seed.origin, destination, day))


def booking_payload(passengers: tuple[int, ...], seed: PassengerFixture = BOOKING_FIXTURE) -> dict:
    """Build a booking request from a declared seed fixture."""
    return {
        "account_id": seed.account_id,
        "number": seed.number,
        "travel_date": seed.travel_date,
        "origin": seed.origin,
        "destination": seed.destination,
        "seat_class": seed.seat_class,
        "passenger_ids": list(passengers),
    }


def _matching_run(body, params: dict) -> dict | None:
    if not isinstance(body, list):
        return None
    return next(
        (
            row
            for row in body
            if isinstance(row, dict)
            and row.get("number") == BOOKING_FIXTURE.number
            and row.get("date") == params["day"]
            and row.get("origin") == params["origin"]
            and row.get("destination") == params["destination"]
        ),
        None,
    )


def seed_query() -> dict:
    """Return the public query for the selected G7101 seed run."""
    return _query(BOOKING_FIXTURE.origin, BOOKING_FIXTURE.destination, BOOKING_FIXTURE.travel_date)


def seed_availability(body) -> dict:
    """Read the availability represented by the public G7101 query response."""
    run = _matching_run(body, seed_query())
    availability = run.get("available") if run else None
    return availability if isinstance(availability, dict) else {}


def booking_fixture(case: TestCase, value: str, prep: Prep, step: Step) -> BookingRequest:
    """Prepare booking requests independently of the model's expected result."""
    payload = booking_payload(STATE_PASSENGER_IDS)
    passenger = STATE_PASSENGER_IDS[0]
    before = None
    match case.constraint:
        case "dom.order_same_station":
            if _violates(value):
                payload["destination"] = payload["origin"]
        case "dom.order_presale_day":
            payload["travel_date"] = (NOW.date() + timedelta(days=_integer(value))).isoformat()
        case "dom.seat_class":
            payload["seat_class"] = value
        case "dom.passenger_unique":
            if _violates(value):
                payload["passenger_ids"] = [passenger, passenger]
        case "dom.passenger_verified":
            if _violates(value):
                payload["passenger_ids"] = [UNVERIFIED_PASSENGER_ID]
        case "dom.identity_valid":
            if value in IDENTITY_INVALID_PASSENGERS:
                payload["passenger_ids"] = [IDENTITY_INVALID_PASSENGERS[value]]
            elif value != "18位格式和校验码正确":
                raise _blocked(
                    "证件号夹具",
                    f"种子数据没有「{value}」的乘车人，公开接口无法录入该证件号",
                )
        case "dom.no_duplicate_ticket":
            if _violates(value):
                pending = step("建立同车次待支付订单", "post", "/api/orders", payload)
                if not isinstance(pending, dict) or pending.get("status") != "待支付":
                    raise _blocked("建立同车次待支付订单", "未建立重复订票的前置订单")
        case "dom.sales_lead":
            set_case_clock(step, DEPARTURE - timedelta(minutes=_integer(value)))
        case "dom.seat_margin":
            # REQ-ORD-10：§8 G7101 商务座 2 席，使余量 2 - n 等于用例取值。
            payload["seat_class"] = "商务座"
            before = G7101_SEATS["商务座"]
            count = before - _integer(value)
            if not 1 <= count <= 5:
                raise _blocked("建立余票差夹具", f"商务座 2 席无法用有效乘车人数构造余量 {value}")
            payload["passenger_ids"] = list(BOOKING_FIXTURE.passenger_ids[:count])
            params = _query(payload["origin"], payload["destination"], payload["travel_date"])
            trains = step("核对种子余票", "get", "/api/trains", params)
            run = _matching_run(trains, params)
            counts = run.get("available") if run else None
            actual = counts.get("商务座") if isinstance(counts, dict) else None
            if actual != before:
                raise _blocked("核对种子余票", f"G7101 商务座基线余票 {before}，实际 {actual!r}")
    bindings = {"var.passenger_count": str(len(payload["passenger_ids"]))}
    fare = G7101_FARES.get(payload["seat_class"])
    if fare is not None:
        bindings["var.fare"] = str(fare)
    bind(case, prep, bindings)
    return BookingRequest(payload, before)


def amount_diff(value: str) -> Decimal:
    """Read the numeric payment difference supplied by the case."""
    try:
        difference = Decimal(value)
        if difference.is_finite() and difference == difference.quantize(Decimal("0.01")):
            return difference
    except InvalidOperation:
        pass
    raise _blocked("支付差额", f"须提供精确到分的有限金额：{value!r}")


def refund_fixture(ticket_id: int, step: Step, *, previously_refunded: bool) -> RefundRequest:
    """Prepare a valid or previously refunded ticket for REQ-RFD-01."""
    if previously_refunded:
        step("预先退票", "post", f"/api/tickets/{ticket_id}/refund")
        actual = step("核对已退票状态", "get", "/__test__/observations", {"ticket_id": ticket_id})
        if not isinstance(actual, dict) or actual.get("ticket_status") != "已退票":
            raise _blocked("核对已退票状态", "未建立已退票前置状态")
    return RefundRequest(ticket_id)


def read_observations(send: Send, params: dict) -> dict:
    """Read the test-mode observation payload and retain the call as evidence."""
    result = send("GET", "/__test__/observations", params)
    return (
        result.response if result.status_code == 200 and isinstance(result.response, dict) else {}
    )


def _observe_query(fixture: QueryFixture, send: Send) -> tuple[Evidence, dict]:
    params = fixture.params
    result = send("GET", "/api/trains", params)
    if result.status_code != 200 or not isinstance(result.response, list):
        return result, {}
    rows = result.response
    matching = [
        row
        for row in rows
        if isinstance(row, dict)
        and row.get("origin") == params["origin"]
        and row.get("destination") == params["destination"]
        and row.get("date") == params["day"]
    ]
    observed = {
        "query.nonmatching_count": str(len(rows) - len(matching)),
        # §8 has just one run for this seeded route and calendar day.
        "query.missing_matching_count": str(
            int(not any(row.get("number") == BOOKING_FIXTURE.number for row in matching))
        ),
    }
    differences = []
    for row in matching:
        available = row.get("available")
        if not isinstance(available, dict) or any(
            type(available.get(seat)) is not int for seat in G7101_SEATS
        ):
            return result, observed
        differences.extend(abs(available[seat] - count) for seat, count in G7101_SEATS.items())
    observed["query.available_seat_count_diff"] = str(sum(differences))
    return result, observed


def _observe_booking(fixture: BookingRequest, send: Send) -> tuple[Evidence, dict]:
    payload = fixture.payload
    result = send("POST", "/api/orders", payload)
    body = result.response if isinstance(result.response, dict) else {}
    observed = {f"order.{key}": str(body[key]) for key in ("status", "amount") if key in body}
    if "deadline" in body and "created_at" in body:
        try:
            delta = datetime.fromisoformat(body["deadline"]) - datetime.fromisoformat(
                body["created_at"]
            )
            observed["order.payment_window_minutes"] = str(int(delta.total_seconds() / 60))
        except (ValueError, TypeError):
            pass
    if isinstance(body.get("id"), int):
        locked = read_observations(send, {"order_id": body["id"]}).get("locked_seat_count")
        if type(locked) is int:
            observed["order.locked_seat_count_diff"] = str(locked - len(payload["passenger_ids"]))
    if fixture.available_before is not None:
        params = _query(payload["origin"], payload["destination"], payload["travel_date"])
        query = send("GET", "/api/trains", params)
        run = _matching_run(query.response, params) if query.status_code == 200 else None
        available = run.get("available") if run else None
        if isinstance(available, dict) and type(available.get(payload["seat_class"])) is int:
            # There are no prior orders before the request in this fixture and the clock is fixed.
            observed["order.new_locked_seat_count"] = str(
                fixture.available_before - available[payload["seat_class"]]
            )
    return result, observed


def _observe_refund(fixture: RefundRequest, send: Send) -> tuple[Evidence, dict]:
    params = {"ticket_id": fixture.ticket_id}
    before = read_observations(send, params)
    result = send("POST", f"/api/tickets/{fixture.ticket_id}/refund")
    after = read_observations(send, params)
    observed = {}
    for key, name in (("ticket_status", "ticket.status"), ("seat_status", "seat.status")):
        if key in after:
            observed[name] = None if after[key] is None else str(after[key])
    previous, current = before.get("refund_request_count"), after.get("refund_request_count")
    if type(previous) is int and type(current) is int:
        observed["refund.new_request_count"] = str(current - previous)
    if isinstance(result.response, dict):
        for key in ("fee", "amount"):
            if key in result.response:
                value = result.response[key]
                observed[f"refund.{key}"] = None if value is None else str(value)
        with suppress(KeyError, TypeError, InvalidOperation):
            observed["refund.amount_plus_fee"] = str(
                Decimal(result.response["amount"]) + Decimal(result.response["fee"])
            )
    return result, observed


def observe_domain(fixture: DomainFixture, send: Send) -> tuple[Evidence, dict]:
    """Send the prepared domain request and collect raw evidence and observations."""
    if isinstance(fixture, QueryFixture):
        return _observe_query(fixture, send)
    if isinstance(fixture, BookingRequest):
        return _observe_booking(fixture, send)
    return _observe_refund(fixture, send)
