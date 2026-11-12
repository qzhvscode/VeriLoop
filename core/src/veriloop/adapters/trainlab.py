"""TrainLab 接口适配：仅构造请求并记录证据，不实现结果判定。"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Protocol

from veriloop.model.schema import TestCase


class Response(Protocol):
    status_code: int
    text: str

    def json(self) -> Any: ...


class Transport(Protocol):
    def post(self, url: str, *, json: dict[str, Any]) -> Response: ...


@dataclass(frozen=True)
class Evidence:
    method: str
    path: str
    request: dict[str, Any]
    status_code: int
    response: Any


class AdapterError(ValueError):
    """输入、夹具或测试环境不能安全执行该用例。"""


@dataclass(frozen=True)
class PassengerFixture:
    account_id: int
    number: str
    travel_date: str
    origin: str
    destination: str
    seat_class: str
    passenger_ids: tuple[int, ...]
    now: datetime


@dataclass(frozen=True)
class RefundFixture:
    ticket_id: int
    departure: datetime


def _post(transport: Transport, path: str, payload: dict[str, Any]) -> Evidence:
    response = transport.post(path, json=payload)
    try:
        body = response.json()
    except ValueError:
        body = response.text
    return Evidence("POST", path, payload, response.status_code, body)


def _set_clock(transport: Transport, when: datetime) -> Evidence:
    if when.tzinfo is None or when.utcoffset() is None or when.second or when.microsecond:
        raise AdapterError("时间必须包含时区并精确到分钟")
    clock = _post(transport, "/__test__/clock", {"set_time": when.isoformat()})
    if clock.status_code != 200 or not isinstance(clock.response, dict):
        raise AdapterError("可控时钟设置失败，未执行业务请求")
    try:
        actual = datetime.fromisoformat(clock.response["now"])
    except (KeyError, ValueError, TypeError) as exc:
        raise AdapterError("可控时钟响应无效，未执行业务请求") from exc
    if actual.tzinfo is None or actual != when:
        raise AdapterError("可控时钟未设置到指定时刻，未执行业务请求")
    return clock


def execute(
    case: TestCase, fixture: PassengerFixture | RefundFixture, transport: Transport
) -> list[Evidence]:
    """执行两个字段域的单字段请求；返回原始证据，不判定结果。"""
    if case.preconditions:
        raise AdapterError("前置条件需由调用方建立和核验")
    variables = {"dom.passenger_count": "var.passenger_count", "dom.refund_lead": "var.refund_lead"}
    variable = variables.get(case.constraint)
    if variable is None or set(case.inputs) != {variable}:
        raise AdapterError("不支持的字段域或输入")
    try:
        raw = case.inputs[variable]
        if not raw or raw.strip() != raw or str(int(raw)) != raw:
            raise ValueError
        value = int(raw)
    except (TypeError, ValueError) as exc:
        raise AdapterError("该字段须为规范整数") from exc
    if variable == "var.passenger_count":
        if not isinstance(fixture, PassengerFixture) or value < 0:
            raise AdapterError("乘车人数夹具或输入无效")
        if value > len(fixture.passenger_ids) or len(set(fixture.passenger_ids[:value])) != value:
            raise AdapterError("夹具中的不同乘车人不足")
        payload = {
            "account_id": fixture.account_id,
            "number": fixture.number,
            "travel_date": fixture.travel_date,
            "origin": fixture.origin,
            "destination": fixture.destination,
            "seat_class": fixture.seat_class,
            "passenger_ids": list(fixture.passenger_ids[:value]),
        }
        return [_set_clock(transport, fixture.now), _post(transport, "/api/orders", payload)]
    if not isinstance(fixture, RefundFixture) or fixture.ticket_id <= 0:
        raise AdapterError("退票夹具无效")
    departure = fixture.departure
    if (
        departure.tzinfo is None
        or departure.utcoffset() is None
        or departure.second
        or departure.microsecond
    ):
        raise AdapterError("开车时间必须包含时区并精确到分钟")
    try:
        when = departure.astimezone(UTC) - timedelta(minutes=value)
    except OverflowError as exc:
        raise AdapterError("退票时间超出可表示范围") from exc
    clock = _set_clock(transport, when)
    return [clock, _post(transport, f"/api/tickets/{fixture.ticket_id}/refund", {})]
