# VeriLoop

**需求驱动、全程可追溯的自主测试平台。**
让每一条需求都有测试守护，让每一个缺陷都能追回到需求。

> 软件工程课程设计（教材：齐治昌、谭庆平、宁洪《软件工程（第4版）》，高等教育出版社，2019）

## 它做什么

1. **需求 → 约束模型**：导入描述字段取值范围、业务规则和状态机的约束模型（YAML），人工逐条评审通过后形成需求基线。
2. **约束 → 测试用例**：用等价类划分、边界值分析、判定表、状态转换四种黑盒方法推导测试用例。每条用例都写明它来自哪条需求、哪个约束、哪个边界，以及预期结果。
3. **用例 → 执行与判定**：确定性执行器在接口层运行用例，以请求、响应和观察到的状态为证据，给出六类判定结论。
4. **缺陷 → 追溯**：在"需求 → 约束 → 用例 → 执行 → 缺陷"图谱上正向、反向追踪；需求变更时自动标出受影响的用例并回归。

被测对象是 **TrainLab**：一个铁路客票订票退票子系统（教学靶场），带可控时钟和故障开关。它沿用课程作业 1–3 中订票退票子系统的业务范围和模型。

## 仓库结构

```text
core/              VeriLoop 核心（Python 包 veriloop）
  src/veriloop/
    model/         领域模型：需求、约束、测试用例、执行记录、缺陷
    extraction/    需求约束抽取（预留，1.0 未实现）
    design/        M1 测试设计引擎
    execution/     M2 测试执行与证据判定引擎
    trace/         M3 需求追溯与变更影响引擎
    adapters/      外部构件适配器：TrainLab 执行、接口脚本与大模型
api/               后端服务（FastAPI）
targets/trainlab/  被测靶场 TrainLab
web-lab/           正式前端：七步工作台、分析、一键报告、回放（React + TypeScript）
web/               最初的工作台，保留作对照
experiments/       对照实验 E1～E3 的脚本与记录
model/             UML 源码（PlantUML），各文档的图都由此生成
docs/              RFC、ADR、需求基线、任务卡、周进度、课程文档
```

## 快速开始

需要 Python 3.12、[uv](https://docs.astral.sh/uv/) 和 Node 22（22.13 以上）。试用时默认使用 SQLite，不需要安装数据库；正式运行使用 MySQL 8，在 `.env` 中改连接串即可。

以下为 PowerShell 命令，均从仓库根目录开始。

**1. 安装依赖并准备配置**

```powershell
uv sync --all-packages --locked
npm --prefix web-lab ci
Copy-Item .env.example .env
```

**2. 启动三个服务**，各用一个终端：

```powershell
# 终端 1：被测系统 TrainLab（测试模式，每次运行前会重置数据）
$env:TRAINLAB_TEST_MODE = "1"
uv run uvicorn trainlab.app:app --host 127.0.0.1 --port 8100
```

```powershell
# 终端 2：后端服务，启动时自动迁移数据库
uv run uvicorn veriloop_api.main:app --env-file .env --host 127.0.0.1 --port 8000
```

```powershell
# 终端 3：前端
npm --prefix web-lab run build
npm --prefix web-lab run preview
```

**3. 打开 http://127.0.0.1:4173**，顶栏显示“已连接”后，在 operator 处填写姓名，到“01 需求”页导入 `core/tests/golden/trainlab/model.yaml`，再按[用户手册](docs/course/09_用户手册.md)第 4.2 节操作。

自带模型是初始版本，首次全量运行会有 4 条已知的 FAIL，原因和修正方法见手册第 4.2 节第 6 步。

不配置大模型也能走完全流程，只有接口脚本编译和报告综述需要大模型。

> **只在本机使用。** 当前版本没有登录和权限控制，三个服务都只应监听 `127.0.0.1`，不要暴露到局域网或公网。

## 开发与检查

```powershell
uv run pytest
uv run ruff check .
uv run ruff format --check .
uv run lint-imports
npm --prefix web-lab test
npm --prefix web-lab run build
```

## 文档入口

| 文档 | 位置 |
|---|---|
| 总体方案与路线图 | [docs/rfc/RFC-001_总体方案与路线图.md](docs/rfc/RFC-001_总体方案与路线图.md) |
| 架构决策记录 | [docs/adr/](docs/adr/) |
| TrainLab 业务规则基线 | [docs/trainlab/业务规则基线.md](docs/trainlab/业务规则基线.md) |
| 用户手册 | [docs/course/09_用户手册.md](docs/course/09_用户手册.md) |
| 接口契约 | [docs/api/openapi.yaml](docs/api/openapi.yaml) |
| 更新日志与已知限制 | [CHANGELOG.md](CHANGELOG.md) |
| 任务卡 | [docs/tasks/](docs/tasks/) |
| 每周进度 | [docs/progress/](docs/progress/) |
| 协作规范 | [AGENTS.md](AGENTS.md) |
