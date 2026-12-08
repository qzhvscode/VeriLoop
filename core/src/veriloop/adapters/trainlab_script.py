"""TrainLab 的接口脚本白名单、可引用夹具和接口说明（SPEC-009 第 2.1、3、4 节）。

接口说明会进入编译提示词，因此这里**不列出** `/__test__/faults`，也不描述任何故障开关。
"""

from datetime import timedelta

from veriloop.adapters.trainlab_fixtures import (
    BOOKING_FIXTURE,
    DEPARTURE,
    FIXTURE_FARE,
    NOW,
    REFUND_TABLE_DEFAULTS,
    REFUND_TABLE_LEADS,
    S5101_BOOKING_FIXTURE,
    S5101_DEPARTURE,
    STATE_PASSENGER_IDS,
)
from veriloop.execution.script import FixtureValue, Route

# SPEC-009 S2：TrainLab 业务接口 + 五个允许的测试接口。`/__test__/faults` 不在其中。
ROUTES: tuple[Route, ...] = (
    Route("GET", "/api/trains"),
    Route("POST", "/api/orders"),
    Route("GET", "/api/orders/{order_id}"),
    Route("POST", "/api/orders/{order_id}/cancel"),
    Route("POST", "/api/orders/{order_id}/pay"),
    Route("GET", "/api/tickets"),
    Route("POST", "/api/tickets/{ticket_id}/refund"),
    Route("GET", "/api/refunds/{refund_id}"),
    Route("POST", "/api/refunds/{refund_id}/retry"),
    Route("POST", "/__test__/reset"),
    Route("POST", "/__test__/clock"),
    Route("GET", "/__test__/observations"),
    Route("POST", "/__test__/payment-callback"),
    Route("POST", "/__test__/refund-result"),
)

# SPEC-009 第 2.1 节：每个可引用的夹具注明业务规则基线的出处。
FIXTURES: dict[str, FixtureValue] = {
    "now": FixtureValue(
        NOW.isoformat(), "重置时刻，基线 §8「运行车次」从该日起播种 15 天（Asia/Shanghai）"
    ),
    "account_id": FixtureValue(
        BOOKING_FIXTURE.account_id, "种子账户「演示用户」，基线 §8「乘车人」"
    ),
    "passenger_ids": FixtureValue(
        list(BOOKING_FIXTURE.passenger_ids), "已实名的种子乘车人 1～6，基线 §8「乘车人」"
    ),
    "passenger_id": FixtureValue(
        STATE_PASSENGER_IDS[0], "一名已实名、证件正确的种子乘车人，基线 §8「乘车人」"
    ),
    "number": FixtureValue(BOOKING_FIXTURE.number, "车次 G7101，基线 §8「运行车次」"),
    "travel_date": FixtureValue(BOOKING_FIXTURE.travel_date, "G7101 乘车日，基线 §8「运行车次」"),
    "origin": FixtureValue(BOOKING_FIXTURE.origin, "G7101 出发站，基线 §8「站点」"),
    "destination": FixtureValue(BOOKING_FIXTURE.destination, "G7101 到达站，基线 §8「站点」"),
    "seat_class": FixtureValue(BOOKING_FIXTURE.seat_class, "G7101 二等座，基线 §8「运行车次」"),
    "departure": FixtureValue(DEPARTURE.isoformat(), "G7101 开车时刻，基线 §8「运行车次」"),
    "refund_table_repeat_at": FixtureValue(
        (
            DEPARTURE - timedelta(minutes=REFUND_TABLE_LEADS[REFUND_TABLE_DEFAULTS["C3"]])
        ).isoformat(),
        "SPEC-006 §6.1 C1=否的 G7101 重复退票申请时刻，开车时刻来自业务规则基线 §8",
    ),
    "fare": FixtureValue(
        str(FIXTURE_FARE), "G7101 二等座票价，基线 §8「运行车次」", variable="var.fare"
    ),
    "s5101_number": FixtureValue(S5101_BOOKING_FIXTURE.number, "车次 S5101，基线 §8「运行车次」"),
    "s5101_travel_date": FixtureValue(
        S5101_BOOKING_FIXTURE.travel_date, "S5101 乘车日，基线 §8「运行车次」"
    ),
    "s5101_destination": FixtureValue(
        S5101_BOOKING_FIXTURE.destination, "S5101 到达站，基线 §8「站点」"
    ),
    "s5101_departure": FixtureValue(
        S5101_DEPARTURE.isoformat(), "S5101 开车时刻，基线 §8「运行车次」"
    ),
}

