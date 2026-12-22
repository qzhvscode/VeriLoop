# TrainLab 执行适配

`trainlab.execute(case, fixture, transport)` 将已选定的 `TestCase` 转换成 TrainLab 测试模式的 HTTP 请求，返回按顺序记录的请求和响应证据。适配器不计算预期、不推导用例、不生成判定结论。

`trainlab.py` 只处理 `dom.passenger_count` 和 `dom.refund_lead`，输入必须是对应变量的规范整数。在这个函数中，其余字段域、多个输入或未处理的前置条件直接抛出 `AdapterError`，不能当作通过或业务失败。

- `PassengerFixture` 显式提供订单字段、互不重复的乘车人 ID 和带时区、分钟精度的测试时刻；调用方应先准备符合黄金文件假设的账户、运行车次和乘车人，且满足足够余票等前置条件。适配器先设置并核验可控时钟，再提交订单；人数超出可用夹具时不提交请求。
- `RefundFixture` 显式提供有效客票 ID 与带时区、分钟精度的开车时间；调用方应事先创建有效客票。适配器按用例的提前分钟数设置并核验可控时钟，再提交退票。时钟设置失败时不发业务请求。
- `transport` 注入具有 `post(path, json=...)` 方法的客户端，调用方配置指向独立、可重置的 TrainLab 测试实例。不得并发共享同一测试实例：可控时钟和靶场数据是实例级状态。
- 每条 `Evidence` 包含请求路径、参数、HTTP 状态码和响应；非 JSON 响应保留原始文本。网络异常、响应解析异常及前置条件问题交给上层处理，不由适配器映射到六类判定。

其他字段域、判定表和状态机用例的执行，以及夹具准备与复位，见同目录 `trainlab_domains.py`、`trainlab_lifecycle_cases.py`、`trainlab_fixtures.py`、`trainlab_target.py`。判定由 `veriloop.oracle` 完成，执行编排和持久化在 `veriloop_api`；适配器本身不给出结论。
