# SPEC-001｜约束模型与测试用例数据契约

> 版本：v0.2（2026-10-29）｜状态：**已批准**（负责人，2026-10-29，PR #23）｜起草：主控 AI｜v0.2 修订内容见第 11 节
> 适用范围：`core/src/veriloop/model/`（领域模型）、M1 测试设计引擎的输入与输出、需求评审与需求基线的数据结构。
> 上位文档：RFC-001 第 3、5 节；ADR-003（分层）、ADR-005（Oracle 契约）、ADR-006（大模型适配层）。若与本文冲突，以 ADR 为准，并提 Issue。

---

## 1. 为什么要先定这份规格

RFC-001 的核心主张是"预期结果只来自评审通过的约束"。约束模型因此同时是三件事：

1. **需求评审的对象**：负责人审的是这份模型，而不是几十条用例；
2. **M1 的唯一输入**：四种黑盒方法都只读约束模型，不读需求原文；
3. **追溯图谱的中间层**：需求 → 约束 → 用例这两条边都由模型中的 ID 建立。

后端 AI（T11.1）、负责人（M1 内环）、前端 AI（需求评审页）三方都依赖这份数据结构，所以先于实现定稿。本文只规定**数据长什么样、哪些检查必须做**；**怎样由约束推导用例**属于 M1 算法，由负责人实现，本文不规定。

## 2. 总体结构

```text
ConstraintModel（一个被测系统的一份模型，带版本）
├── requirements      需求条目（原文 + 编号）
├── variables         变量：可被测试输入控制或观察的量
├── domains           字段域：变量的取值范围与等价划分     → 等价类、边界值
├── decision_tables   判定表：条件组合 → 动作              → 判定表
├── state_machines    状态机：状态、事件、守卫、迁移       → 状态转换
├── outcomes          预期结果：接受（带断言）或拒绝（带错误码）
└── observations      观察量：断言所检查的、可从被测系统观察到的量（v0.2）
```

所有约束条目（变量、字段域、判定表、状态机）都有三项公共信息：

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | str | 全模型唯一，格式见第 3 节 |
| `refines` | list[str] | 精化的需求编号，**至少一个**（追溯图中的"精化"边） |
| `origin` | Origin | 来源：`manual`，或 `llm`（附模型名、提示词版本、生成时间）。对应红线 4 |
| `review` | Review | 评审状态：`draft` / `approved` / `rejected` / `needs_change`，附评审人、时间、意见 |
| `excerpt` | str | 需求原文中支撑该约束的片段，评审时并排显示 |

## 3. 标识符

| 对象 | 格式 | 示例 |
|---|---|---|
| 需求 | 沿用来源文档编号 | `REQ-ORD-01` |
| 变量 | `var.<snake_case>` | `var.passenger_count` |
| 字段域 | `dom.<snake_case>` | `dom.passenger_count` |
| 划分 | `<字段域 ID>#<名称>` | `dom.refund_lead#lt24h` |
| 判定表 | `dt.<snake_case>` | `dt.refund_fee` |
| 判定表条件 / 规则 / 动作 | `C1…`、`R1…`、`A1…`（表内唯一） | `dt.refund_fee/R3` |
| 状态机 | `sm.<snake_case>` | `sm.refund_request` |
| 迁移 | `<状态机 ID>/T<序号>` | `sm.refund_request/T4` |
| 预期结果 | `out.<snake_case>` | `out.reject_passenger_count` |
| 需求基线 | `<项目代号>-B<序号>` | `TL-B1` |
| 测试用例 | 见第 7 节 | `TC-dom.passenger_count-BVA-03` |

ID 一经进入基线不得改名；需要改名时按变更处理（旧 ID 废止、新 ID 新增），以免追溯边断开。

## 4. 各类约束的数据结构

### 4.1 变量 `Variable`

