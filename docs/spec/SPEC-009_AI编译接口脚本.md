# SPEC-009 AI 编译接口脚本

> 版本：v0.1（2026-12-01）｜状态：**已批准**（负责人，2026-12-01，PR #101）｜起草：主控 AI
> 依据：
> - ADR-004（AI 编译、确定性执行）；
> - ADR-006（大模型适配层与离线模式）；
> - 需求获取报告 UC09；
> - SPEC-003 第 3、4 节（`Prep`、`Actual`）；
> - 第 16 周任务卡"需要负责人决定的事项"第 1 条。
>
> 范围：大模型把一条用例编译成接口脚本，人工审查批准后由确定性执行器运行。页面脚本（Playwright）属于 P2，不在本规格内。

## 1. 为什么要先定这份规格

UC09 是本项目体现"AI 辅助测试"的功能，由后端 AI（T16.4）和前端 AI（T16.6）实现，实验 E2 也要用它。规格要先把以下几点写死：
- 脚本长什么样；
- 大模型能看到什么、看不到什么；
- 哪些写法会被静态检查拒绝；
- 谁批准了才能运行；
- 运行结果怎样接到现有的判定上。

设计的出发点是 ADR-004：**AI 的产物是可审查的代码，而不是运行时的决策；预期结果只来自模型。** 所以脚本里**不含任何断言**。脚本只负责准备夹具、发送被测请求、读取观察量；结论仍由 M2 按模型中的预期结果判定，与手写适配层完全相同。这样，UC09 的业务规则"断言必须与用例预期一致，不得修改预期"在结构上就不可能被违反。

## 2. 脚本格式

脚本是一个 JSON 对象，用 Pydantic 模型校验，`extra = "forbid"`。出现规定以外的字段，就是格式错误。

```json
{
  "case_id": "TC-dom.refund_lead-ECP-03",
  "setup": [
    {"name": "设置初始时钟", "method": "POST", "path": "/__test__/clock", "json": {"set_time": "{{fixture.now}}"}},
    {"name": "重置靶场", "method": "POST", "path": "/__test__/reset"},
    {"name": "下单", "method": "POST", "path": "/api/orders", "json": {"...": "..."}, "save": {"order_id": "/id"}}
  ],
  "request": {"name": "退票", "method": "POST", "path": "/api/tickets/{{saved.ticket_id}}/refund"},
  "observe": [
    {"target": "refund.fee", "from": "request", "pointer": "/fee"},
    {"target": "ticket.status", "from": "after", "pointer": "/ticket_status"}
  ],
  "after": [
    {"name": "读取观察量", "method": "GET", "path": "/__test__/observations", "params": {"ticket_id": "{{saved.ticket_id}}"}}
  ]
}
```

| 字段 | 含义 |
|---|---|
| `setup` | 准备步骤，按顺序执行，对应 `Prep.steps` |
| `request` | 被测请求，恰好一个，对应 `Actual` 中的业务证据 |
| `after` | 被测请求之后读取观察量的步骤，只允许 `GET` |
| `before` | 可选。被测请求之前读取观察量的步骤，只允许 `GET`，用于计算差值 |
| `observe` | 观察量的取法，见第 2.2 节 |
| `save` | 从某一步的响应中，按 JSON 指针取值，存为变量，供后面的步骤使用 |

### 2.1 占位符

字符串中可以用 `{{...}}` 引用以下三类值，执行器在运行时替换：

| 写法 | 来源 |
|---|---|
| `{{inputs.var.xxx}}` | 用例 `inputs` 中的取值 |
| `{{fixture.xxx}}` | 适配层夹具定义文件中登记的夹具值，例如 `now`、`fare`、`passenger_ids`。每个可引用的名字都要登记，并注明业务规则基线的出处 |
| `{{saved.xxx}}` | 前面步骤用 `save` 存下的值 |

用到 `fixture` 中对应模型变量的值时，例如 `fare` 对应 `var.fare`，执行器按 SPEC-003 第 3 节把它写进 `bindings`。脚本本身不能写 `bindings`。

### 2.2 观察量的取法

`observe` 中每一项给出一个观察量的取法，`target` 必须是模型 `observations` 中声明过的编号。取法只有三种：

| 取法 | 写法 | 含义 |
|---|---|---|
| 直接取值 | `{"from": "request" / "after" / "before" 中某一步的名字, "pointer": "/a/b"}` | 按 JSON 指针取值 |
| 差值 | `{"diff": [取法 A, 取法 B]}` | A − B，两者都必须是数值 |
| 计数 | `{"count": 取法}` | 取到的值必须是数组，结果为数组长度 |

取不到值时，这个观察量不出现在 `Actual.observed` 中，由 M2 按 SPEC-003 判为缺少观察量。脚本不得用默认值填补。

## 3. 大模型的输入与输出

**输入**，由提示词模板拼接：
- 用例的 `id`、`method`、`constraint`、`inputs`、`preconditions`、`derivation`；
- 被测系统的接口说明：TrainLab 业务接口和第 4 节白名单中的测试接口，**不包括**故障开关接口；
- 观察量词表：编号和 `definition`；
- 可以引用的夹具名和含义。

**不提供给大模型的**：
- 用例的 `expected`，以及模型中的预期结果和断言。脚本不需要它们，提供了反而会诱导大模型按预期去构造；
- 业务规则基线中的故障开关说明和 `故障开关真值.md`；
- 任何密钥。

**输出**：只接受符合第 2 节格式的 JSON。Pydantic 校验不通过，就是编译失败，按 ADR-006 明确报告，不做修补。

