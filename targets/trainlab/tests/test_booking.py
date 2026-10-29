from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from trainlab.app import create_app
from trainlab.domain import OrderStatus, SeatStatus, TicketStatus
from trainlab.models import Order, Passenger, Seat, Ticket, TrainRun


@pytest.fixture
def client(tmp_path):
    app = create_app(str(tmp_path / "test.db"), test_mode=True)
    with TestClient(app) as c:
        assert (
            c.post("/__test__/clock", json={"set_time": "2026-11-01T12:00:00+08:00"}).status_code
            == 200
        )
        assert c.post("/__test__/reset").status_code == 200
        yield c


def payload(ids=None, cls="二等座", run=1):
    return {
        "account_id": 1,
        "run_id": run,
        "seat_class": cls,
        "passenger_ids": [1] if ids is None else ids,
    }


def mutate(client, model, key, **values):
    with Session(client.app.state.engine) as session, session.begin():
        obj = session.get(model, key)
        for name, value in values.items():
            setattr(obj, name, value)


@pytest.mark.parametrize(
    ("day", "code"),
    [
        ("2026-10-31", "DATE_OUT_OF_PRESALE"),
        ("2026-11-01", None),
        ("2026-11-15", None),
        ("2026-11-16", "DATE_OUT_OF_PRESALE"),
    ],
)
def test_REQ_QRY_02_presale_boundaries(client, day, code):
    r = client.get(
        "/api/trains", params={"origin": "南京南", "destination": "上海虹桥", "day": day}
    )
    assert r.status_code == (422 if code else 200)
    if code:
        assert r.json()["code"] == code


def test_REQ_QRY_01_same_station_and_order(client):
    r = client.get(
        "/api/trains", params={"origin": "南京南", "destination": "南京南", "day": "2026-11-16"}
    )
    assert r.status_code == 422 and r.json()["code"] == "SAME_STATION"
    assert (
        client.get(
            "/api/trains",
            params={"origin": "南京南", "destination": "上海虹桥", "day": "2026-11-01"},
        ).status_code
        == 200
    )


def test_REQ_QRY_03_counts_available_only(client):
    r = client.get(
        "/api/trains", params={"origin": "南京南", "destination": "上海虹桥", "day": "2026-11-01"}
    )
    assert r.json()[0]["available"] == {"二等座": 8, "一等座": 8, "商务座": 2}
    assert client.post("/api/orders", json=payload()).status_code == 201
    r = client.get(
        "/api/trains", params={"origin": "南京南", "destination": "上海虹桥", "day": "2026-11-01"}
    )
    assert r.json()[0]["available"]["二等座"] == 7
    assert (
        client.get(
            "/api/trains", params={"origin": "南京南", "destination": "北京南", "day": "2026-11-01"}
        ).json()
        == []
    )


@pytest.mark.parametrize(
    ("ids", "code"),
    [
        ([], "PASSENGER_COUNT_INVALID"),
        ([1], None),
        ([1, 2, 3, 4, 5], None),
        ([1, 2, 3, 4, 5, 6], "PASSENGER_COUNT_INVALID"),
    ],
)
def test_REQ_ORD_01_count_boundaries(client, ids, code):
    r = client.post("/api/orders", json=payload(ids))
    assert r.status_code == (422 if code else 201)
    if code:
        assert r.json()["code"] == code


@pytest.mark.parametrize(
    ("offset", "code"),
    [(-1, "DATE_OUT_OF_PRESALE"), (0, None), (14, None), (15, "DATE_OUT_OF_PRESALE")],
)
def test_REQ_ORD_02_date_boundaries(client, offset, code):
    day = datetime(2026, 11, 1) + timedelta(days=offset)
    mutate(client, TrainRun, 1, travel_date=day.date(), departure=day.replace(hour=23, minute=59))
    r = client.post("/api/orders", json=payload())
    assert r.status_code == (422 if code else 201)
    if code:
        assert r.json()["code"] == code


def test_REQ_ORD_03_same_station(client):
    mutate(client, TrainRun, 1, destination="南京南")
    r = client.post("/api/orders", json=payload())
    assert r.status_code == 422 and r.json()["code"] == "SAME_STATION"


@pytest.mark.parametrize(("minutes", "expected"), [(30, 422), (31, 201)])
def test_REQ_ORD_04_sales_close_boundary(client, minutes, expected):
    mutate(client, TrainRun, 1, departure=datetime(2026, 11, 1, 12, 0) + timedelta(minutes=minutes))
    r = client.post("/api/orders", json=payload())
    assert r.status_code == expected
    if expected == 422:
        assert r.json()["code"] == "SALES_CLOSED"


def test_REQ_ORD_05_invalid_class(client):
    r = client.post("/api/orders", json=payload(cls="硬座"))
    assert r.status_code == 422 and r.json()["code"] == "SEAT_CLASS_INVALID"


def test_REQ_ORD_06_duplicate_passenger(client):
    r = client.post("/api/orders", json=payload([1, 1]))
    assert r.status_code == 422 and r.json()["code"] == "DUPLICATE_PASSENGER"


