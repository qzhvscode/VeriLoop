# VeriLoop API（T11.1）

从仓库根目录运行：

```powershell
$env:VERILOOP_DB_URL = 'sqlite:///./veriloop.db'  # 也可按 .env.example 配置 MySQL 8
uv run --offline alembic -c api/alembic.ini upgrade head
uv run --offline uvicorn veriloop_api.main:app --port 8000
```

应用启动时也运行已登记的 Alembic 升级；连接串由 `VERILOOP_DB_URL` 指定。`POST /api/models` 接受 YAML 原始请求体（`application/yaml`）或 multipart 文件字段 `file`。导入时条目必须为草稿，评审记录只能通过追加接口写入。基线创建要求所有条目批准且通过模型校验，生成后不可修改；详情和接口格式见 `docs/api/openapi.yaml`。

测试使用 SQLite；MySQL 连接需环境中提供可访问的 MySQL 8 数据库和账号，本任务的自动化测试不依赖外部数据库。