INTERFACE_BRIEF = """\
TrainLab 接口（JSON；错误响应为 {"code": 错误码, "message": 说明}，HTTP 4xx）：

业务接口
- GET  /api/trains?origin=&destination=&day=YYYY-MM-DD  查询车次与余票。GET 仅用 params，
       不接受 JSON 请求体或 seat_class 参数。成功响应是顶层数组，不能以 /trains 取值
- POST /api/orders  下单。请求体 {account_id, number, travel_date, origin, destination,
       seat_class, passenger_ids: [int]}；成功 201，返回订单
       {id, account_id, run_id, seat_class, passenger_ids, amount, created_at, deadline, status}
- GET  /api/orders/{order_id}  查询订单，返回同上
- POST /api/orders/{order_id}/cancel  取消订单，返回订单
- POST /api/orders/{order_id}/pay  按订单金额支付
- GET  /api/tickets?account_id=  返回顶层数组 [{id, order_id, passenger_id, status, price}]。
       在复位后只下单并支付一位乘车人时，可用 /0/id 保存该次出票的客票 ID
- POST /api/tickets/{ticket_id}/refund  退票，返回退票申请（含 fee、amount）
- GET  /api/refunds/{refund_id}  查询退票申请 {id, ticket_id, status, fee, amount}
- POST /api/refunds/{refund_id}/retry  重试退款

测试接口（只在测试模式下可用）
- POST /__test__/reset  重置数据（按当前时钟重新播种）
- POST /__test__/clock  请求体 {"set_time": ISO 时间} 或 {"advance_minutes": 整数}，返回 {now}
- GET  /__test__/observations?order_id=&ticket_id=  读取状态：
       order_id → {locked_seat_count, sold_seat_count, late_refund_count, late_refund_amount}；
       ticket_id → {ticket_status, seat_status, refund_request_count, original_seat_reclaimed}
- POST /__test__/payment-callback  请求体 {serial: string, order_id: int, amount}，模拟支付回执。
       serial 可写成 "script-{{saved.order_id}}"，避免把整数订单 ID 作为流水号
- POST /__test__/refund-result  请求体 {"success": true|false}，设定下一次退款结果

通常的准备顺序：先 POST /__test__/clock 设到 {{fixture.now}}，再 POST /__test__/reset。

按约束确定被测请求：
- dom.seat_class 是下单约束。request 为 POST /api/orders，JSON 的 seat_class 用
  {{inputs.var.seat_class}}，其他字段用合法种子夹具，passenger_ids 可用 [{{fixture.passenger_id}}]。
- dt.refund_fee 的 C1=否表示客票已退票。setup 需下单、支付、读取并保存客票编号、
  在 {{fixture.refund_table_repeat_at}} 先对该票提交一次退票。request 对同一张票再次提交退票。
  这条请求只采集 refund.new_request_count：在 before 和 after 查询该票的
  refund_request_count，用 after 减 before。不要尝试从再次申请响应计算手续费与退款金额之和。
- var.passenger_count 是乘车人数组的长度，不是乘车人编号。var.same_station 的
  「符合」「违反」描述站点关系，不是实际站名。
- var.refund_lead 是距离开车的分钟数，申请时刻是开车时刻减提前时长。推进了多少分钟
  与距离开车还有多少分钟含义不同。
"""
