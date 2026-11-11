# VeriLoop API（T11.1）

从仓库根目录运行：

```powershell
$env:VERILOOP_DB_URL = 'sqlite:///./veriloop.db'  # 也可按 .env.example 配置 MySQL 8
uv run --offline alembic -c api/alembic.ini upgrade head
uv run --offline uvicorn veriloop_api.main:app --port 8000
```

应用启动时也运行已登记的 Alembic 升级；连接串由 `VERILOOP_DB_URL` 指定。`POST /api/models` 接受 YAML 原始请求体（`application/yaml`）或 multipart 文件字段 `file`。导入时条目必须为草稿，评审记录只能通过追加接口写入。基线创建要求所有条目批准且通过模型校验，生成后不可修改；详情和接口格式见 `docs/api/openapi.yaml`。

测试使用 SQLite；MySQL 连接需环境中提供可访问的 MySQL 8 数据库和账号，本任务的自动化测试不依赖外部数据库。

### 执行证据存储（第 13 周准备）

内部服务 `veriloop_api.db.executions.record_execution` 接受基线 ID、用例 ID 和调用方提供的非空 JSON 证据列表，返回记录 ID；`list_executions` 按基线和用例读取证据。它们不执行请求、不验证证据真伪、不产生 PASS/FAIL 等判定，也不暴露 HTTP 写入接口。

执行记录通过外键关联指定用例；已经关联执行记录的基线拒绝 `replace=true` 重新推导（HTTP 409），保护历史证据。记录写入和替换均锁定基线，SQLite 连接启用外键约束。尚未实现调用适配器的编排、M2 判定、执行记录 HTTP API 或追溯图查询；执行适配器另见 PR #41。
# TrainLab 执行协调（内部接口）

`veriloop_api.execution.run_case` 对已有基线用例先创建执行记录，再调用 TrainLab
适配器。调用者必须准备并独占隔离的测试实例和夹具；当前仅支持乘车人数和退票提前时长，
不提供公开 HTTP 执行接口。通过 `list_executions` 查询记录和原始请求、响应证据。

`running` 表示已预留但尚无最终记录，进程中断或保存失败可能留下该状态；`observed`
表示已记录适配器观察，`error` 表示执行过程异常。它们都不是业务判定。传输异常时请求
可能已经生效，记录中的 `transport_error` 表示响应未知，不得自动重试。记录中的数据可能
包含请求和响应内容，应仅用于适当隔离的测试环境。旧的手动证据记录迁移后为 `observed`。

