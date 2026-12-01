"""Translate TrainLab preparation, requests and observations into execution data."""

from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation
from functools import partial
from typing import Any, Protocol

from veriloop.adapters.trainlab import (
    AdapterError,
    PassengerFixture,
    RefundFixture,
    Response,
    execute,
)
from veriloop.adapters.trainlab_domains import (
    BOOKING_DOMAINS,
    DOMAIN_INPUTS,
    QUERY_DOMAINS,
    DomainFixture,
    Send,
    amount_diff,
    bind,
    booking_fixture,
    booking_payload,
    input_value,
    observe_domain,
    query_fixture,
    refund_fixture,
    seed_availability,
    seed_query,
    set_case_clock,
)
from veriloop.adapters.trainlab_fixtures import (
    BOOKING_FIXTURE,
    DEPARTURE,
    FIXTURE_FARE,
    G7101_SEATS,
    NOW,
    STATE_PASSENGER_IDS,
)
from veriloop.adapters.trainlab_lifecycle_cases import (
    SEAT_UNREACHABLE,
    SeatRequest,
    observe_seat,
    plan_refund_table,
)
from veriloop.execution import PrepProblem
from veriloop.model.execution import Actual, Evidence, Prep, PrepStep
from veriloop.model.schema import TestCase

STATE_MACHINES = {"sm.order", "sm.refund_request", "sm.seat", "sm.ticket"}


@dataclass(frozen=True)
class OrderStateFixture:
    order_id: int
    state: str
    event: str
    first_payment: dict | None
    callback_difference: Decimal = Decimal("0")
    observe_rejection: bool = False


@dataclass(frozen=True)
class RefundStateFixture:
    ticket_id: int
    event: str
    refund_id: int | None


type Fixture = (
    PassengerFixture
    | RefundFixture
    | OrderStateFixture
    | RefundStateFixture
    | DomainFixture
    | SeatRequest
)


def _decimal(value: Any) -> Decimal | None:
    try:
        amount = Decimal(value) if isinstance(value, str) else None
    except InvalidOperation:
        return None
    return amount if amount is not None and amount.is_finite() else None


def _payment(order_id: int, difference: Decimal = Decimal("0")) -> dict[str, Any]:
    return {
        "serial": f"st-order-{order_id}",
        "order_id": order_id,
        "amount": str(FIXTURE_FARE * len(STATE_PASSENGER_IDS) + difference),
    }


class TrainLabClient(Protocol):
    def get(self, url: str, **kwargs: Any) -> Response: ...

    def post(self, url: str, **kwargs: Any) -> Response: ...


class _Transport:
    def __init__(self, client: TrainLabClient, prep: Prep, transport_error: type[Exception]):
        self.client, self.prep = client, prep
        self._transport_error = transport_error

    def post(self, url: str, *, json: dict[str, Any]) -> Response:
        if url == "/__test__/clock":
            try:
                response = self.client.post(url, json=json)
            except self._transport_error as exc:
                self.prep.steps.append(PrepStep(name="设置用例时钟", ok=False, detail="传输失败"))
                raise PrepProblem("设置用例时钟", "environment_error", "传输失败") from exc
            self.prep.steps.append(
                PrepStep(
                    name="设置用例时钟",
                    ok=response.status_code == 200,
                    detail=f"HTTP {response.status_code}",
                )
            )
            return response
        return self.client.post(url, json=json)


