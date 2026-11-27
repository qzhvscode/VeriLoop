# VeriLoop API（T11.1）

从仓库根目录运行：

```powershell
$env:VERILOOP_DB_URL = 'sqlite:///./veriloop.db'  # 也可按 .env.example 配置 MySQL 8
uv run --offline alembic -c api/alembic.ini upgrade head
uv run --offline uvicorn veriloop_api.main:app --port 8000
```

应用启动时也运行已登记的 Alembic 升级；连接串由 `VERILOOP_DB_URL` 指定。`POST /api/models` 接受 YAML 原始请求体（`application/yaml`）或 multipart 文件字段 `file`。导入时条目必须为草稿，评审记录只能通过追加接口写入。基线创建要求所有条目批准且通过模型校验，生成后不可修改；详情和接口格式见 `docs/api/openapi.yaml`。

测试使用 SQLite；MySQL 连接需环境中提供可访问的 MySQL 8 数据库和账号，本任务的自动化测试不依赖外部数据库。

## 测试运行（T13.2）

配置 `VERILOOP_TRAINLAB_URL` 指向隔离的测试模式 TrainLab 实例。运行接口会重置靶场数据；不要指向需要保留数据的实例。每条支持的用例都会重新设置时钟并准备夹具，观察量读取采用靶场的测试端点。同步运行期间，同一个配置地址只允许一个运行；进程异常中止后留下的 `running` 记录需人工核实靶场状态，不能自动重试。

接口和返回结构见 `docs/api/openapi.yaml`。目前仅执行乘车人数和退票提前时长两个字段域；其他字段计为 `SKIPPED`。判定函数由负责人实现，在此之前已执行用例的 `verdict` 为 null，运行状态不代表判定结果。