| 字段 | 类型 | 说明 |
|---|---|---|
| `type` | `int` / `decimal` / `date` / `duration` / `enum` / `string` / `bool` | 取值类型 |
| `unit` | str | 单位，如"人""元""天""分钟" |
| `step` | Decimal | 最小可区分步长：`int` 为 1；`decimal` 由需求声明的精度决定（金额 0.01）；`duration` 以分钟计为 1；`date` 以天计为 1。`enum`、`string`、`bool` 不填 |
| `bounds` | Interval \| null | 类型本身允许的范围（如人数不可能为负，取 `[0, +∞)`），用于计算无效类的补集 |
| `values` | list[str] | 仅 `enum`：全部合法枚举值 |
| `definition` | str | 自然语言定义，如"乘车日期 − 今天，按日历日" |
| `control` | `input` / `clock` / `fixture` / `observed` | 测试时如何控制该量：请求字段、拨动可控时钟、选用预置数据、只观察不控制。具体绑定到哪个接口字段，由第 13 周的执行适配层定义，本规格只记录类别 |

**建模约定：比较关系用差值变量表示（v0.2）**。需求比较两个量时（如"余票数 ≥ 乘车人数""回执金额 = 订单金额"），不要写成"符合 / 违反"的二值枚举，而要定义一个数值变量表示二者之差，再给出它的有效区间：

| 需求 | 变量 | 类型与步长 | 有效区间 |
|---|---|---|---|
| REQ-ORD-10 余票数 ≥ 乘车人数 | `var.seat_margin` = 余票数 − 乘车人数 | int，1 | [0, +∞) |
| REQ-PAY-01 回执金额 = 订单金额 | `var.payment_amount_diff` = 回执金额 − 订单金额 | decimal，0.01 | [0, 0] |

二值枚举只能推导出"满足 / 不满足"两条用例；差值变量能让边界值分析推导出"恰好相等""差一个步长"这类最容易出错的边界。只有需求本身就是是非判断时（如"出发站与到达站不同""乘车人是否已实名核验"），才使用二值枚举。

### 4.2 区间 `Interval`

| 字段 | 类型 | 说明 |
|---|---|---|
| `lower`、`upper` | Decimal \| null | null 表示无界 |
| `lower_closed`、`upper_closed` | bool | 是否闭区间，**必须显式填写**，不设默认值 |

区间与 `step` 一起决定边界点。例如 `(0, 1440)` 分钟、步长 1，等价于 `[1, 1439]`。

### 4.3 字段域 `FieldDomain`

| 字段 | 类型 | 说明 |
|---|---|---|
| `variable` | str | 变量 ID |
| `partitions` | list[Partition] | 等价划分，见下表 |
| `on_invalid` | str | 取值落在任何有效划分之外时的预期结果（`out.*`） |
| `on_valid` | str \| null | 取值落在有效划分、且该划分没有自己的 `outcome` 时的预期结果（v0.2）。例如订票请求中各字段的有效类，预期都是"下单成功"（REQ-ORD-11） |

`Partition`：

| 字段 | 类型 | 说明 |
|---|---|---|
| `name` | str | 划分名，如 `valid`、`lt24h` |
| `valid` | bool | 是否有效类 |
| `interval` | Interval \| null | 数值、日期、时长类型使用 |
| `members` | list[str] | 枚举、字符串类型使用：枚举值，或代表值的命名描述（如"17 位数字""校验码错误"） |
| `outcome` | str \| null | 落在本划分时的预期结果；有效类可以不同（如四档退票费率） |

约定：

- 数值类字段域只需列出**有效划分**和需要特别说明的无效划分；其余无效区间是有效区间在 `bounds` 内的补集，由 M1 计算。
- 字符串类（如证件号）无法计算补集，**无效划分必须逐个列出**。
- 同一字段域内的有效划分**不得重叠**（检查项 V4）；允许有空隙，空隙即无效类。
- **每个有效划分都必须有预期结果**：自己的 `outcome`，或字段域的 `on_valid`（检查项 V8，v0.2）。有效类没有预期，推导出的用例就没有 Oracle。有效类的预期由判定表给出时（如四档退票费率由 `dt.refund_fee` 决定），划分的 `outcome` 直接引用判定表中对应动作的预期结果。

### 4.4 判定表 `DecisionTable`

| 字段 | 类型 | 说明 |
|---|---|---|
| `conditions` | list[Condition] | 条件：`id`、`text`、取值集合 `values`（布尔条件为 `[是, 否]`；也可直接引用一个字段域的划分名） |
| `actions` | list[Action] | 动作：`id`、`text`、`outcome`（`out.*`） |
| `rules` | list[Rule] | 评审人写下的规则：`id`、`when`（条件 ID → 取值或取值列表；未出现的条件即无关项"—"）、`then`（动作 ID 列表） |
| `infeasible` | list[dict] | 不可行的条件组合（部分赋值），如 `{C2: 是, C3: [ge192h, 48to192h, 24to48h, lt24h]}` |

