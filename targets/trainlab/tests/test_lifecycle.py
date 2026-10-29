from __future__ import annotations

from datetime import datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from trainlab.app import create_app
from trainlab.lifecycle import fee, transition
from trainlab.services import ResourceError


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(str(tmp_path / "lab.db"), test_mode=True)) as c:
        assert (
            c.post("/__test__/clock", json={"set_time": "2026-11-01T00:00:00+08:00"}).status_code
            == 200
        )
        assert c.post("/__test__/reset").status_code == 200
        yield c


def book(c, number="G7101", cls="二等座", people=None, day="2026-11-05"):
    routes = {
        "G7101": ("南京南", "上海虹桥"),
        "G7102": ("杭州东", "北京南"),
        "S5101": ("南京南", "镇江南"),
    }
    origin, destination = routes[number]
    return c.post(
        "/api/orders",
        json={
            "account_id": 1,
            "number": number,
            "travel_date": day,
            "origin": origin,
            "destination": destination,
            "seat_class": cls,
            "passenger_ids": people or [1],
        },
    )


def paid(c, number="G7101", cls="二等座", day="2026-11-05"):
    order = book(c, number, cls, day=day).json()
    r = c.post(
        "/__test__/payment-callback",
        json={"serial": "serial1", "order_id": order["id"], "amount": order["amount"]},
    )
    assert r.status_code == 200, r.text
    return order, c.get("/api/tickets").json()[0]["id"]


@pytest.mark.parametrize(
    ("number", "cls", "hour", "expected"),
    [
        ("G7101", "二等座", "08:00", "6.00"),
        ("G7102", "二等座", "12:30", "6.50"),
        ("G7102", "一等座", "12:30", "6.50"),
        ("G7101", "一等座", "08:00", "7.00"),
        ("S5101", "一等座", "18:45", "2.00"),
        ("S5101", "商务座", "18:45", "2.00"),
        ("S5101", "二等座", "18:45", "1.50"),
    ],
)
def test_REQ_RFD_03_cr002_black_box_prices(client, number, cls, hour, expected):
    _, ticket = paid(client, number, cls)
    assert (
        client.post("/__test__/clock", json={"set_time": f"2026-11-02T{hour}:00+08:00"}).status_code
        == 200
    )
    r = client.post(f"/api/tickets/{ticket}/refund")
    assert r.status_code == 200 and r.json()["rate"] == "0.05" and r.json()["fee"] == expected


def test_REQ_ORD_08_cr002_invalid_seed_black_box(client):
    r = book(client, people=[8])
    assert r.status_code == 422 and r.json()["code"] == "ID_INVALID"


@pytest.mark.parametrize(
    ("minutes", "rate"),
    [(11520, "0"), (11519, "0.05"), (2880, "0.05"), (2879, "0.10"), (1440, "0.10"), (1439, "0.20")],
)
def test_REQ_RFD_02_minute_boundaries(minutes, rate):
    departure = datetime(2026, 11, 10, 12)
    actual, _ = fee(Decimal("100.00"), departure, departure - timedelta(minutes=minutes))
    assert actual == Decimal(rate)


@pytest.mark.parametrize(
    ("price", "expected"),
    [
        ("124.80", "6.00"),
        ("125.00", "6.50"),
        ("134.80", "6.50"),
        ("135.00", "7.00"),
        ("24.50", "2.00"),
        ("40.00", "2.00"),
        ("1.50", "1.50"),
    ],
)
def test_REQ_RFD_03_rounding_and_min_max(price, expected):
    d = datetime(2026, 11, 10, 12)
    _, amount = fee(Decimal(price), d, d - timedelta(hours=72))
    assert amount == Decimal(expected)


def test_REQ_PAY_01_02_04_amount_payment_and_idempotence(client):
    order = book(client).json()
    payload = {"serial": "s1", "order_id": order["id"], "amount": "0.01"}
    r = client.post("/__test__/payment-callback", json=payload)
    assert r.status_code == 422 and r.json()["code"] == "AMOUNT_MISMATCH"
    assert client.get(f"/api/orders/{order['id']}").json()["status"] == "待支付"
    payload["amount"] = order["amount"]
    first = client.post("/__test__/payment-callback", json=payload).json()
    assert first["result"] == "已支付" and len(client.get("/api/tickets").json()) == 1
    assert client.post("/__test__/payment-callback", json=payload).json() == first
    assert len(client.get("/api/tickets").json()) == 1


@pytest.mark.parametrize(("minutes", "expected"), [(15, "已支付"), (16, "迟到支付退款")])
def test_REQ_PAY_02_03_05_deadline(client, minutes, expected):
    order = book(client).json()
    client.post("/__test__/clock", json={"advance_minutes": minutes})
    result = client.post(
        "/__test__/payment-callback",
        json={"serial": "late", "order_id": order["id"], "amount": order["amount"]},
    ).json()
    assert result["result"] == expected
    state = client.get(f"/api/orders/{order['id']}").json()["status"]
    assert state == ("已支付" if minutes == 15 else "已取消")
    assert len(client.get("/api/tickets").json()) == (1 if minutes == 15 else 0)
    if minutes == 16:
        with client.app.state.engine.connect() as conn:
            count, amount = conn.exec_driver_sql(
                "SELECT count(*), sum(amount) FROM late_refunds"
            ).one()
            assert count == 1 and Decimal(str(amount)) == Decimal(order["amount"])


