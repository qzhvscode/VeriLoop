from __future__ import annotations

import random
from datetime import datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import create_engine, select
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
        for index in range(1, 8):
            prefix = f"00000020000101{index:03d}"
            checksum = CHECKS[sum(int(c) * w for c, w in zip(prefix, WEIGHTS, strict=True)) % 11]
            session.add(
                Passenger(
                    id=index,
                    account_id=1,
                    name=f"示例乘车人{index}",
                    identity=prefix + checksum,
                    verified=index != 7,
                )
            )
        for day_offset in range(15):
            day = now.date() + timedelta(days=day_offset)
            for line, (origin, destination) in enumerate(
                (("南京南", "上海虹桥"), ("杭州东", "北京南"))
            ):
                run = TrainRun(
                    number=f"G{7101 + line}",
                    travel_date=day,
                    origin=origin,
                    destination=destination,
                    departure=datetime.combine(day, time(23, 59)),
                )
                session.add(run)
                session.flush()
                for cls, price in (
                    ("二等座", "100.00"),
                    ("一等座", "160.00"),
                    ("商务座", "300.00"),
                ):
                    count = 2 if line == 0 and cls == "商务座" else 8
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
    with Session(engine) as session:
        exists = session.scalar(select(Account.id).limit(1))
    if exists is None:
        seed(engine, now)
