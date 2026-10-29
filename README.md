# VeriLoop

**需求驱动、全程可追溯的自主测试平台。**
让每一条需求都有测试守护，让每一个缺陷都能追回到需求。

> 软件工程课程设计（教材：齐治昌、谭庆平、宁洪《软件工程（第4版）》，高等教育出版社，2019）

## 它做什么

1. **需求 → 约束模型**：读入需求文本，由大模型辅助抽取字段取值范围、业务规则和状态机；人工评审通过后形成需求基线。
2. **约束 → 测试用例**：用等价类划分、边界值分析、判定表、状态转换四种黑盒方法推导测试用例。每条用例都写明它来自哪条需求、哪个约束、哪个边界，以及预期结果。
3. **用例 → 执行与判定**：确定性执行器在浏览器或接口层运行用例，以截图、Playwright Trace 和接口响应为证据，给出六类判定结论。
4. **缺陷 → 追溯**：在"需求 → 约束 → 用例 → 执行 → 缺陷"图谱上正向、反向追踪；需求变更时自动标出受影响的用例并回归。

被测对象是 **TrainLab**：一个铁路客票订票退票子系统（教学靶场），带可控时钟和故障开关。它沿用课程作业 1–3 中订票退票子系统的业务范围和模型。

## 仓库结构

```text
core/              VeriLoop 核心（Python 包 veriloop）
  src/veriloop/
    model/         领域模型：需求、约束、测试用例、执行记录、缺陷
    extraction/    需求约束抽取（大模型辅助，人工评审）
    design/        M1 测试设计引擎
    execution/     M2 测试执行与证据判定引擎
    trace/         M3 需求追溯与变更影响引擎
    adapters/      外部构件适配器：大模型、Playwright、文档解析
api/               后端服务（FastAPI）
targets/trainlab/  被测靶场 TrainLab
web/               前端工作台与大屏（React + TypeScript）
model/             UML 源码（PlantUML），各文档的图都由此生成
docs/              RFC、ADR、需求基线、任务卡、周进度、课程文档
```

## 快速开始

需要 Python 3.12、[uv](https://docs.astral.sh/uv/)、Node 22、MySQL 8。

```bash
uv sync --all-packages
uv run pytest
uv run uvicorn veriloop_api.main:app --reload
```

## 文档入口

| 文档 | 位置 |
|---|---|
| 总体方案与路线图 | [docs/rfc/RFC-001_总体方案与路线图.md](docs/rfc/RFC-001_总体方案与路线图.md) |
| 架构决策记录 | [docs/adr/](docs/adr/) |
| TrainLab 业务规则基线 | [docs/trainlab/业务规则基线.md](docs/trainlab/业务规则基线.md) |
| 任务卡 | [docs/tasks/](docs/tasks/) |
| 每周进度 | [docs/progress/](docs/progress/) |
| 协作规范 | [AGENTS.md](AGENTS.md) |
