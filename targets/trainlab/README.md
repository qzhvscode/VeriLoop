# TrainLab（T9.1）

独立教学靶场，使用 SQLite，不连接 VeriLoop 的 MySQL。

## 启动

在仓库根目录执行：

```powershell
uv sync --all-packages --locked
$env:TRAINLAB_DB_PATH = "D:/data/trainlab.sqlite3"  # 指定已有父目录的数据库文件
uv run uvicorn trainlab.app:app --port 8100
```

访问 http://127.0.0.1:8100/。若未设置 `TRAINLAB_DB_PATH`，数据库默认位于当前目录的 `trainlab.sqlite3`。首次启动生成示例账户 1 和乘车人 1–7（7 未核验）；证件号使用不存在的 `000000` 地址码与合成校验码。车次日期由初始化时的上海时钟决定。内置 HTMX 2.0.4，页面无需联网。

## 接口

- `GET /api/trains?origin=南京南&destination=上海虹桥&day=2026-11-01`：查询余票。
- `POST /api/orders`：JSON 如 `{"account_id":1,"number":"G7101","travel_date":"2026-11-01","origin":"南京南","destination":"上海虹桥","seat_class":"二等座","passenger_ids":[1]}`。
- `GET /api/orders/{id}`、`POST /api/orders/{id}/cancel`：查看及取消待支付订单。
- 仅 `TRAINLAB_TEST_MODE=1`：`POST /__test__/clock` 可用 `{"set_time":"2026-11-01T12:00:00+08:00"}` 或 `{"advance_minutes":30}` 控制时钟；`POST /__test__/reset` 清空并重建数据。设置或推进后时钟保持冻结，直到再次设置或推进；先设时钟，再 reset，可生成对应日期的车次。

此卡不实现支付回执、超时取消和退票；这些属于 T9.2。查询结果和成功下单规则本身没有定义独立拒绝码，拒绝测试对应其前置业务校验。