评审人写的是**合并后的规则**；展开、剔除不可行组合、检查规则之间是否冲突或遗漏、再合并，都是 M1 判定表算法的工作（RFC-001 第 5.1 节）。模型层只检查引用是否有效（检查项 V6）。

### 4.5 状态机 `StateMachine`

| 字段 | 类型 | 说明 |
|---|---|---|
| `entity` | str | 所描述的实体，如"退票申请" |
| `states` | list[State] | `name`、`initial`、`final`、`observable`（能否从外部观察到该状态，见下） |
| `events` | list[str] | 事件名 |
| `transitions` | list[Transition] | `id`、`source`、`event`、`guard`（文字 + 需求编号）、`target`、`outcome` |
| `illegal_event_outcome` | str | 默认的非法事件结果：对某状态施加未定义迁移的事件时的预期（如 `out.invalid_transition`）；按基线"非法事件不得改变状态" |
| `illegal_events` | list[IllegalEvent] | 按"状态 + 事件"覆盖默认结果（v0.2）：`state`、`event`、`outcome`、`refines`（规定该结果的需求编号） |

**需求对非法事件规定了专门结果时，必须用 `illegal_events` 写明，不能落到默认结果上**。以 TrainLab 为例：

| 状态机 | 状态 | 事件 | 预期 | 依据 |
|---|---|---|---|---|
| `sm.order` | 已支付、已取消 | 用户取消 | `ORDER_NOT_CANCELLABLE`（409） | REQ-PAY-06 |
| `sm.ticket` | 已退票 | 退票受理 | `REFUND_NOT_ALLOWED`（422） | REQ-RFD-01 |
| `sm.refund_request` | 退款成功 | 重试 | `INVALID_TRANSITION`（409，即默认结果） | 基线第 0 节 |

有些事件在外部无法直接施加（如席位的"支付成功"由订单支付间接引起）。这类组合 M1 仍可推导，执行时无法建立前置条件的判为 `BLOCKED`，不需要从模型中删除。

`observable: false` 用于记录**可测试性限制**。例如基线 v1.3 规定退款结果立即返回（REQ-RFD-05），"退款处理中"在外部永远观察不到。M1 可以经过这类状态，但不能把它作为断言目标。这条信息本身就是需求评审的产出，应在评审意见中说明。

### 4.6 预期结果 `Outcome`

| 字段 | 类型 | 说明 |
|---|---|---|
| `kind` | `accept` / `reject` | 接受或拒绝 |
| `error_code` | str | `reject` 必填，如 `PASSENGER_COUNT_INVALID` |
| `http_status` | int | `reject` 必填，如 422 |
| `assertions` | list[Assertion] | `accept` 时对结果的断言：`target`（被观察的量，如 `refund.fee`）、`op`（`eq` / `ne` / `in`）、`expr`（表达式，见第 4.7 节） |

**预期只能写在这里。** M1、M2 都不得在别处构造预期值（红线 1）。约束缺失或有歧义导致写不出 `Outcome` 时，相关用例的判定结论是 `INCONCLUSIVE`（ADR-005）。

**断言要覆盖需求的全部可观察后果**（v0.2）。例如受理退票（REQ-RFD-04）的后果有手续费、退款金额、客票状态、席位状态四项；只断言手续费，其余三项出错也发现不了。

### 4.6.1 观察量 `Observation`（v0.2）

断言的 `target` 必须是模型顶层 `observations` 中声明过的观察量。观察量是执行时能从被测系统读到的值，具体从哪个接口字段或页面元素读取，由第 13 周的执行适配层实现。

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | str | `<对象>.<属性>`，如 `order.amount`、`refund.fee` |
| `type` | 同变量类型 | 值的类型，决定比较方式（金额按 Decimal 比较） |
| `definition` | str | 含义；派生量写明计算方法 |

表达式只支持数值运算，不支持日期时间运算。需要断言时间关系时，声明一个**派生观察量**，由适配层计算后再断言。例如 REQ-ORD-11"支付截止时间 = 下单时间 + 15 分钟"：

