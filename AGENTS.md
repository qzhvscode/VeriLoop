# AGENTS.md：所有协作者开工前必读

本仓库由一名项目负责人与三个 AI 协作开发。**仓库内的文档是唯一的共享上下文**，不要依赖聊天记录。开始任何任务前，按顺序阅读：

1. 本文件
2. `docs/rfc/RFC-001_总体方案与路线图.md`（尤其第 3–6 节）
3. `docs/adr/` 下全部 ADR
4. `docs/trainlab/业务规则基线.md`（凡涉及靶场业务规则，一律以它为准）
5. 你被分配的任务卡（`docs/tasks/`），以及任务卡指定的规格（`docs/spec/`）

## 1. 角色与目录权限

| 角色 | 职责 | 可以修改的目录 |
|---|---|---|
| **负责人** | 范围决策、转交任务卡、审查并合并 PR、亲自实现内环模块（见 RFC 第 7 节）、对老师汇报 | 全部 |
| **主控 AI** | 方案、ADR、任务卡、需求基线、UML 源码、课程文档、PR 审查 | `docs/`、`model/`、`.github/`、`AGENTS.md`、`README.md`、根目录配置 |
| **后端 AI** | `core/` 中除内环外的部分、`api/`、`targets/`、后端测试 | `core/`、`api/`、`targets/` |
| **前端 AI** | React 工作台、大屏、前端测试 | `web/` |

- **前端设计归前端 AI**：主控 AI 只提供需求与方向（用户要完成什么、必须遵守的约束）；版式、组件、配色、动效与交互细节由前端 AI 决定，`web/DESIGN.md` 由前端 AI 维护。主控 AI 审查前端 PR 时只检查需求是否满足、约束是否遵守，不以个人审美要求返工。
- 需要修改别人的目录：在 PR 描述中说明理由，由主控 AI 审查。
- 接口变更（REST / WebSocket / TypeScript 类型）：先改 `docs/api/openapi.yaml` 并通过审查，再实现。
- **业务规则只认 `docs/trainlab/业务规则基线.md`。** 发现规则缺失或矛盾时，提 Issue，不要自行假设数值。

## 2. 工作流程

1. **一张任务卡 = 一个分支 = 一个 PR。** 分支名：`feat/<卡号>-<简述>`、`fix/<卡号>-<简述>`、`docs/<简述>`，例如 `feat/T9.1-trainlab-booking`。
2. 从最新的 `main` 拉分支，完成后开 PR 到 `main`，按模板填写。
3. CI 必须通过；主控 AI 审查；**负责人填写 PR 模板中的"审查意见"后合并**。不要直接推送 `main`，不要强制推送。
4. Commit 使用 Conventional Commits：`feat(design): ...`、`fix(trainlab): ...`、`test(golden): ...`、`docs(rfc): ...`、`chore(ci): ...`。commit message 与 PR 描述中**不加任何 AI 署名行**（如 Co-Authored-By）。
5. 无法直接操作仓库时：按"文件路径 + 完整文件内容"或统一 diff 格式输出全部改动，由负责人提交。

## 3. 测试正确性红线（违反任何一条，PR 不予合并）

VeriLoop 是测试工具，它自己的结论必须可信。

1. **预期结果只能来自评审通过的约束。** 不得让大模型猜预期，不得用被测系统的实际行为反推预期。
2. **自动修复只能改定位器，不能改预期结果。** 修复产生的差异必须经人工审查才能入库。
3. **判定必须分类准确。** 结论只有六类：`PASS`、`FAIL`、`ERROR`（环境故障或定位失败）、`BLOCKED`（前置条件不满足）、`INCONCLUSIVE`（需求不明确或缺少 Oracle）、`SKIPPED`。不得把环境错误报成业务缺陷，也不得把无法判定的结果报成通过。
4. **大模型的输出一律视为草稿。** 必须经过 Pydantic 结构校验，并标注来源（模型名、时间、提示词版本）；进入需求基线前必须经人工评审。
5. **P0 不依赖网络和大模型。** 没有 API key 时，P0 功能必须照常可用。
6. **不得伪造实验数据。** 不用示意数据冒充实验结果；故障开关的真值清单不得输入给 VeriLoop 的任何推导环节。
7. **测试可复现。** TrainLab 的时间一律取自可控时钟；所有随机过程固定种子并记录。
8. **教材引用标注证据等级**：`[教材正文确认 p.xx]`、`[目录确认]`、`[课件确认]`、`[待正文核实]`、`[项目工程化扩展]`。不得把项目自己的设计写成教材原文。

## 4. 代码规范

- Python 3.12，依赖用 uv 管理（`uv sync --all-packages`）。类型注解齐全；公共接口写 docstring（说明参数、返回值、异常）。
- `uv run ruff check .` 和 `uv run ruff format --check .` 必须通过。
- **分层依赖**由 import-linter 强制检查（见 ADR-003）：`veriloop.adapters` → `extraction | design | execution | trace` → `veriloop.model`。四个引擎互相独立，只通过领域模型交换数据。
- 数据路径、端口、密钥不硬编码，通过配置或 `.env` 传入（参考 `.env.example`）。
- 新增第三方依赖需在 PR 中说明理由。
- 前端：TypeScript strict，`npm run lint`、`npm run typecheck`、`npm run build` 必须通过；不接受用写死的假数据冒充完成的界面。

## 5. 测试要求

| 类型 | 位置 | 要求 |
|---|---|---|
| 单元测试 | `core/tests/unit/` 等 | 每个公共函数至少覆盖正常路径和一个失败路径 |
| 黄金测试 | `core/tests/golden/` | 测试设计算法的标准算例；注明来源（教材页码或"项目自行设计"）、输入和期望输出 |
| 集成测试 | `core/tests/integration/`、`api/tests/` | 对 TrainLab 跑通"约束 → 用例 → 执行 → 判定 → 追溯"全流程 |

本地运行：

```bash
uv sync --all-packages
uv run pytest
uv run ruff check . && uv run ruff format --check .
uv run lint-imports
```

## 6. 完成定义（Definition of Done）

- [ ] 任务卡中的验收条件全部满足
- [ ] 测试覆盖新增逻辑，CI 通过
- [ ] 涉及业务规则的代码注明需求编号（如 `REQ-ORD-01`）
- [ ] 失败时不会产生看似可信的结果
- [ ] 必要的文档（docstring、需求基线、README）已更新
- [ ] 主控 AI 审查通过，负责人填写审查意见并合并
