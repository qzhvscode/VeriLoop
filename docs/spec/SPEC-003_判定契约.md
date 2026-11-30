# SPEC-003 M2 判定契约

> 版本：v0.4（2026-11-29）｜状态：**已批准**（负责人，2026-11-29，PR #85；v0.3 见 PR #66，v0.2 见 PR #51，v0.1 见 PR #49）｜起草：主控 AI
> 依据：ADR-005（Oracle 契约与六类判定）；SPEC-001 v0.2 第 4.6、4.6.1、4.7 节（预期结果、观察量、断言表达式）与第 7 节（测试用例契约）；需求分析报告图 3.3（执行判定的顺序图）。
> 范围：第 13 周的接口级执行，即通过 HTTP 调用被测系统的确定性执行器。页面级执行（Playwright）的证据格式另行规定。

## 1. 为什么要先定这份规格

判定函数是内环，由负责人亲自实现；但它的输入由后端的执行编排产生，输出要写进数据库、显示在前端执行页。所以三件事必须事先写死：

- 执行编排交给判定函数**什么**；
- 判定函数按**什么顺序**、根据**什么条件**给出六类结论之一；
- 断言表达式**允许**写什么、怎么算。

否则后端、负责人、前端会各自假设一套，结论无法复现。

本规格只规定**输入输出和判定条件**，不规定代码怎么写。

**依据说明**：

- 六类结论及其含义来自 ADR-005，是本项目的决定 `[项目工程化约定]`。
- 区分"断言失败"和"执行出错"是测试工具的通行做法 `[通行做法]`：
  - JUnit 把断言不成立记为 failure，把意外异常记为 error；
  - TTCN-3 标准（ETSI ES 201 873-1）定义了 `pass`、`inconc`、`fail`、`error` 等裁决，并规定较严重的裁决不能被较轻的覆盖。
- 本规格第 5 节的先后顺序参照了上述做法。教材第 12、13 章正文的讲法仍是 `[待正文核实]`，核实后如有出入，按变更流程修订。

## 2. 函数签名

```python
# core/src/veriloop/oracle/judge.py（内环，负责人实现）
def judge(
    case: TestCase,
    model: ConstraintModel,
    prep: Prep,
    actual: Actual | None,
    unclear_requirements: frozenset[str] = frozenset(),
) -> Verdict: ...
```

- **纯函数**：不访问被测系统、数据库、网络、时钟和随机数。同样的输入必须得到同样的输出。
- `model` 是用例所属基线的快照，判定函数从中查预期结果 `outcomes`、观察量 `observations`、变量 `variables`。
- `unclear_requirements`（v0.3）：执行编排在运行开始时读出的、处于"需澄清"状态的需求编号。需求的状态不在基线快照中，会随评审改变，所以由调用方传入，判定函数不去查。默认为空集，此时与 v0.2 的行为完全相同。
- `Prep`、`Actual`、`Verdict` 三个数据结构放在 `core/src/veriloop/model/execution.py`，由后端 AI 在 T13.2 中按第 3、4、6 节定义。它们只是数据结构，不含判定逻辑。
- 调用前提：`prep.status` 为 `failed`，或者 `actual` 不为空。两者都不满足（准备成功却没有执行结果），说明执行编排有缺陷，判定函数抛出 `ValueError`，不给结论。

## 3. 准备结果 `Prep`

执行编排在发送被测请求之前，先为用例建立前置条件（夹具、时钟、前置状态）。准备的全过程记在这里。

| 字段 | 类型 | 说明 |
|---|---|---|
| `status` | `ready` / `failed` | 准备是否完成 |
| `steps` | list[PrepStep] | 按顺序记录每一步：`name`（如"重置靶场""设置时钟""下单""支付"）、`ok`（bool）、`detail`（str） |
| `bindings` | dict[str, str] | 准备过程中**实际建立**的变量取值，如 `{"var.fare": "124.80"}`。只放 `control` 为 `fixture`、`clock` 的变量，以及下文"方法夹具给出的输入变量"（v0.4）；用例 `inputs` 中已有的变量**不得**重复出现 |
| `failure` | PrepFailure \| null | `status` 为 `failed` 时必填：`step`（失败的步骤名）、`kind`、`message` |

`failure.kind` 只有两个取值，由执行编排根据**事实**填写：

