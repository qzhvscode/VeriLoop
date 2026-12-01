from __future__ import annotations

import random
from datetime import datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import create_engine, inspect, select, text
from sqlalchemy.orm import Session

from trainlab.domain import SeatStatus
from trainlab.models import Account, Base, Passenger, Seat, TrainRun
from trainlab.rules import CHECKS, WEIGHTS


def database(path: str):
    return create_engine(f"sqlite:///{path}", connect_args={"check_same_thread": False})


def seed(engine, now: datetime) -> None:
    """按固定种子和可控时钟创建示例数据。"""
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    randomizer = random.Random(901)
    with Session(engine) as session, session.begin():
        session.add(Account(id=1, username="演示用户"))
        for index in range(1, 12):
            prefix = f"00000020000101{index:03d}"
            checksum = CHECKS[sum(int(c) * w for c, w in zip(prefix, WEIGHTS, strict=True)) % 11]
            identity = {
                8: prefix + ("0" if checksum != "0" else "1"),
                9: prefix,
                10: "A" + prefix[1:] + checksum,
                11: prefix + "A",
            }.get(index, prefix + checksum)
            session.add(
                Passenger(
                    id=index,
                    account_id=1,
                    name=f"示例乘车人{index}",
                    identity=identity,
                    verified=index != 7,
                )
            )
        for day_offset in range(15):
            day = now.date() + timedelta(days=day_offset)
            for number, origin, destination, departure, prices in (
                ("G7101", "南京南", "上海虹桥", time(8, 0), ("124.80", "135.00", "300.00")),
                ("G7102", "杭州东", "北京南", time(12, 30), ("125.00", "134.80", "600.00")),
                ("S5101", "南京南", "镇江南", time(18, 45), ("1.50", "24.50", "40.00")),
            ):
                run = TrainRun(
                    number=number,
                    travel_date=day,
                    origin=origin,
                    destination=destination,
                    departure=datetime.combine(day, departure),
                )
                session.add(run)
                session.flush()
                for cls, price in zip(("二等座", "一等座", "商务座"), prices, strict=True):
                    count = 2 if number == "G7101" and cls == "商务座" else 8
                    for n in range(count):
                        session.add(
                            Seat(
                                run_id=run.id,
                                seat_class=cls,
                                coach=randomizer.randint(1, 2),
                                number=f"{n + 1}A",
                                price=Decimal(price),
                                status=SeatStatus.AVAILABLE,
                            )
                        )


def ensure_seeded(engine, now: datetime) -> None:
    Base.metadata.create_all(engine)
    if "serial" not in {column["name"] for column in inspect(engine).get_columns("payments")}:
        with engine.begin() as connection:
            connection.execute(text("ALTER TABLE payments ADD COLUMN serial VARCHAR"))
            connection.execute(
                text("CREATE UNIQUE INDEX IF NOT EXISTS ix_payments_serial ON payments (serial)")
            )
    with Session(engine) as session:
        exists = session.scalar(select(Account.id).limit(1))
    if exists is None:
        seed(engine, now)
