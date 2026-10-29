from __future__ import annotations

import time
from datetime import datetime
from enum import StrEnum
from typing import Protocol
from zoneinfo import ZoneInfo

SHANGHAI = ZoneInfo("Asia/Shanghai")


class Clock(Protocol):
    def now(self) -> datetime: ...


class SystemClock:
    def now(self) -> datetime:
        return datetime.fromtimestamp(time.time(), SHANGHAI).replace(second=0, microsecond=0)


class ControlledClock:
    def __init__(self, clock: Clock):
        self.base = clock
        self.value: datetime | None = None

    def now(self) -> datetime:
        return self.value if self.value is not None else self.base.now()


class SeatStatus(StrEnum):
    AVAILABLE = "可售"
    LOCKED = "锁定"
    SOLD = "已售"


class OrderStatus(StrEnum):
    PENDING = "待支付"
    PAID = "已支付"
    CANCELLED = "已取消"


class TicketStatus(StrEnum):
    VALID = "有效"
    REFUNDED = "已退票"


class RefundStatus(StrEnum):
    PROCESSING = "退款处理中"
    SUCCEEDED = "退款成功"
    FAILED = "退款失败"