| 取值 | 何时使用 | 例 |
|---|---|---|
| `environment_error` | 测试环境本身出了问题：网络不通、超时、测试端点不可用；或者准备时调用被测系统的业务接口返回 5xx（v0.2） | 靶场未启动；`/__test__/clock` 返回 404（测试模式未开启）；时钟没有设到指定时刻；为退票用例下单时返回 500 |
| `precondition_unmet` | 环境正常，但前置条件建立不起来 | 夹具中可用的乘车人不够；为退票用例下单时被业务规则拒绝（4xx），拿不到有效客票；拿到的客票价格与基线第 8 节的票价不符；状态机的某个前置状态无法从外部施加（SPEC-001 第 4.5 节） |

**准备阶段的 5xx 为什么计为环境问题（v0.2）**：第 6.1 节规定，被测请求返回 5xx 计为 `FAIL`，因为那正是本用例要检验的行为。准备阶段调用的是别的接口，它返回 5xx 说明被测系统此刻整体不可用，与本用例要检验的规则无关，所以计为 `ERROR`，不计为本用例的缺陷。这时被测系统的问题应由覆盖该接口的其他用例发现。

**夹具值只来自基线（v0.2）**：`bindings` 中的值必须取自业务规则基线等事先声明的夹具定义，不得从被测系统的响应中读取，否则就是用被测系统的实际行为生成预期（ADR-005）。准备阶段可以读取被测系统的数据与夹具值**核对**，不一致时计为 `precondition_unmet`，并在 `message` 中写明两个值。

**方法夹具给出的输入变量（v0.4）**：状态转换、判定表这类用例的 `inputs` 为空（SPEC-005 第 4 节、SPEC-006 第 5 节），但它们的预期结果可能引用 `control` 为 `input` 的变量。例如 `out.sm_order_t1` 断言出票数等于 `var.passenger_count`。执行编排为建立前置状态而实际选定的取值，可以写进 `bindings`，条件有三：

1. 用例的 `inputs` 中没有这个变量；
2. 取值写在执行适配层的夹具定义文件中（如 `trainlab_fixtures.py`），并注明业务规则基线的出处；
3. 准备时确实按这个取值建立了前置状态，例如按 1 名乘车人下单。

不满足这三条时，仍按缺少变量取值处理，判为 `BINDING_MISSING`。这条规定不允许从被测系统的响应中读取取值，也不允许覆盖 `inputs` 中已有的变量。

准备失败时不发送被测请求，`actual` 为 null。

## 4. 实际结果 `Actual`

| 字段 | 类型 | 说明 |
|---|---|---|
| `transport` | `ok` / `error` / `timeout` | 被测请求本身有没有拿到响应。`error`、`timeout` 时下面三项都为 null 或空 |
| `http_status` | int \| null | 被测请求的 HTTP 状态码 |
| `error_code` | str \| null | 响应体中的业务错误码。TrainLab 取响应体的 `code` 字段；没有该字段时为 null |
| `observed` | dict[str, str \| null] | 观察量 ID → 读到的值。值一律写成字符串：数值取 Decimal 的规范形式，与 SPEC-002 第 6 节的写法一致。键不存在，表示适配层没有读取这个观察量；值为 null，表示读取了，但被测系统没有给出这一项 |
| `evidence` | list[Evidence] | 原始证据：每个请求的方法、路径、请求体、状态码、响应体，格式沿用 PR #41 的 `Evidence` |

**观察量从哪里读，是执行适配层的工作**（SPEC-001 第 4.6.1 节），属于中环。

- 适配层要为预期结果断言中出现的**每一个** `target` 读出值。读不到就不写入 `observed`，由判定函数按第 5 节处理，**不得**用预期值填补。
- 派生观察量（如 `order.payment_window_minutes`、`refund.new_request_count`）由适配层按 `definition` 计算后写入。必要时，适配层可以在被测请求前后各读一次被测系统的状态，再相减。

## 5. 判定顺序

按下面的顺序检查，**命中第一条就停**，给出对应结论。

| 顺序 | 条件 | 结论 | 原因码 |
|---|---|---|---|
| 1 | `case.expected` 在 `model.outcomes` 中找不到 | `INCONCLUSIVE` | `NO_ORACLE` |
| 2 | `case.requirements` 中至少一项在 `unclear_requirements` 中（v0.3） | `INCONCLUSIVE` | `REQUIREMENT_UNCLEAR` |
| 3 | `prep.status = failed` 且 `failure.kind = environment_error` | `ERROR` | `PREP_ENVIRONMENT` |
| 4 | `prep.status = failed` 且 `failure.kind = precondition_unmet` | `BLOCKED` | `PREP_PRECONDITION` |
| 5 | `actual.transport` 为 `error` 或 `timeout` | `ERROR` | `TRANSPORT` |
| 6 | 按第 6 节逐项检查，至少一项为 `fail` | `FAIL` | `CHECK_FAILED` |
| 7 | 没有 `fail`，但至少一项因表达式问题为 `unknown` | `INCONCLUSIVE` | `EXPR_INVALID` |
| 8 | 没有 `fail`，但至少一项因缺少观察量或变量取值为 `unknown` | `ERROR` | `BINDING_MISSING` 或 `OBSERVATION_MISSING`；两种都有时报 `BINDING_MISSING`（v0.3） |
| 9 | 全部为 `pass` | `PASS` | `ALL_CHECKS_PASSED` |

