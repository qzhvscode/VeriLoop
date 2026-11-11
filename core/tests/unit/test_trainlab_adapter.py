from datetime import datetime
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from trainlab.app import create_app
from veriloop.adapters.trainlab import AdapterError, PassengerFixture, RefundFixture, execute
from veriloop.model.schema import TestCase as Case


def case(domain, variable, value):
    return Case(
        id="test",
        method="BVA",
        constraint=domain,
        requirements=[],
        derivation={},
        derivation_key="test",
        inputs={variable: str(value)},
        preconditions=[],
        expected="out.example",
        baseline="test",
    )


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(str(tmp_path / "lab.db"), test_mode=True)) as c:
        assert (
            c.post("/__test__/clock", json={"set_time": "2026-11-01T00:00:00+08:00"}).status_code
            == 200
        )
        assert c.post("/__test__/reset").status_code == 200
        yield c


def fixture():
    return PassengerFixture(
        1,
        "G7101",
        "2026-11-05",
        "南京南",
        "上海虹桥",
        "二等座",
        (1, 2, 3, 4, 5, 6),
        datetime(2026, 11, 1, tzinfo=ZoneInfo("Asia/Shanghai")),
    )


@pytest.mark.parametrize(("count", "status"), [(0, 422), (1, 201), (5, 201), (6, 422)])
def test_passenger_count_executes_against_trainlab(client, count, status):
    evidence = execute(case("dom.passenger_count", "var.passenger_count", count), fixture(), client)
    assert len(evidence) == 2 and evidence[1].status_code == status
    assert evidence[1].request["passenger_ids"] == list(range(1, count + 1))
    if status == 422:
        assert evidence[1].response["code"] == "PASSENGER_COUNT_INVALID"


@pytest.mark.parametrize(("minutes", "status"), [(2880, 200), (0, 422), (-1, 422)])
def test_refund_lead_uses_controlled_clock(client, minutes, status):
    booking = execute(case("dom.passenger_count", "var.passenger_count", 1), fixture(), client)[1]
    order = booking.response
    payment = client.post(
        "/__test__/payment-callback",
        json={"serial": "t13", "order_id": order["id"], "amount": order["amount"]},
    )
    assert payment.status_code == 200
    ticket = client.get("/api/tickets").json()[0]["id"]
    departure = datetime(2026, 11, 5, 8, tzinfo=ZoneInfo("Asia/Shanghai"))
    evidence = execute(
        case("dom.refund_lead", "var.refund_lead", minutes),
        RefundFixture(ticket, departure),
        client,
    )
    assert evidence[1].status_code == status
    if minutes == 2880:
        assert evidence[0].response["now"] == "2026-11-03T08:00:00+08:00"
        assert evidence[1].response["fee"] == "6.00"
    else:
        assert evidence[1].response["code"] == "REFUND_NOT_ALLOWED"


def test_unsupported_and_missing_fixture_do_not_send_requests(client):
    with pytest.raises(AdapterError, match="不足"):
        execute(case("dom.passenger_count", "var.passenger_count", 7), fixture(), client)
    with pytest.raises(AdapterError, match="时区"):
        execute(
            case("dom.refund_lead", "var.refund_lead", 1),
            RefundFixture(1, datetime(2026, 11, 5)),
            client,
        )


def test_failed_clock_never_sends_refund(tmp_path):
    with TestClient(create_app(str(tmp_path / "formal.db"), test_mode=False)) as client:
        paths = []

        class RecordingTransport:
            def post(self, url, *, json):
                paths.append(url)
                return client.post(url, json=json)

        departure = datetime(2026, 11, 5, 8, tzinfo=ZoneInfo("Asia/Shanghai"))
        with pytest.raises(AdapterError, match="时钟设置失败"):
            execute(
                case("dom.refund_lead", "var.refund_lead", 1),
                RefundFixture(1, departure),
                RecordingTransport(),
            )
        assert paths == ["/__test__/clock"]
        paths.clear()
        with pytest.raises(AdapterError, match="时钟设置失败"):
            execute(
                case("dom.passenger_count", "var.passenger_count", 1),
                fixture(),
                RecordingTransport(),
            )
        assert paths == ["/__test__/clock"]


def test_refund_lead_is_elapsed_minutes_across_daylight_saving():
    class FakeResponse:
        status_code = 200
        text = ""

        def __init__(self, body):
            self.body = body

        def json(self):
            return self.body

    class FakeTransport:
        def post(self, url, *, json):
            if url == "/__test__/clock":
                return FakeResponse({"now": json["set_time"]})
            return FakeResponse({})

    departure = datetime(2026, 3, 8, 3, 30, tzinfo=ZoneInfo("America/Los_Angeles"))
    evidence = execute(
        case("dom.refund_lead", "var.refund_lead", 60),
        RefundFixture(1, departure),
        FakeTransport(),
    )
    assert evidence[0].request["set_time"] == "2026-03-08T09:30:00+00:00"