```yaml
observations:
  - {id: order.payment_window_minutes, type: duration, definition: 支付截止时间 − 下单时间，单位分钟}
outcomes:
  - id: out.order_created
    kind: accept
    assertions:
      - {target: order.status, op: eq, expr: "'待支付'"}
      - {target: order.amount, op: eq, expr: "var.fare * var.passenger_count"}
      - {target: order.payment_window_minutes, op: eq, expr: "15"}
```

### 4.7 断言表达式

断言中需要计算的预期值（如退票手续费）用受限表达式书写，**不使用 `eval`**：

- 字面量：十进制数（按 `Decimal` 计算，不用浮点）、字符串；
- 变量：变量 ID，如 `var.fare`；
- 运算：`+ - * /`、括号；
- 函数白名单：`min(a, b)`、`max(a, b)`、`round_to(x, unit, mode)`，其中 `mode` 为 `half_up` / `down` / `up`。

例：基线 REQ-RFD-03 的舍入规则"尾数 < 0.25 舍去，0.25 ≤ 尾数 < 0.75 计为 0.5，≥ 0.75 进为 1"，等价于按 0.5 元四舍五入，5% 档写作 `round_to(var.fare * 0.05, 0.5, half_up)`。用基线第 8 节的票价表验算：6.24 → 6.0，6.25 → 6.5，6.74 → 6.5，6.75 → 7.0，与基线一致。

## 5. 模型校验（必须实现，加载时全部执行）

校验失败时返回**全部**错误（不是遇到第一个就停），每条错误带路径，例如 `dt.refund_fee/R4.when.C3: 未知取值 lt12h`。

| 编号 | 检查 |
|---|---|
| V1 | 所有 ID 唯一，格式符合第 3 节 |
| V2 | 每个约束条目的 `refines` 非空，且引用的需求编号存在 |
| V3 | 区间合法：`lower ≤ upper`；开闭标记已填写；区间在变量 `bounds` 之内；有效划分按 `step` 离散化后至少含一个取值 |
| V4 | 同一字段域的有效划分互不重叠（按 `step` 离散化后判断） |
| V5 | `decimal`、`duration`、`date`、`int` 变量填写了 `step`；`enum` 变量填写了 `values` |
| V6 | 判定表中规则引用的条件、取值、动作都已声明；`infeasible` 引用的条件与取值都已声明 |
| V7 | 状态机恰有一个初始状态；迁移引用的状态与事件都已声明；`illegal_events` 引用的状态与事件都已声明，且该"状态 + 事件"不是已定义的迁移 |
| V8 | 所有 `outcome` 引用存在；`reject` 带 `error_code` 与 `http_status`；每个有效划分都能得到预期结果（自己的 `outcome` 或字段域的 `on_valid`） |
| V9 | 表达式只使用白名单语法，引用的变量都已声明；断言的 `target` 都在 `observations` 中声明 |
| V10 | **建立基线时**：所有条目的评审状态为 `approved`；`origin.kind = llm` 的条目若未经评审，拒绝建立基线（红线 4） |

不属于模型校验、而属于 M1 分析的检查：判定表的完整性与冲突、状态可达性、无效类补集。这些由负责人在 M1 中实现，结果作为"评审发现"反馈给需求评审。

## 6. 需求基线与变更

| 对象 | 关键字段 | 规则 |
|---|---|---|
| `Baseline` | `id`、`parent`、`created_at`、`approved_by`、`change_request`、`content_hash`、`snapshot` | 快照为规范化 JSON（键排序、Decimal 以字符串表示、UTF-8），`content_hash` 为其 SHA-256。**基线不可修改**，改动只能产生新基线 |
| `ChangeRequest` | `id`（`CR-<序号>`）、`problem`、`change`、`affected`（需求编号）、`from_baseline`、`to_baseline` | 格式沿用 `docs/trainlab/业务规则基线.md` 第 10 节的变更说明 |
| `ReviewRecord` | `item_id`、`decision`、`reviewer`、`at`、`comment` | 每次评审动作一条，只追加不修改 |

**建立基线的规则（v0.2）**：

- 同一模型的第一个基线可以不填 `parent` 和 `change_request`；此后建立的基线**必须**填写二者，且 `parent` 必须是同一模型已有的基线（需求获取报告 UC05）。
- 内容未变、只追加了评审记录时，也可以建立新基线（例如换人复核），但差异中不计为内容修改，见下。