判定函数**不产生** `SKIPPED`。没有执行的用例由执行编排计为 `SKIPPED`（T13.2 第 3 项），不调用判定函数。

**这个顺序的理由**：

- **第 1 条最先**：没有预期，执行了也无从比较。这是需求的问题，要反馈给需求评审（ADR-005）。
- **第 2 条紧随第 1 条**（v0.3）：需求被标为"需澄清"，说明对应的预期本身有疑问，比较的结果不能作为缺陷的证据。这是需求分析报告第 3.1.3 节和 UC04 业务规则的要求。`message` 中列出是哪几条需求。
- **第 3–5 条在比较之前**：这时被测请求没有发出或没有拿到响应，系统并没有表现出"错误的行为"，不能计为缺陷。
- **第 6 条先于第 7、8 条**：只要有一项明确不一致，被测系统就是错的，这是确定的证据；其他项查不了，不影响这个结论。反过来，错误的响应往往本来就缺少某些字段，例如该成功时被拒绝了，就读不到 `refund.fee`。如果先判 `ERROR`，真实的缺陷就会被当成执行问题漏掉。
- **第 7 条先于第 8 条**：表达式写不出来是 Oracle 本身的缺陷，比"这次没读到某个值"更根本，应该先反馈给需求评审。
- **第 8 条中 `BINDING_MISSING` 优先**（v0.3）：变量取值来自夹具准备，缺了它连预期值都算不出来，问题出在执行编排这一侧，比被测系统少返回一个字段更靠前，应先排查。

## 6. 逐项检查

每项检查的结果为 `pass`、`fail` 或 `unknown` 之一。

### 6.1 响应类别

| 预期 `kind` | 检查项 | 通过条件 |
|---|---|---|
| `reject` | 状态码 | `actual.http_status = outcome.http_status` |
| `reject` | 错误码 | `actual.error_code = outcome.error_code` |
| `accept` | 状态码 | `actual.http_status` 在 200–299 之间 |

**被测系统返回 5xx，计为 `fail`，不计为 `ERROR`。** 被测系统能返回 5xx，说明请求已经到达并被处理，内部出错就是被测系统的缺陷。只有请求没有拿到响应（第 5 节第 5 条），才算环境问题。

### 6.2 断言

对 `outcome.assertions` 中的每一条 `{target, op, expr}`：

1. **求预期值**：按第 7 节计算 `expr`，变量取值来自 `case.inputs` 与 `prep.bindings` 的并集。
   - 表达式不合法（超出第 7 节的语法、引用未声明的变量、除以零、对字符串做算术），这一项为 `unknown`（表达式问题）。
   - 变量已声明，但 `inputs` 和 `bindings` 中都没有它的取值，这一项为 `unknown`（缺少变量取值）。
2. **取实际值**：`actual.observed[target]`。
   - 键不存在，这一项为 `unknown`（缺少观察量）。
   - 值为 null，这一项为 `fail`：被测系统应该给出这个值，却没有给出。
3. **比较**：按观察量的 `type` 比较。

| 观察量类型 | 比较方式 |
|---|---|
| `int`、`decimal`、`duration` | 双方都按 Decimal 比较数值，`"6.0"` 等于 `"6"`。实际值解析不成数值时，这一项为 `fail` |
| `string`、`enum` | 字符串完全相等，区分大小写，不去除空格 |
| `bool` | 只接受 `"true"`、`"false"` |
| `date` | ISO 8601 日期字符串完全相等 |

| `op` | 通过条件 |
|---|---|
| `eq` | 实际值等于预期值 |
| `ne` | 实际值不等于预期值 |
| `in` | 实际值等于列表中的某一个；`expr` 必须是第 7 节的列表字面量 |

### 6.3 输出 `Verdict`

| 字段 | 类型 | 说明 |
|---|---|---|
| `verdict` | `PASS` / `FAIL` / `ERROR` / `BLOCKED` / `INCONCLUSIVE` | 第 5 节的结论 |
| `reason` | str | 第 5 节的原因码 |
| `message` | str | 给人看的一句话，例如"退票手续费：预期 25，实际 24.5" |
| `checks` | list[Check] | 第 6.1、6.2 节的每一项检查。第 5 节第 1–5 条命中时为空 |

