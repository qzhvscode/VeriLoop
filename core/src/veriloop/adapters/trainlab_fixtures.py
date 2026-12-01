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

# 基线 §8「乘车人」：7 未实名，8 校验码错误。其余格式错误没有种子乘车人。
UNVERIFIED_PASSENGER_ID = 7
INVALID_CHECKSUM_PASSENGER_ID = 8
# 基线 §8「运行车次」G7101：初始余票和商务座票价用于查询与余票边界夹具。
G7101_SEATS = {"二等座": 8, "一等座": 8, "商务座": 2}
G7101_FARES = {"二等座": FIXTURE_FARE, "一等座": Decimal("135.00"), "商务座": Decimal("300.00")}