**基线差异（v0.2）**：两个基线之间的差异是 M3 变更影响分析的输入，分两类报告：

| 类别 | 含义 | 比较方式 |
|---|---|---|
| `added`、`removed`、`modified` | 内容变化 | 比较条目时**忽略** `review` 与 `origin`；只有内容变化才计入 `modified` |
| `review_changed` | 只有评审信息变化 | 内容相同、`review` 不同的条目 |

M3 只把内容变化作为影响分析的起点，评审信息变化只用于展示。否则一次复核就会让下游所有用例被误判为"受影响"。

## 7. M1 输出：测试用例契约

这是 M1 与 M2、M3 之间的接口，字段对应 ADR-005 的 Oracle 契约。

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | str | `TC-<约束 ID>-<方法>-<两位序号>`，方法为 `ECP` / `BVA` / `DT` / `ST` |
| `method` | str | 等价类划分、边界值分析、判定表、状态转换 |
| `constraint` | str | 来源约束 ID（追溯图中的"推导"边） |
| `requirements` | list[str] | 由来源约束的 `refines` 得到，不单独填写 |
| `derivation` | dict | 推导依据：所覆盖的划分、边界点（如"上边界 + 1"）、判定表规则或状态迁移的 ID |
| `derivation_key` | str | 推导依据的规范化 JSON 的 SHA-256 前 12 位，用于在两个基线之间识别"同一条用例" |
| `inputs` | dict[str, str] | 变量 ID → 取值（字符串形式，避免浮点误差） |
| `preconditions` | list[str] | 前置状态，如 `sm.refund_request: 退款失败` |
| `expected` | str | 预期结果 ID（`out.*`），连同其断言一起引用，不复制数值 |
| `baseline` | str | 推导所依据的基线 ID |

**确定性要求**：同一基线、同一版本的 M1，必须产生完全相同的用例列表（顺序、ID、内容）。黄金测试据此逐项比对。

## 8. 持久化与接口（第 11 周范围）

- **领域模型**（`core/src/veriloop/model/`）：Pydantic v2 模型 + 第 5 节校验 + 第 4.7 节表达式求值 + YAML 读写 + 规范化 JSON 与哈希。不依赖数据库、网络和大模型。
- **持久化**（`api/src/veriloop_api/db/`）：SQLAlchemy 2，表为 `requirement`、`constraint_item`（条目内容存 JSON 列）、`review_record`、`baseline`、`change_request`、`trace_link`；迁移用 Alembic。单元测试用 SQLite，MySQL 8 通过环境变量配置（ADR-002）。
- **接口**：先在 `docs/api/openapi.yaml` 中定义，再实现。第 11 周只需：导入模型（YAML）、查询需求与条目、提交评审意见、校验、建立基线、查询基线。
- **大模型抽取**（`veriloop.extraction`）不在第 11 周范围；但其输出必须是本规格的 `ConstraintModel` 草稿（`origin.kind = llm`、`review.status = draft`）。

## 9. 示例：TrainLab 片段

完整的 TrainLab 约束模型由后端 AI 按基线 v1.4 编写为 `core/tests/golden/trainlab/model.yaml`，**由负责人评审后才可作为黄金测试的输入**。下面的片段只用于说明格式。