class TrainLabTarget:
    """Translate the injected HTTP client's responses and transport errors."""

    def __init__(
        self,
        client: TrainLabClient,
        *,
        transport_error: type[Exception],
        timeout_error: type[Exception],
    ):
        self._client = client
        self._transport_error = transport_error
        self._timeout_error = timeout_error

    @staticmethod
    def skip_reason(case: dict[str, Any]) -> str | None:
        """Describe unsupported cases before the runner creates execution records."""
        constraint = case["constraint"]
        if case["method"] == "DT":
            return None if constraint == "dt.refund_fee" else f"暂不支持判定表 {constraint}"
        if case["method"] == "ST":
            if constraint not in STATE_MACHINES:
                return f"暂不支持状态机 {constraint}"
            derivation = case["derivation"]
            if (
                constraint == "sm.order"
                and derivation.get("state") in {"已支付", "已取消"}
                and derivation.get("event") == "超时"
                and derivation.get("kind") == "illegal_event"
                and "refines" not in derivation
            ):
                return "时钟驱动的非法事件，模型预期待修订"
        elif (
            constraint not in {"dom.passenger_count", "dom.refund_lead"}
            and constraint not in DOMAIN_INPUTS
        ):
            return "暂不支持该字段域"
        return None

    def reset(self) -> None:
        """Reset the isolated target or raise if it does not acknowledge the reset."""
        if self._client.post("/__test__/reset").status_code != 200:
            raise RuntimeError("靶场重置失败")

    def _step(
        self, prep: Prep, name: str, method: str, path: str, payload: dict | None = None
    ) -> Any:
        try:
            response = getattr(self._client, method)(
                path, **({"params" if method == "get" else "json": payload} if payload else {})
            )
        except self._transport_error as exc:
            prep.steps.append(PrepStep(name=name, ok=False, detail="传输失败"))
            raise PrepProblem(name, "environment_error", "传输失败") from exc
        ok = 200 <= response.status_code < 300
        prep.steps.append(PrepStep(name=name, ok=ok, detail=f"HTTP {response.status_code}"))
        if not ok:
            business_callback = path == "/__test__/payment-callback" and response.status_code in {
                409,
                422,
            }
            kind = (
                "environment_error"
                if (path.startswith("/__test__/") and not business_callback)
                or response.status_code >= 500
                else "precondition_unmet"
            )
            raise PrepProblem(name, kind, f"HTTP {response.status_code}")
        try:
            return response.json()
        except ValueError as exc:
            raise PrepProblem(name, "environment_error", "响应不是 JSON") from exc

    def _initialize(self, prep: Prep) -> None:
        clock = self._step(
            prep, "设置初始时钟", "post", "/__test__/clock", {"set_time": NOW.isoformat()}
        )
        if not isinstance(clock, dict) or clock.get("now") != NOW.isoformat():
            raise PrepProblem("设置初始时钟", "environment_error", "时钟响应不匹配")
        self._step(prep, "重置靶场", "post", "/__test__/reset")

    def prepare(self, case: TestCase, prep: Prep) -> Fixture:
        """Reset the target and establish the field or state-machine fixture."""
        if case.method == "ST":
            return self._prepare_state(case, prep)
        if case.preconditions:
            raise PrepProblem("前置条件", "precondition_unmet", "无法建立声明的前置条件")
        if case.method == "DT":
            fixture = plan_refund_table(case)
            self._initialize(prep)
            ticket_id = self._paid_ticket(prep, fixture.booking, fixture.fare)
            step = partial(self._step, prep)
            request = refund_fixture(ticket_id, step, previously_refunded=not fixture.ticket_valid)
            set_case_clock(step, fixture.departure - timedelta(minutes=fixture.lead))
            bind(case, prep, {"var.refund_lead": str(fixture.lead)})
            return request
        self._initialize(prep)
        if case.constraint == "dom.passenger_count":
            prep.bindings["var.fare"] = str(FIXTURE_FARE)
            return BOOKING_FIXTURE
        if case.constraint in DOMAIN_INPUTS:
            value = input_value(case)
            step = partial(self._step, prep)
            if case.constraint in QUERY_DOMAINS:
                return query_fixture(case, value)
            if case.constraint in BOOKING_DOMAINS:
                return booking_fixture(case, value, prep, step)
            if case.constraint == "dom.payment_amount_diff":
                difference = amount_diff(value)
                order = self._book(prep, STATE_PASSENGER_IDS)
                amount = FIXTURE_FARE * len(STATE_PASSENGER_IDS)
                status, actual_amount = order.get("status"), order.get("amount")
                if status != "待支付" or _decimal(actual_amount) != amount:
                    raise PrepProblem(
                        "建立待支付订单",
                        "precondition_unmet",
                        f"夹具为待支付 {amount} 元，实际状态 {status!r}、金额 {actual_amount!r}",
                    )
                bind(case, prep, {"var.passenger_count": str(len(STATE_PASSENGER_IDS))})
                return OrderStateFixture(order["id"], "待支付", "支付回执", None, difference, True)
            if value not in {"符合", "违反"}:
                raise PrepProblem(
                    "字段域输入", "precondition_unmet", f"未知的划分代表值：{value!r}"
                )
            ticket_id = self._paid_ticket(prep, BOOKING_FIXTURE, FIXTURE_FARE)
            return refund_fixture(ticket_id, step, previously_refunded=value == "违反")
        order = self._book(prep, BOOKING_FIXTURE.passenger_ids[:1])
        self._step(prep, "支付", "post", f"/api/orders/{order['id']}/pay")
        return RefundFixture(self._valid_ticket(prep, order["id"]), DEPARTURE)

    def _book(
        self, prep: Prep, passengers: tuple[int, ...], booking: PassengerFixture = BOOKING_FIXTURE
    ) -> dict:
        payload = booking_payload(passengers, booking)
        order = self._step(prep, "下单", "post", "/api/orders", payload)
        if not isinstance(order, dict) or not isinstance(order.get("id"), int):
            raise PrepProblem("下单", "precondition_unmet", "未获得订单")
        return order

    def _paid_ticket(self, prep: Prep, booking: PassengerFixture, fare: Decimal) -> int:
        order = self._book(prep, booking.passenger_ids[:1], booking)
        self._step(prep, "支付", "post", f"/api/orders/{order['id']}/pay")
        return self._valid_ticket(prep, order["id"], fare)

    def _valid_ticket(self, prep: Prep, order_id: int, fare: Decimal = FIXTURE_FARE) -> int:
        tickets = self._step(prep, "查询客票", "get", "/api/tickets")
        matching = (
            [
                x
                for x in tickets
                if isinstance(x, dict)
                and x.get("order_id") == order_id
                and x.get("status") == "有效"
            ]
            if isinstance(tickets, list)
            else []
        )
        if len(matching) != 1 or not isinstance(matching[0].get("id"), int):
            raise PrepProblem("查询客票", "precondition_unmet", "未获得唯一有效客票")
        price = matching[0].get("price")
        detail = f"基线票价 {fare} 元，实际客票价格 {price!r}"
        if _decimal(price) != fare:
            raise PrepProblem("核对客票价格", "precondition_unmet", detail)
        prep.steps.append(PrepStep(name="核对客票价格", ok=True, detail=detail))
        prep.bindings["var.fare"] = str(fare)
        return matching[0]["id"]

    def _prepare_state(
        self, case: TestCase, prep: Prep
    ) -> OrderStateFixture | RefundStateFixture | DomainFixture | SeatRequest:
        state = case.derivation.get("state")
        event = case.derivation.get("event")
        step = "建立前置状态"
        if case.preconditions != [f"{case.constraint}: {state}"]:
            raise PrepProblem(step, "precondition_unmet", "前置状态声明与推导信息不一致")
        if case.constraint == "sm.ticket":
            if state not in {"有效", "已退票"} or event != "退票受理":
                raise PrepProblem(step, "precondition_unmet", "未定义该客票状态或事件的夹具")
            self._initialize(prep)
            ticket_id = self._paid_ticket(prep, BOOKING_FIXTURE, FIXTURE_FARE)
            return refund_fixture(
                ticket_id, partial(self._step, prep), previously_refunded=state == "已退票"
            )
        if case.constraint == "sm.seat":
            return self._prepare_seat(prep, state, event)
        if case.constraint == "sm.refund_request":
            if state == "退款处理中":
                raise PrepProblem(
                    step, "precondition_unmet", "退款处理中不可独立建立，提交或重试会立即处理结果"
                )
            if event in {"退款成功", "退款失败"}:
                raise PrepProblem(
                    "准备退款结果事件", "precondition_unmet", "公开接口无法单独施加退款结果"
                )
            if state == "新建" and event == "重试":
                raise PrepProblem(
                    step, "precondition_unmet", "新建状态尚无退票申请，无法对其施加重试事件"
                )
            if state not in {"新建", "退款成功", "退款失败"} or event not in {"提交", "重试"}:
                raise PrepProblem(step, "precondition_unmet", "未定义该退票申请状态或事件的夹具")
            return self._prepare_refund_state(prep, state, event)
        if (
            case.constraint != "sm.order"
            or state not in {"待支付", "已支付", "已取消"}
            or event not in {"支付回执", "超时", "用户取消"}
        ):
            raise PrepProblem(step, "precondition_unmet", "未定义该订单状态或事件的夹具")
        self._initialize(prep)
        order = self._book(prep, STATE_PASSENGER_IDS)
        order_path = f"/api/orders/{order['id']}"
        first_payment = None
        if state == "已支付":
            first_payment = self._step(
                prep,
                "发送首次支付回执",
                "post",
                "/__test__/payment-callback",
                _payment(order["id"]),
            )
            if not isinstance(first_payment, dict):
                raise PrepProblem("发送首次支付回执", "environment_error", "回执响应无效")
        elif state == "已取消":
            self._step(prep, "取消订单", "post", f"{order_path}/cancel")
        current = self._step(prep, "核对订单状态", "get", order_path)
        if not isinstance(current, dict) or current.get("status") != state:
            raise PrepProblem("核对订单状态", "precondition_unmet", f"无法建立订单状态「{state}」")
        prep.bindings["var.passenger_count"] = str(len(STATE_PASSENGER_IDS))
        return OrderStateFixture(order["id"], state, event, first_payment)

    def _prepare_seat(self, prep: Prep, state: str, event: str) -> SeatRequest:
        name = "建立席位前置状态"
        if reason := SEAT_UNREACHABLE.get((state, event)):
            raise PrepProblem(name, "precondition_unmet", reason)
        if state not in {"可售", "锁定", "已售"} or event not in {
            "下单锁定",
            "支付成功",
            "订单取消或超时",
            "退票受理",
        }:
            raise PrepProblem(name, "precondition_unmet", "未定义该席位状态或事件的夹具")
        self._initialize(prep)
        if event == "下单锁定":
            rows = self._step(prep, "核对车次余票", "get", "/api/trains", seed_query())
            seat_class = BOOKING_FIXTURE.seat_class
            if seed_availability(rows).get(seat_class) != G7101_SEATS[seat_class]:
                raise PrepProblem(name, "precondition_unmet", "未能核对种子车次的可售席位")
            return SeatRequest("/api/orders", booking_payload(STATE_PASSENGER_IDS))
        order_id = self._book(prep, STATE_PASSENGER_IDS)["id"]
        order_path = f"/api/orders/{order_id}"
        if state != "锁定":
            self._step(prep, "支付", "post", f"{order_path}/pay")
        if event == "退票受理":
            ticket_id = self._valid_ticket(prep, order_id)
            refund_fixture(
                ticket_id, partial(self._step, prep), previously_refunded=state == "可售"
            )
            seat = self._step(
                prep, "核对客票对应席位", "get", "/__test__/observations", {"ticket_id": ticket_id}
            )
            if not isinstance(seat, dict) or seat.get("seat_status") != state:
                raise PrepProblem(name, "precondition_unmet", f"未能核对席位状态「{state}」")
            return SeatRequest(f"/api/tickets/{ticket_id}/refund", ticket_id=ticket_id)
        elif event == "支付成功":
            # Use a new serial to exercise a new payment, distinct from replaying a receipt.
            request = SeatRequest("/__test__/payment-callback", _payment(order_id), order_id)
        else:
            request = SeatRequest(f"{order_path}/cancel", order_id=order_id)
        snapshot = self._step(
            prep, "核对席位状态", "get", "/__test__/observations", {"order_id": order_id}
        )
        expected = (1, 0) if state == "锁定" else (0, 1)
        if (
            not isinstance(snapshot, dict)
            or (snapshot.get("locked_seat_count"), snapshot.get("sold_seat_count")) != expected
        ):
            raise PrepProblem(name, "precondition_unmet", f"未能核对席位状态「{state}」")
        return request

    def _prepare_refund_state(self, prep: Prep, state: str, event: str) -> RefundStateFixture:
        self._initialize(prep)
        order = self._book(prep, STATE_PASSENGER_IDS)
        self._step(prep, "支付", "post", "/__test__/payment-callback", _payment(order["id"]))
        ticket_id = self._valid_ticket(prep, order["id"])
        if state == "新建":
            snapshot = self._step(
                prep, "核对新建状态", "get", "/__test__/observations", {"ticket_id": ticket_id}
            )
            if not isinstance(snapshot, dict) or snapshot.get("refund_request_count") != 0:
                raise PrepProblem(
                    "核对新建状态", "precondition_unmet", "客票已有退票申请或数量未知"
                )
            return RefundStateFixture(ticket_id, event, None)
        self._step(
            prep,
            "预设退款结果",
            "post",
            "/__test__/refund-result",
            {"success": state == "退款成功"},
        )
        refund = self._step(prep, "提交退票申请", "post", f"/api/tickets/{ticket_id}/refund")
        if not isinstance(refund, dict) or not isinstance(refund.get("id"), int):
            raise PrepProblem("提交退票申请", "precondition_unmet", "未获得退票申请")
        current = self._step(prep, "核对退款状态", "get", f"/api/refunds/{refund['id']}")
        if not isinstance(current, dict) or current.get("status") != state:
            raise PrepProblem("核对退款状态", "precondition_unmet", f"无法建立退款状态「{state}」")
        return RefundStateFixture(ticket_id, event, refund["id"])

    def _observe_new_fixture(
        self, fixture: OrderStateFixture | RefundStateFixture | DomainFixture | SeatRequest
    ) -> Actual:
        evidence: list[Evidence] = []

        def send(method: str, path: str, data: dict | None = None) -> Evidence:
            kwargs = {"params" if method == "GET" else "json": data} if data else {}
            response = getattr(self._client, method.lower())(path, **kwargs)
            try:
                body = response.json()
            except ValueError:
                body = response.text
            entry = Evidence(
                method=method,
                path=path,
                request=data or {},
                status_code=response.status_code,
                response=body,
            )
            evidence.append(entry)
            return entry

        try:
            if isinstance(fixture, OrderStateFixture):
                business, observed = self._observe_order_state(fixture, send)
            elif isinstance(fixture, RefundStateFixture):
                business, observed = self._observe_refund_state(fixture, send)
            elif isinstance(fixture, SeatRequest):
                business, observed = observe_seat(fixture, send)
            else:
                business, observed = observe_domain(fixture, send)
        except self._timeout_error:
            return Actual(transport="timeout", evidence=evidence)
        except (self._transport_error, AdapterError):
            return Actual(transport="error", evidence=evidence)
        return Actual(
            transport="ok",
            http_status=business.status_code,
            error_code=business.response.get("code")
            if isinstance(business.response, dict)
            else None,
            observed=observed,
            evidence=evidence,
        )

    def _observe_order_state(
        self, fixture: OrderStateFixture, send: Send
    ) -> tuple[Evidence, dict[str, str]]:
        order_id = fixture.order_id
        order_path = f"/api/orders/{order_id}"

        def snapshot() -> dict:
            entry = send("GET", "/__test__/observations", {"order_id": order_id})
            return (
                entry.response
                if entry.status_code == 200 and isinstance(entry.response, dict)
                else {}
            )

        def tickets() -> dict | None:
            entry = send("GET", "/api/tickets", {"account_id": BOOKING_FIXTURE.account_id})
            if entry.status_code != 200 or not isinstance(entry.response, list):
                return None
            return {
                item["id"]: item.get("status")
                for item in entry.response
                if isinstance(item, dict)
                and item.get("order_id") == order_id
                and isinstance(item.get("id"), int)
            }

        observed: dict[str, str] = {}
        if fixture.event == "支付回执":
            before = snapshot() if fixture.state == "已取消" else {}
            tickets_before = tickets()
            payment = _payment(order_id, fixture.callback_difference)
            business = send("POST", "/__test__/payment-callback", payment)
        elif fixture.event == "用户取消":
            business = send("POST", f"{order_path}/cancel")
        else:
            # REQ-ORD-11 / REQ-PAY-03：下单后第 16 分钟越过 15 分钟的支付截止。
            clock = send("POST", "/__test__/clock", {"advance_minutes": 16})
            expected_time = NOW + timedelta(minutes=16)
            if (
                clock.status_code != 200
                or not isinstance(clock.response, dict)
                or clock.response.get("now") != expected_time.isoformat()
            ):
                raise AdapterError("可控时钟未推进到指定时刻")
            # 超时没有业务响应，读取订单详情作为该事件的公开结果。
            business = send("GET", order_path)
            if business.status_code != 200:
                raise AdapterError("推进时钟后无法读取订单状态")
        if business.status_code >= 300:
            if fixture.observe_rejection:
                order = send("GET", order_path)
                if order.status_code == 200 and isinstance(order.response, dict):
                    status = order.response.get("status")
                    if isinstance(status, str):
                        observed["order.status"] = status
            return business, observed
        order = send("GET", order_path) if fixture.event == "支付回执" else business
        if (
            order.status_code == 200
            and isinstance(order.response, dict)
            and isinstance(order.response.get("status"), str)
        ):
            observed["order.status"] = order.response["status"]
        if fixture.event != "支付回执":
            locked = snapshot().get("locked_seat_count")
            if isinstance(locked, int):
                observed["order.locked_seat_count"] = str(locked)
            return business, observed
        tickets_after = tickets()
        if tickets_before is not None and tickets_after is not None:
            new_tickets = tickets_after.keys() - tickets_before.keys()
            observed["ticket.new_issued_count"] = str(len(new_tickets))
            observed["ticket.new_nonvalid_count"] = str(
                sum(tickets_after[key] != "有效" for key in new_tickets)
            )
        if fixture.state == "待支付":
            sold = snapshot().get("sold_seat_count")
            if isinstance(sold, int):
                observed["order.sold_seat_count_diff"] = str(sold - len(STATE_PASSENGER_IDS))
        elif fixture.state == "已取消":
            after = snapshot()
            refunds_before, refunds_after = (
                before.get("late_refund_count"),
                after.get("late_refund_count"),
            )
            if isinstance(refunds_before, int) and isinstance(refunds_after, int):
                observed["payment.new_full_refund_count"] = str(refunds_after - refunds_before)
            amount_before = _decimal(before.get("late_refund_amount"))
            amount_after = _decimal(after.get("late_refund_amount"))
            if amount_before is not None and amount_after is not None:
                observed["payment.full_refund_amount_diff"] = str(
                    amount_after - amount_before - Decimal(payment["amount"])
                )
        if fixture.first_payment is not None and isinstance(business.response, dict):
            first, repeated = fixture.first_payment, business.response
            observed["payment.response_difference_count"] = str(
                sum(
                    key not in first or key not in repeated or first[key] != repeated[key]
                    for key in first.keys() | repeated.keys()
                )
            )
        return business, observed

    def _observe_refund_state(
        self, fixture: RefundStateFixture, send: Send
    ) -> tuple[Evidence, dict[str, str | None]]:
        query = {"ticket_id": fixture.ticket_id}
        before = send("GET", "/__test__/observations", query)
        path = (
            f"/api/tickets/{fixture.ticket_id}/refund"
            if fixture.event == "提交"
            else f"/api/refunds/{fixture.refund_id}/retry"
        )
        business = send("POST", path)
        observed: dict[str, str | None] = {}
        if business.status_code >= 300:
            return business, observed
        after = send("GET", "/__test__/observations", query)
        if after.status_code == 200 and isinstance(after.response, dict):
            for key, target in (("ticket_status", "ticket.status"), ("seat_status", "seat.status")):
                value = after.response.get(key)
                if key in after.response and (value is None or isinstance(value, str)):
                    observed[target] = value
            reclaimed = after.response.get("original_seat_reclaimed")
            if before.status_code == 200 and isinstance(before.response, dict):
                previous = before.response.get("original_seat_reclaimed")
                if isinstance(previous, bool) and isinstance(reclaimed, bool):
                    observed["refund.original_seat_reclaimed_count"] = str(
                        int(reclaimed and not previous)
                    )
        if isinstance(business.response, dict):
            amount, fee = (
                _decimal(business.response.get("amount")),
                _decimal(business.response.get("fee")),
            )
            if amount is not None and fee is not None:
                observed["refund.amount_plus_fee"] = str(amount + fee)
        return business, observed

    def observe(self, case: TestCase, fixture: Fixture, prep: Prep) -> Actual:
        """Run the prepared request and capture its actual result and evidence."""
        if not isinstance(fixture, (PassengerFixture, RefundFixture)):
            return self._observe_new_fixture(fixture)
        observations_evidence = []

        def read_observation(params):
            try:
                response = self._client.get("/__test__/observations", params=params)
                body = response.json()
                observations_evidence.append(
                    Evidence(
                        method="GET",
                        path="/__test__/observations",
                        request=params,
                        status_code=response.status_code,
                        response=body,
                    )
                )
                return body if response.status_code == 200 and isinstance(body, dict) else {}
            except (self._transport_error, ValueError):
                return {}

        before = (
            read_observation({"ticket_id": fixture.ticket_id})
            if isinstance(fixture, RefundFixture)
            else {}
        )
        before_evidence_count = len(observations_evidence)
        transport = _Transport(self._client, prep, self._transport_error)
        try:
            evidence = execute(case, fixture, transport)
        except AdapterError as exc:
            kind = (
                "environment_error"
                if prep.steps and prep.steps[-1].name == "设置用例时钟"
                else "precondition_unmet"
            )
            if kind == "environment_error":
                prep.steps[-1].ok = False
                prep.steps[-1].detail = str(exc)
            raise PrepProblem("适配器准备", kind, str(exc)) from exc
        except self._timeout_error:
            return Actual(transport="timeout")
        except self._transport_error:
            return Actual(transport="error")
        else:
            business = evidence[-1]
            body = business.response if isinstance(business.response, dict) else {}
            observed = {}
            if case.constraint == "dom.passenger_count":
                for key in ("status", "amount"):
                    if key in body:
                        observed[f"order.{key}"] = None if body[key] is None else str(body[key])
                if "deadline" in body and "created_at" in body:
                    try:
                        delta = datetime.fromisoformat(body["deadline"]) - datetime.fromisoformat(
                            body["created_at"]
                        )
                        observed["order.payment_window_minutes"] = str(
                            int(delta.total_seconds() / 60)
                        )
                    except (ValueError, TypeError):
                        pass
                if isinstance(body.get("id"), int):
                    snapshot = read_observation({"order_id": body["id"]})
                    if isinstance(snapshot.get("locked_seat_count"), int):
                        observed["order.locked_seat_count_diff"] = str(
                            snapshot["locked_seat_count"] - int(case.inputs["var.passenger_count"])
                        )
            else:
                for key in ("fee", "amount"):
                    if key in body:
                        observed[f"refund.{key}"] = None if body[key] is None else str(body[key])
                after = read_observation({"ticket_id": fixture.ticket_id})
                for key, name in (
                    ("ticket_status", "ticket.status"),
                    ("seat_status", "seat.status"),
                ):
                    if key in after:
                        observed[name] = None if after[key] is None else str(after[key])
                if isinstance(before.get("refund_request_count"), int) and isinstance(
                    after.get("refund_request_count"), int
                ):
                    observed["refund.new_request_count"] = str(
                        after["refund_request_count"] - before["refund_request_count"]
                    )
            return Actual(
                transport="ok",
                http_status=business.status_code,
                error_code=body.get("code"),
                observed=observed,
                evidence=[
                    *observations_evidence[:before_evidence_count],
                    business,
                    *observations_evidence[before_evidence_count:],
                ],
            )