`Check` 的字段：

| 字段 | 说明 |
|---|---|
| `kind` | `http_status`、`error_code`、`assertion` |
| `target` | 断言的观察量 ID；`kind` 为另两种时为 null |
| `op` | 比较运算符 |
| `expected` | 预期值，写成字符串 |
| `actual` | 实际值，写成字符串；没有时为 null |
| `result` | `pass`、`fail`、`unknown` |
| `note` | `unknown` 的原因；其他情况为 null |

`checks` 按以下顺序排列，保证前端每次显示相同：状态码、错误码，然后是断言，断言按模型中的声明顺序。

**结论更正不在这里。** 人工更正结论（UC10）另存在执行记录的 `corrected_verdict` 等字段中，判定函数的输出不被修改。

## 7. 断言表达式

本节细化 SPEC-001 第 4.7 节的白名单，不扩充它的能力。

### 7.1 语法

```text
表达式   = 加减式 | 字符串 | 列表
列表     = "[" 元素 { "," 元素 } "]"        （只能用于 op = in）
元素     = 加减式 | 字符串
加减式   = 乘除式 { ("+" | "-") 乘除式 }
乘除式   = 一元式 { ("*" | "/") 一元式 }
一元式   = [ "-" ] 基本式
基本式   = 数字 | 变量 | 函数调用 | "(" 加减式 ")"
函数调用 = ("min" | "max") "(" 加减式 "," 加减式 ")"
         | "round_to" "(" 加减式 "," 加减式 "," 舍入方式 ")"
舍入方式 = "half_up" | "down" | "up"
数字     = 十进制数字，可带小数点，如 2、0.5、124.80（不支持科学计数法）
变量     = "var." 标识符，必须在 model.variables 中声明
字符串   = 单引号括起，内部不含单引号，不支持转义，如 '已退票'
```

除上述语法以外的写法，一律视为表达式不合法，包括：

- 其他函数、比较运算符、逻辑运算符；
- `min`、`max` 的参数不是恰好两个；
- `eval` 式的任意代码。

### 7.2 计算

- 全部按 Decimal 计算，不用浮点数。
- 除法结果不在中途舍入；只有 `round_to` 会舍入。
- 变量取值按变量类型转换：
  - `int`、`decimal`、`duration` 转为 Decimal；
  - `enum`、`string` 保持字符串，只能直接作为整个表达式的值，不能参与运算。
- `round_to(x, unit, mode)`：先算 `x / unit`，按 `mode` 取整，再乘以 `unit`。`unit` 必须大于 0，否则视为表达式不合法。

| `mode` | 取整方式 | 例（`unit` = 0.5） |
|---|---|---|
| `half_up` | 四舍五入，恰好一半时远离零 | 24.96 → 25.0；6.24 → 6.0；6.25 → 6.5 |
| `down` | 向零取整 | 6.74 → 6.5 |
| `up` | 远离零取整 | 6.26 → 6.5 |

### 7.3 验算

以 TrainLab 黄金文件的票价 124.80 元为例，退票费率四档的计算结果与基线第 8 节、PR #26 中人工核对的数值一致：

| 预期结果 | 手续费表达式的计算过程 | 手续费 | 退款金额 |
|---|---|---|---|
| `out.refund_rate20` | 124.80 × 0.20 = 24.96 → 舍入为 25.0 → max(2, 25.0) = 25.0 → min(124.80, 25.0) = 25.0 | 25.0 | 99.80 |
| `out.refund_rate10` | 12.48 → 12.5 | 12.5 | 112.30 |
| `out.refund_rate5` | 6.24 → 6.0 | 6.0 | 118.80 |
| `out.refund_free` | 字面量 0 | 0 | 124.80 |

## 8. 第 13 周需要读出的观察量

本周只执行 `dom.passenger_count` 和 `dom.refund_lead` 两个字段域（T13.2）。这两个字段域的用例用到下表的预期结果，适配层至少要能读出其中的观察量：

| 预期结果 | 需要的观察量 |
|---|---|
| `out.order_created` | `order.status`、`order.amount`、`order.payment_window_minutes`、`order.locked_seat_count_diff` |
| `out.reject_req_ord_01` | 无断言，只检查状态码和错误码 |
| `out.refund_free`、`out.refund_rate5`、`out.refund_rate10`、`out.refund_rate20` | `refund.fee`、`refund.amount`、`ticket.status`、`seat.status` |
| `out.reject_req_rfd_01` | `refund.new_request_count` |