def test_REQ_RFD_01_04_05_06_refund_failed_retry(client):
    _, ticket = paid(client)
    refund = client.post(f"/api/tickets/{ticket}/refund").json()
    assert refund["status"] == "退款处理中"
    assert client.get("/api/tickets").json()[0]["status"] == "已退票"
    again = client.post(f"/api/tickets/{ticket}/refund")
    assert again.status_code == 422 and again.json()["code"] == "REFUND_NOT_ALLOWED"
    result = client.post(
        "/__test__/refund-result", json={"refund_id": refund["id"], "success": False}
    ).json()
    assert (
        result["status"] == "退款失败"
        and client.get("/api/tickets").json()[0]["status"] == "已退票"
    )
    assert client.post(f"/api/refunds/{refund['id']}/retry").json()["status"] == "退款处理中"
    assert (
        client.post(
            "/__test__/refund-result", json={"refund_id": refund["id"], "success": True}
        ).json()["status"]
        == "退款成功"
    )
    assert client.post(f"/api/refunds/{refund['id']}/retry").status_code == 409


def test_REQ_RFD_01_departure_boundary(client):
    _, ticket = paid(client)
    client.post("/__test__/clock", json={"set_time": "2026-11-05T08:00:00+08:00"})
    r = client.post(f"/api/tickets/{ticket}/refund")
    assert r.status_code == 422 and r.json()["code"] == "REFUND_NOT_ALLOWED"


def test_next_refund_result_setting(client):
    _, ticket = paid(client)
    client.post("/__test__/refund-result", json={"success": False})
    assert client.post(f"/api/tickets/{ticket}/refund").json()["status"] == "退款失败"


@pytest.mark.parametrize(
    ("kind", "state", "event", "expected"),
    [
        ("seat", "可售", "lock", "锁定"),
        ("seat", "锁定", "pay", "已售"),
        ("seat", "锁定", "cancel", "可售"),
        ("seat", "已售", "refund", "可售"),
        ("order", "待支付", "pay", "已支付"),
        ("order", "待支付", "cancel", "已取消"),
        ("order", "已取消", "late", "已取消"),
        ("order", "已支付", "duplicate", "已支付"),
        ("ticket", "有效", "refund", "已退票"),
        ("refund", "退款处理中", "success", "退款成功"),
        ("refund", "退款处理中", "failure", "退款失败"),
        ("refund", "退款失败", "retry", "退款处理中"),
    ],
)
def test_state_machine_transitions(kind, state, event, expected):
    obj = SimpleNamespace(status=state)
    transition(obj, kind, event)
    assert obj.status == expected


@pytest.mark.parametrize(
    ("kind", "state"),
    [("seat", "可售"), ("order", "待支付"), ("ticket", "已退票"), ("refund", "退款成功")],
)
def test_state_machine_illegal_events_leave_state(kind, state):
    obj = SimpleNamespace(status=state)
    with pytest.raises(ResourceError):
        transition(obj, kind, "illegal")
    assert obj.status == state


@pytest.mark.parametrize("enabled", [False, True])
@pytest.mark.parametrize("fault", ["F-01", "F-02", "F-03", "F-04", "F-05", "F-06"])
def test_fault_switch_off_on(client, fault, enabled):
    client.post("/__test__/faults", json={"faults": {fault: enabled}})
    if fault == "F-01":
        r = book(client, people=[1, 2, 3, 4, 5, 6])
        assert (r.status_code, r.json().get("code")) == (
            (201, None) if enabled else (422, "PASSENGER_COUNT_INVALID")
        )
    elif fault == "F-02":
        r = book(client, day="2026-11-15")
        assert (r.status_code, r.json().get("code")) == (
            (422, "DATE_OUT_OF_PRESALE") if enabled else (201, None)
        )
    elif fault == "F-03":
        data = book_payload_same_station()
        r = client.post("/api/orders", json=data)
        assert r.json()["code"] == ("RUN_NOT_FOUND" if enabled else "SAME_STATION")
    elif fault == "F-04":
        _, ticket = paid(client)
        client.post("/__test__/clock", json={"set_time": "2026-11-03T08:00:00+08:00"})
        result = client.post(f"/api/tickets/{ticket}/refund").json()
        assert result["rate"] == ("0.10" if enabled else "0.05")
    elif fault == "F-05":
        order, _ = paid(client)
        client.post(
            "/__test__/payment-callback",
            json={"serial": "serial1", "order_id": order["id"], "amount": order["amount"]},
        )
        assert len(client.get("/api/tickets").json()) == (2 if enabled else 1)
    else:
        _, ticket = paid(client)
        item = client.post(f"/api/tickets/{ticket}/refund").json()
        client.post("/__test__/refund-result", json={"refund_id": item["id"], "success": False})
        assert client.get("/api/tickets").json()[0]["status"] == ("有效" if enabled else "已退票")


