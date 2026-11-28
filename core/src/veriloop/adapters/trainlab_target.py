"""Translate TrainLab preparation, requests and observations into execution data."""

from datetime import datetime
from decimal import Decimal, InvalidOperation
from typing import Any, Protocol

from veriloop.adapters.trainlab import (
    AdapterError,
    PassengerFixture,
    RefundFixture,
    Response,
    execute,
)
from veriloop.adapters.trainlab_fixtures import BOOKING_FIXTURE, DEPARTURE, FIXTURE_FARE, NOW
from veriloop.execution import PrepProblem
from veriloop.model.execution import Actual, Evidence, Prep, PrepStep
from veriloop.model.schema import TestCase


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
    def supports(constraint: str) -> bool:
        """Return whether there is a TrainLab fixture for this field domain."""
        return constraint in {"dom.passenger_count", "dom.refund_lead"}

    def reset(self) -> None:
        """Reset the isolated target or raise if it does not acknowledge the reset."""
        if self._client.post("/__test__/reset").status_code != 200:
            raise RuntimeError("靶场重置失败")

    def _step(
        self, prep: Prep, name: str, method: str, path: str, payload: dict | None = None
    ) -> Any:
        try:
            response = getattr(self._client, method)(
                path, **({"json": payload} if payload is not None else {})
            )
        except self._transport_error as exc:
            prep.steps.append(PrepStep(name=name, ok=False, detail="传输失败"))
            raise PrepProblem(name, "environment_error", "传输失败") from exc
        ok = 200 <= response.status_code < 300
        prep.steps.append(PrepStep(name=name, ok=ok, detail=f"HTTP {response.status_code}"))
        if not ok:
            kind = (
                "environment_error"
                if path.startswith("/__test__/") or response.status_code >= 500
                else "precondition_unmet"
            )
            raise PrepProblem(name, kind, f"HTTP {response.status_code}")
        try:
            return response.json()
        except ValueError as exc:
            raise PrepProblem(name, "environment_error", "响应不是 JSON") from exc

    def prepare(self, case: TestCase, prep: Prep) -> PassengerFixture | RefundFixture:
        """Reset the seeded target and prepare the fixture for the selected field domain."""
        if case.preconditions:
            raise PrepProblem("前置条件", "precondition_unmet", "无法建立声明的前置条件")
        clock = self._step(
            prep, "设置初始时钟", "post", "/__test__/clock", {"set_time": NOW.isoformat()}
        )
        if not isinstance(clock, dict) or clock.get("now") != NOW.isoformat():
            raise PrepProblem("设置初始时钟", "environment_error", "时钟响应不匹配")
        self._step(prep, "重置靶场", "post", "/__test__/reset")
        if case.constraint == "dom.passenger_count":
            prep.bindings["var.fare"] = str(FIXTURE_FARE)
            return BOOKING_FIXTURE
        payload = {
            "account_id": BOOKING_FIXTURE.account_id,
            "number": BOOKING_FIXTURE.number,
            "travel_date": BOOKING_FIXTURE.travel_date,
            "origin": BOOKING_FIXTURE.origin,
            "destination": BOOKING_FIXTURE.destination,
            "seat_class": BOOKING_FIXTURE.seat_class,
            "passenger_ids": [BOOKING_FIXTURE.passenger_ids[0]],
        }
        order = self._step(prep, "下单", "post", "/api/orders", payload)
        if not isinstance(order, dict) or not isinstance(order.get("id"), int):
            raise PrepProblem("下单", "precondition_unmet", "未获得订单")
        self._step(prep, "支付", "post", f"/api/orders/{order['id']}/pay")
        tickets = self._step(prep, "查询客票", "get", "/api/tickets")
        matching = (
            [x for x in tickets if x.get("order_id") == order["id"] and x.get("status") == "有效"]
            if isinstance(tickets, list)
            else []
        )
        if len(matching) != 1 or not isinstance(matching[0].get("id"), int):
            raise PrepProblem("查询客票", "precondition_unmet", "未获得唯一有效客票")
        price = matching[0].get("price")
        try:
            price_matches = isinstance(price, str) and Decimal(price) == FIXTURE_FARE
        except InvalidOperation:
            price_matches = False
        detail = f"基线票价 {FIXTURE_FARE} 元，实际客票价格 {price!r}"
        if not price_matches:
            raise PrepProblem("核对客票价格", "precondition_unmet", detail)
        prep.steps.append(PrepStep(name="核对客票价格", ok=True, detail=detail))
        prep.bindings["var.fare"] = str(FIXTURE_FARE)
        return RefundFixture(matching[0]["id"], DEPARTURE)

    def observe(
        self, case: TestCase, fixture: PassengerFixture | RefundFixture, prep: Prep
    ) -> Actual:
        """Run the prepared request and capture its actual result and evidence."""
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