```yaml
requirements:
  - id: REQ-ORD-01
    text: 一个订单的乘车人数为 1–5 人
  - id: REQ-RFD-02
    text: 手续费率：h ≥ 192（8 天）为 0；48 ≤ h < 192 为 5%；24 ≤ h < 48 为 10%；h < 24 为 20%

variables:
  - id: var.passenger_count
    type: int
    unit: 人
    step: 1
    bounds: {lower: 0, lower_closed: true, upper: null, upper_closed: false}
    definition: 订票请求中乘车人列表的人数
    control: input
    refines: [REQ-ORD-01]
  - id: var.refund_lead
    type: duration
    unit: 分钟
    step: 1
    bounds: {lower: null, lower_closed: false, upper: null, upper_closed: false}
    definition: 开车时间 − 退票申请时间（基线以小时表述，精确到分钟；47 小时 59 分 = 2879 分钟）
    control: clock
    refines: [REQ-RFD-01, REQ-RFD-02]

domains:
  - id: dom.passenger_count
    variable: var.passenger_count
    refines: [REQ-ORD-01]
    excerpt: 一个订单的乘车人数为 1–5 人
    partitions:
      - name: valid
        valid: true
        interval: {lower: 1, lower_closed: true, upper: 5, upper_closed: true}
    on_valid: out.order_created          # v0.2：有效类的预期（REQ-ORD-11），定义见第 4.6.1 节
    on_invalid: out.reject_passenger_count
  - id: dom.refund_lead
    variable: var.refund_lead
    refines: [REQ-RFD-01, REQ-RFD-02]
    partitions:
      - {name: ge192h,   valid: true, interval: {lower: 11520, lower_closed: true,  upper: null,  upper_closed: false}}
      - {name: 48to192h, valid: true, interval: {lower: 2880,  lower_closed: true,  upper: 11520, upper_closed: false}}
      - {name: 24to48h,  valid: true, interval: {lower: 1440,  lower_closed: true,  upper: 2880,  upper_closed: false}}
      - {name: lt24h,    valid: true, interval: {lower: 0,     lower_closed: false, upper: 1440,  upper_closed: false}}
    on_invalid: out.reject_refund_not_allowed

outcomes:
  - id: out.reject_passenger_count
    kind: reject
    error_code: PASSENGER_COUNT_INVALID
    http_status: 422
  - id: out.refund_rate_5pct          # 48 ≤ h < 192 档
    kind: accept
    assertions:
      - {target: refund.fee, op: eq, expr: "min(var.fare, max(2, round_to(var.fare * 0.05, 0.5, half_up)))"}
      - {target: refund.amount, op: eq, expr: "var.fare - min(var.fare, max(2, round_to(var.fare * 0.05, 0.5, half_up)))"}
      - {target: ticket.status, op: eq, expr: "'已退票'"}
      - {target: seat.status, op: eq, expr: "'可售'"}
```

（片段省略了 `origin`、`review` 两项公共字段，以及 `observations` 中对 `refund.fee` 等观察量的声明。）`out.refund_rate_5pct` 的一条表达式同时体现了 REQ-RFD-03 的舍入、最低 2 元和不高于票价三条规定；判定表中的条件 C4、C5 决定用例要走到其中哪一个分支，预期值仍由同一表达式给出。

## 10. 编写本规格时发现的需求问题

按教材 4.6 节评审用例模型的要求，评审关注需求的正确性、完整性和可行性 `[教材正文确认 p.116]`。把基线 v1.3 编码为约束模型时，发现以下两处问题，均已由负责人决定：

1. **判定表视角缺一个动作**：基线第 5 节"判定表视角"列出的动作是"拒绝 / 受理并按费率收费 / 受理并按 2 元收费 / 受理免费"，但 REQ-RFD-03 还规定"手续费不高于票价"。票价低于 2 元时（如 S5101 二等座 1.50 元，基线第 8 节已为此设计了数据），手续费应为票价本身，这对应第五个动作"受理并按票价收费"，需要第五个条件"票价是否低于 2 元"。规则正文（REQ-RFD-03）本身完整，缺的只是供 M1 参考的判定表说明。**处理**：已通过 CR-004 修订第 5 节"判定表视角"一段（基线 v1.4，PR #20），规则编号、数值与错误码不变。
2. **"退款处理中"不可观察**：CR-003 后退款结果立即返回，外部永远看不到"退款处理中"。这不是缺陷，但状态转换测试无法断言该状态。**处理**：不改基线，在约束模型中将该状态标为 `observable: false`，并在需求获取报告中作为可测试性分析的实例说明。

## 11. 版本记录

| 版本 | 日期 | 变更 | 批准 |
|---|---|---|---|
| v0.1 | 2026-10-29 | 初稿 | 负责人（2026-10-29，PR #19） |
| v0.2 | 2026-10-29 | 审查 PR #22（T11.1）时发现规格表达力不足，导致 TrainLab 模型部分预期错误或缺失。修订：状态机增加 `illegal_events`；字段域增加 `on_valid`，有效划分必须有预期；新增观察量 `observations`；比较关系用差值变量表示；断言须覆盖全部可观察后果；V3、V7、V8、V9 相应扩充；非首个基线须关联父基线与变更请求；基线差异忽略评审信息 | 负责人（2026-10-29，PR #23） |