def book_payload_same_station():
    return {
        "account_id": 1,
        "number": "G7101",
        "travel_date": "2026-11-05",
        "origin": "南京南",
        "destination": "南京南",
        "seat_class": "二等座",
        "passenger_ids": [1],
    }


def test_cr002_seed_table_and_synthetic_identities(client):
    from sqlalchemy import select
    from sqlalchemy.orm import Session

    from trainlab.models import Passenger, Seat, TrainRun
    from trainlab.rules import identity_valid

    expected = {
        "G7101": (
            "南京南",
            "上海虹桥",
            "08:00",
            [("二等座", "124.80", 8), ("一等座", "135.00", 8), ("商务座", "300.00", 2)],
        ),
        "G7102": (
            "杭州东",
            "北京南",
            "12:30",
            [("二等座", "125.00", 8), ("一等座", "134.80", 8), ("商务座", "600.00", 8)],
        ),
        "S5101": (
            "南京南",
            "镇江南",
            "18:45",
            [("二等座", "1.50", 8), ("一等座", "24.50", 8), ("商务座", "40.00", 8)],
        ),
    }
    with Session(client.app.state.engine) as session:
        runs = list(session.scalars(select(TrainRun)))
        assert len(runs) == 45
        for run in runs:
            origin, destination, hour, classes = expected[run.number]
            assert (run.origin, run.destination, run.departure.strftime("%H:%M")) == (
                origin,
                destination,
                hour,
            )
            for name, price, count in classes:
                seats = list(
                    session.scalars(
                        select(Seat).where(Seat.run_id == run.id, Seat.seat_class == name)
                    )
                )
                assert len(seats) == count and all(seat.price == Decimal(price) for seat in seats)
        passengers = list(session.scalars(select(Passenger).order_by(Passenger.id)))
        assert len(passengers) == 8
        assert all(p.verified and identity_valid(p.identity) for p in passengers[:6])
        assert not passengers[6].verified and identity_valid(passengers[6].identity)
        assert passengers[7].verified and not identity_valid(passengers[7].identity)


def test_pages_simulated_payment_and_refund(client):
    order = book(client).json()
    page = client.get(f"/pay/{order['id']}")
    assert page.status_code == 200 and "确认模拟支付" in page.text
    r = client.post(f"/pages/pay/{order['id']}")
    assert r.status_code == 200 and "已支付" in r.text
    tickets = client.get("/api/tickets").json()
    ticket_id = tickets[0]["id"]
    assert "申请退票" in client.get("/tickets").text
    assert "确认申请退票" in client.get(f"/tickets/{ticket_id}/refund").text
    r = client.post(f"/pages/tickets/{ticket_id}/refund")
    assert r.status_code == 200 and "退款处理中" in r.text
    assert "退款处理中" in client.get("/refunds/1").text
    assert (
        client.post("/__test__/refund-result", json={"refund_id": 1, "success": False}).status_code
        == 200
    )
    assert "重试退款" in client.get("/refunds/1").text
    assert "退款处理中" in client.post("/pages/refunds/1/retry").text


def test_REFUND_restores_seat_and_refund_failure_does_not_relock(client):
    _, ticket = paid(client)
    query = {"origin": "南京南", "destination": "上海虹桥", "day": "2026-11-05"}
    assert client.get("/api/trains", params=query).json()[0]["available"]["二等座"] == 7
    refund = client.post(f"/api/tickets/{ticket}/refund").json()
    assert client.get("/api/trains", params=query).json()[0]["available"]["二等座"] == 8
    client.post("/__test__/refund-result", json={"refund_id": refund["id"], "success": False})
    assert client.get("/api/trains", params=query).json()[0]["available"]["二等座"] == 8
    assert client.get("/api/tickets").json()[0]["status"] == "已退票"


def test_payment_refund_fault_support_hidden_in_normal_mode(tmp_path):
    with TestClient(create_app(str(tmp_path / "production.db"), test_mode=False)) as c:
        for path in ["/__test__/faults", "/__test__/payment-callback", "/__test__/refund-result"]:
            assert c.post(path, json={}).status_code == 404


def test_timeout_worker_uses_clock_without_real_wait(monkeypatch):
    import asyncio

    import trainlab.app as app_module

    async def exercise():
        checked = asyncio.Event()

        class Clock:
            def now(self):
                return datetime(2026, 11, 1, 0, 16)

        clock = Clock()

        async def immediate_sleep(_):
            return None

        async def fake_to_thread(fn, engine, passed_clock):
            assert fn is app_module.expire and passed_clock is clock
            assert passed_clock.now() == datetime(2026, 11, 1, 0, 16)
            checked.set()
            raise asyncio.CancelledError

        monkeypatch.setattr(app_module.asyncio, "sleep", immediate_sleep)
        monkeypatch.setattr(app_module.asyncio, "to_thread", fake_to_thread)
        with pytest.raises(asyncio.CancelledError):
            await app_module.timeout_worker(None, clock)
        assert checked.is_set()

    asyncio.run(exercise())
