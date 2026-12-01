"""TrainLab seed fixtures used by the deterministic adapter."""

from datetime import datetime
from decimal import Decimal
from zoneinfo import ZoneInfo

from veriloop.adapters.trainlab import PassengerFixture

SHANGHAI = ZoneInfo("Asia/Shanghai")
# 基线 §8「运行车次」：从重置当天起播种 15 天，固定重置日以复现时间边界。
NOW = datetime(2026, 11, 1, 0, 0, tzinfo=SHANGHAI)
# 基线 §8「运行车次」G7101：在播种期内选 11 月 13 日，08:00 发车。
DEPARTURE = datetime(2026, 11, 13, 8, 0, tzinfo=SHANGHAI)
# 基线 §8「运行车次」G7101 二等座：124.80 元，8 席。
FIXTURE_FARE = Decimal("124.80")

BOOKING_FIXTURE = PassengerFixture(
    account_id=1,  # 基线 §8「乘车人」所属的种子账户「演示用户」。
    number="G7101",  # 基线 §8「运行车次」G7101。
    travel_date=DEPARTURE.date().isoformat(),  # 基线 §8「运行车次」15 天播种期内。
    origin="南京南",  # 基线 §8「站点」「运行车次」G7101 区间。
    destination="上海虹桥",  # 基线 §8「站点」「运行车次」G7101 区间。
    seat_class="二等座",  # 基线 §8「运行车次」G7101 的 124.80 元席别。
    passenger_ids=(1, 2, 3, 4, 5, 6),  # 基线 §8「乘车人」1–6 均已实名。
    now=NOW,
)

# 基线 §8「乘车人」：选一名已实名且证件校验正确的种子乘车人建立状态。
STATE_PASSENGER_IDS = BOOKING_FIXTURE.passenger_ids[:1]

# 基线 §8「乘车人」：7 未实名，8～11 是 REQ-ORD-08 的四种错误夹具（CR-007）。
UNVERIFIED_PASSENGER_ID = 7
IDENTITY_INVALID_PASSENGERS = {
    "校验码错误": 8,
    "长度不是18位": 9,
    "前17位非数字": 10,
    "末位非数字或X": 11,
}
# 基线 §8「运行车次」G7101：初始余票和商务座票价用于查询与余票边界夹具。
G7101_SEATS = {"二等座": 8, "一等座": 8, "商务座": 2}
G7101_FARES = {"二等座": FIXTURE_FARE, "一等座": Decimal("135.00"), "商务座": Decimal("300.00")}

# SPEC-006 §6.1 默认条件与 dom.refund_lead 的 ECP 代表值。
REFUND_TABLE_DEFAULTS = {"C1": "是", "C2": "否", "C3": "48to192h", "C4": "否", "C5": "否"}
REFUND_TABLE_LEADS = {"ge192h": 11520, "48to192h": 7199, "24to48h": 2159, "lt24h": 720}
REFUND_TABLE_AFTER_DEPARTURE = -1  # SPEC-006 §6.1：C2=是时，开车后 1 分钟。

# 基线 §8「运行车次」S5101：南京南 → 镇江南，18:45，使用同一播种周期内的乘车日。
S5101_DEPARTURE = DEPARTURE.replace(hour=18, minute=45)
S5101_BOOKING_FIXTURE = PassengerFixture(
    account_id=BOOKING_FIXTURE.account_id,
    number="S5101",
    travel_date=S5101_DEPARTURE.date().isoformat(),
    origin=BOOKING_FIXTURE.origin,
    destination="镇江南",
    seat_class="二等座",
    passenger_ids=BOOKING_FIXTURE.passenger_ids,
    now=NOW,
)
# 基线 §8 票价表和 SPEC-006 §6.1 的 C4/C5 夹具。
REFUND_TABLE_SEATS = {
    ("否", "否"): (BOOKING_FIXTURE, DEPARTURE, "二等座", FIXTURE_FARE),
    ("是", "否"): (S5101_BOOKING_FIXTURE, S5101_DEPARTURE, "一等座", Decimal("24.50")),
    ("是", "是"): (S5101_BOOKING_FIXTURE, S5101_DEPARTURE, "二等座", Decimal("1.50")),
}