def test_REQ_ORD_07_unverified(client):
    r = client.post("/api/orders", json=payload([7]))
    assert r.status_code == 422 and r.json()["code"] == "PASSENGER_NOT_VERIFIED"


def test_REQ_ORD_08_identity_checksum(client):
    mutate(client, Passenger, 1, identity="000000200001010010")
    r = client.post("/api/orders", json=payload())
    assert r.status_code == 422 and r.json()["code"] == "ID_INVALID"


def test_REQ_ORD_09_pending_and_valid_ticket(client):
    assert client.post("/api/orders", json=payload()).status_code == 201
    r = client.post("/api/orders", json=payload())
    assert r.status_code == 422 and r.json()["code"] == "DUPLICATE_TICKET"
    with Session(client.app.state.engine) as s, s.begin():
        order = s.get(Order, 1)
        order.status = OrderStatus.PAID
        s.add(Ticket(order_id=1, passenger_id=1, seat_id=1, price=100, status=TicketStatus.VALID))
    r = client.post("/api/orders", json=payload())
    assert r.status_code == 422 and r.json()["code"] == "DUPLICATE_TICKET"


def test_REQ_ORD_10_sold_out_no_lock(client):
    r = client.post("/api/orders", json=payload([1, 2, 3], cls="商务座"))
    assert r.status_code == 422 and r.json()["code"] == "SOLD_OUT"
    with Session(client.app.state.engine) as s:
        seats = s.scalars(select(Seat).where(Seat.run_id == 1, Seat.seat_class == "商务座")).all()
        assert len(seats) == 2 and all(
            seat.status == SeatStatus.AVAILABLE and seat.order_id is None for seat in seats
        )


def test_REQ_ORD_11_deadline_amount_and_locks(client):
    r = client.post("/api/orders", json=payload([1, 2]))
    assert r.status_code == 201
    data = r.json()
    assert data["created_at"] == "2026-11-01T12:00:00" and data["deadline"] == "2026-11-01T12:15:00"
    assert data["amount"] == "200.00" and data["status"] == "待支付"
    with Session(client.app.state.engine) as s:
        seats = s.scalars(select(Seat).where(Seat.order_id == data["id"])).all()
        assert len(seats) == 2 and all(seat.status == SeatStatus.LOCKED for seat in seats)


def test_REQ_PAY_06_cancel_releases_and_rebook(client):
    first = client.post("/api/orders", json=payload()).json()
    assert client.post(f"/api/orders/{first['id']}/cancel").json()["status"] == "已取消"
    assert client.post("/api/orders", json=payload()).status_code == 201


def test_rule_priority(client):
    mutate(client, TrainRun, 1, destination="南京南")
    r = client.post("/api/orders", json=payload([], cls="错误"))
    assert r.status_code == 422 and r.json()["code"] == "PASSENGER_COUNT_INVALID"


def test_test_endpoints_closed_without_mode(tmp_path, monkeypatch):
    monkeypatch.delenv("TRAINLAB_TEST_MODE", raising=False)
    with TestClient(create_app(str(tmp_path / "prod.db"))) as c:
        assert c.post("/__test__/reset").status_code == 404
        assert c.post("/__test__/clock", json={"advance_minutes": 1}).status_code == 404


def test_concurrent_orders_do_not_oversell(client):
    def attempt(ids):
        return client.post("/api/orders", json=payload(ids, cls="商务座")).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(attempt, ([1, 2], [3, 4])))
    assert sorted(results) == [201, 422]
    with Session(client.app.state.engine) as s:
        seats = s.scalars(select(Seat).where(Seat.run_id == 1, Seat.seat_class == "商务座")).all()
        assert len(seats) == 2 and all(x.status == SeatStatus.LOCKED for x in seats)


def test_REQ_ORD_03_REQ_ORD_05_REQ_ORD_06_REQ_ORD_07_REQ_ORD_08_REQ_ORD_09_REQ_ORD_10_accept(
    client,
):
    response = client.post("/api/orders", json=payload([1, 2], cls="一等座"))
    assert response.status_code == 201


def test_test_clock_uses_shanghai_and_advances(client):
    response = client.post("/__test__/clock", json={"set_time": "2026-11-01T04:00:00Z"})
    assert response.json()["now"] == "2026-11-01T12:00:00+08:00"
    response = client.post("/__test__/clock", json={"advance_minutes": 31})
    assert response.json()["now"] == "2026-11-01T12:31:00+08:00"
    assert client.post("/api/orders", json=payload()).json()["deadline"] == "2026-11-01T12:46:00"


def test_pages_use_same_rejection_message(client):
    r = client.post(
        "/pages/search", data={"origin": "南京南", "destination": "南京南", "day": "2026-11-01"}
    )
    assert r.status_code == 422 and "出发站与到达站不能相同" in r.text
    assert "查询余票" in client.get("/").text
    assert "乘车人编号" in client.get("/booking/1").text