**提示词版本**：提示词模板放在仓库中，版本号为"文件名 + 内容 SHA-256 的前 8 位"，随编译记录保存。改提示词等于产生新版本。

## 4. 静态检查

编译结果先过静态检查，任何一条不通过，脚本的状态直接为 `rejected`，并记录原因（UC09 扩展 3a）。

| 编号 | 检查 |
|---|---|
| S1 | 格式符合第 2 节，`case_id` 与被编译的用例一致 |
| S2 | 每个请求的方法和路径都在白名单中：TrainLab 业务接口；测试接口 `/__test__/reset`、`/__test__/clock`、`/__test__/observations`、`/__test__/payment-callback`、`/__test__/refund-result`。**`/__test__/faults` 以及白名单外的任何路径一律拒绝** |
| S3 | `after`、`before` 中只有 `GET`；`request` 恰好一个 |
| S4 | 用例 `inputs` 中的每个变量，在 `request` 或 `setup` 中都至少被 `{{inputs.…}}` 引用一次；脚本中不得直接写出与 `inputs` 取值相同的字面量来代替引用 |
| S5 | 占位符引用的 `fixture` 名都已登记，`saved` 名在引用之前已经存过 |
| S6 | `observe` 的 `target` 都是模型中声明过的观察量；同一个 `target` 只出现一次 |
| S7 | 脚本中不出现绝对 URL、主机名或端口，只写路径。地址由执行器从 `VERILOOP_TRAINLAB_URL` 取得 |

S4 的目的是确保脚本确实测的是用例给的输入，而不是大模型自己换了一个值。

## 5. 审查与状态

| 状态 | 含义 | 可以转到 |
|---|---|---|
| `draft` | 编译完成，通过了静态检查，等待人工审查 | `approved`、`rejected` |
| `approved` | 测试工程师已批准，可以运行 | —（不可修改） |
| `rejected` | 静态检查不通过，或审查时被驳回 | — |

- 批准和驳回都要记录审查人、时间和意见；驳回必须填写意见。
- 一条用例可以有多个脚本版本，但同一时刻只有最新批准的版本参与运行。
- 已批准的脚本不可修改。要修改，就重新编译，产生新版本，重新审查。
- **未批准的脚本不能运行**（UC09 业务规则）。

## 6. 编译记录

每次编译保存一条记录，不论成败：

| 字段 | 说明 |
|---|---|
| `provider`、`model` | 供应商、模型名，来自配置 |
| `prompt_version` | 第 3 节的提示词版本号 |
| `temperature` | 默认 0 |
| `input_tokens`、`output_tokens` | 来自服务的返回；服务没有返回时为 null，不估算 |
| `started_at`、`duration_ms` | 时间 |
| `result` | `ok`、`invalid_output`（格式校验失败）、`service_error`（服务不可用） |

记录和脚本中都不得出现密钥。

## 7. 运行

运行接口增加一个可选参数 `executor`，取值为 `adapter`（默认，即现有的手写适配层）或 `script`。

- 取 `script` 时，有已批准脚本的用例运行脚本；没有的计为 SKIPPED，原因写"无已批准的脚本"。
- 脚本运行的结果与适配层一样，输出 `Prep` 和 `Actual`。
  - `setup` 中的步骤失败时，`failure.kind` 按 SPEC-003 第 3 节的规则判断：测试接口失败或 5xx 为 `environment_error`，业务接口 4xx 为 `precondition_unmet`。
  - 占位符解析失败，也计为 `precondition_unmet`。
- 判定照常由 M2 完成，`unclear_requirements` 等规则不变。
- 执行记录中保存所用脚本的编号和版本，便于追溯。

## 8. 离线模式

- 未配置密钥或服务不可用时，编译接口返回 503，说明"大模型服务不可用，可改用手写适配层"（UC09 扩展 2a），并写一条 `service_error` 编译记录。
- 已批准的脚本照常可以运行；P0 功能不受影响（ADR-006）。

## 9. 接口

先改 `docs/api/openapi.yaml`，由主控 AI 审查契约后再实现。至少包括以下几个接口：

| 接口 | 说明 |
|---|---|
| `POST /api/baselines/{id}/test-cases/{case_id}/scripts` | 编译，返回新脚本，含状态与静态检查结果 |
| `GET /api/baselines/{id}/test-cases/{case_id}/scripts` | 列出该用例的全部脚本版本 |
| `GET /api/scripts/{script_id}` | 查询脚本与编译记录 |
| `POST /api/scripts/{script_id}/approve`、`/reject` | 审查，请求体 `{"reviewer", "comment"}` |
| `POST /api/baselines/{id}/runs` | 增加可选字段 `executor` |

脚本、编译记录、审查记录存入数据库，只写一个迁移。

## 10. 验收

- S1～S7 每条检查都有测试，测试用手工构造的脚本，不调用真实大模型。
- 用替身模拟大模型，走通"编译 → 静态检查 → 批准 → 以 `executor=script` 运行 → M2 判定"。替身返回格式错误时，记为 `invalid_output`。
- 未批准、已驳回的脚本不会被运行；已批准的脚本不可修改。
- 未配置密钥时编译返回 503，已批准脚本照常运行。
- 密钥不出现在数据库、日志和接口返回中，有测试。

## 11. 版本记录

| 版本 | 日期 | 内容 | 批准 |
|---|---|---|---|
| v0.1 | 2026-12-01 | 初稿 | 负责人（2026-12-01，PR #101） |