`var.fare` 由夹具决定，必须写进 `prep.bindings`。

## 9. 判定示例

以下示例供负责人写测试用，也是 T13.2 中测试替身的依据。

| 用例 | 准备与实际 | 结论 | 原因码 |
|---|---|---|---|
| 乘车人数 6（BVA），预期 `out.reject_req_ord_01` | 状态码 422，错误码 `PASSENGER_COUNT_INVALID` | `PASS` | `ALL_CHECKS_PASSED` |
| 同上 | 状态码 201（订单被创建） | `FAIL` | `CHECK_FAILED` |
| 乘车人数 3（ECP），预期 `out.order_created` | 状态码 201，四个观察量都与预期一致 | `PASS` | `ALL_CHECKS_PASSED` |
| 同上 | 状态码 201，但 `observed` 中没有 `order.payment_window_minutes`，其余一致 | `ERROR` | `OBSERVATION_MISSING` |
| 同上 | 状态码 422；`observed` 中没有任何订单观察量 | `FAIL` | `CHECK_FAILED`（第 6 条先于第 8 条） |
| 退票提前 720 分钟，预期 `out.refund_rate20` | `bindings` 中 `var.fare` = 124.80；`refund.fee` 实际为 24.5 | `FAIL` | `CHECK_FAILED` |
| 同上 | `bindings` 中没有 `var.fare` | `ERROR` | `BINDING_MISSING` |
| 同上 | 准备时下单被拒绝，没有拿到客票 | `BLOCKED` | `PREP_PRECONDITION` |
| 同上 | 设置时钟时返回 404（测试模式未开启） | `ERROR` | `PREP_ENVIRONMENT` |
| 任一用例 | 被测请求超时 | `ERROR` | `TRANSPORT` |
| 任一用例，预期结果的断言中写了 `abs(...)` | 其余检查都通过 | `INCONCLUSIVE` | `EXPR_INVALID` |
| 退票提前 720 分钟，`REQ-RFD-02` 处于"需澄清"（v0.3） | 各项检查都通过 | `INCONCLUSIVE` | `REQUIREMENT_UNCLEAR` |
| 退票提前 720 分钟（v0.3） | `bindings` 中没有 `var.fare`，`observed` 中也没有 `seat.status`，其余观察值与预期一致 | `ERROR` | `BINDING_MISSING` |

## 10. 验收

- 判定函数的测试覆盖：第 5 节的 9 条各至少一个用例（第 2 条于第 15 周实现）；第 9 节的全部示例；第 7.2 节三种舍入方式的正数和负数。
- 第 7.3 节的四档手续费计算结果逐项一致。
- 同一输入调用两次，输出完全相同。
- `veriloop.oracle` 只依赖 `veriloop.model`，即 import-linter 契约通过。

## 11. 版本记录

| 版本 | 日期 | 内容 | 批准 |
|---|---|---|---|
| v0.1 | 2026-11-11 | 初稿。负责人确认三项决定：5xx 计为 `FAIL`；`FAIL` 先于表达式问题、表达式问题先于缺值；判定函数不产生 `SKIPPED` | 负责人（2026-11-11，PR #49） |
| v0.2 | 2026-11-26 | 审查 PR #50 时补充第 3 节：准备阶段业务接口返回 5xx 计为 `environment_error`；夹具值只来自基线，被测系统的数据只用于核对。与 PR #50 的实现一致，判定函数的规则不变 | 负责人（2026-11-27，PR #51） |
| v0.3 | 2026-11-28 | 新增第 5 节第 2 条：用例涉及的需求处于"需澄清"时判为 `INCONCLUSIVE` / `REQUIREMENT_UNCLEAR`，判定函数增加参数 `unclear_requirements`，默认为空，第 15 周实现。第 5 节原第 2–8 条顺延为第 3–9 条，文中引用同步修改。明确第 8 条中缺少变量取值和缺少观察量同时出现时报 `BINDING_MISSING`，与 PR #56 的实现一致。第 9 节增加两个示例 | 负责人（2026-11-28，PR #66） |
| v0.4 | 2026-11-29 | 审查 PR #84（T15.2）时补充第 3 节：状态转换、判定表用例的 `inputs` 为空，预期结果引用的输入类变量可以由方法夹具给出并写进 `bindings`，条件是写在夹具定义文件中、注明基线出处，且准备时确实按该取值建立前置状态。判定函数的规则不变 | 负责人（2026-11-29，PR #85） |
