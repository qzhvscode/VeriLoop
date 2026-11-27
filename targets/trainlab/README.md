# TrainLab（T9.1 / T9.2）

独立教学靶场，使用 SQLite，不连接 VeriLoop 的 MySQL。

## 启动

在仓库根目录执行：

```powershell
uv sync --all-packages --locked
$env:TRAINLAB_DB_PATH = "D:/data/trainlab.sqlite3"  # 指定已有父目录的数据库文件
uv run uvicorn trainlab.app:app --port 8100
```

访问 http://127.0.0.1:8100/。若未设置 `TRAINLAB_DB_PATH`，数据库默认位于当前目录的 `trainlab.sqlite3`。首次启动生成示例账户 1 和乘车人 1–8（7 未核验，8 已核验但证件校验码错误）；证件号使用不存在的 `000000` 地址码与合成校验码。车次日期由初始化时的上海时钟决定。内置 HTMX 2.0.4，页面无需联网。

## 接口

- `GET /api/trains?origin=南京南&destination=上海虹桥&day=2026-11-01`：查询余票。
- `POST /api/orders`：JSON 如 `{"account_id":1,"number":"G7101","travel_date":"2026-11-01","origin":"南京南","destination":"上海虹桥","seat_class":"二等座","passenger_ids":[1]}`。
- `GET /api/orders/{id}`、`POST /api/orders/{id}/cancel`：查看及取消待支付订单。
- 仅 `TRAINLAB_TEST_MODE=1`：`POST /__test__/clock` 可用 `{"set_time":"2026-11-01T12:00:00+08:00"}` 或 `{"advance_minutes":30}` 控制时钟；`POST /__test__/reset` 清空并重建数据。设置或推进后时钟保持冻结，直到再次设置或推进；先设时钟，再 reset，可生成对应日期的车次。
- 仅测试模式：`GET /__test__/observations?order_id=...` 查询订单锁座数，`GET /__test__/observations?ticket_id=...` 查询客票、席位状态和该票退票申请数，供执行适配层读取实际状态。

## 支付、出票和退票

- `POST /api/orders/{id}/pay` 模拟支付，`GET /api/tickets` 查看客票；页面依次访问 `/pay/{id}`、`/tickets`。
- `POST /api/tickets/{id}/refund` 申请退票，`GET /api/refunds/{id}` 查询，`POST /api/refunds/{id}/retry` 重试失败的退款；也可通过客票页面操作。
- 测试模式：`POST /__test__/payment-callback` 接收 `{"serial":"p1","order_id":1,"amount":"124.80"}`；`POST /__test__/refund-result` 的 `{"success":false}` 预设下一笔退款或重试结果，用后清除；未预设时立即成功；`POST /__test__/faults` 接收如 `{"faults":{"F-01":true}}`，复位时全部关闭。
- 支付超时由后台周期检查，拨动测试时钟后及每次请求前也会立即检查；超过截止时间后取消订单并释放席位。测试通过拨动时钟，无需真实等待。
- 旧版数据库如已有数据，启动时保留数据并补充支付流水列；v1.2 种子数据仅在新库或测试模式重置时生成。不要对需要保留的数据执行重置。

查询结果和成功下单规则本身没有定义独立拒绝码，拒绝测试对应其前置业务校验。
