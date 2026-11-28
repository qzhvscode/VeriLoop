# SPEC-005 M1 状态转换推导规则

> 版本：v0.1（2026-11-27）｜状态：**已批准**（负责人，2026-11-28，PR #65）｜起草：主控 AI
> 依据：SPEC-001 v0.2 第 4.5 节（状态机）、第 4.6 节（预期结果）、第 7 节（测试用例契约）；SPEC-002 v0.2 第 6 节（输出字段的通用约定）。
> 范围：第 14 周只规定**状态转换（ST）**。判定表（DT）是 P1，第 15 周另行规定。

## 1. 为什么要先定这份规格

与 SPEC-002 相同：M1 的输出要和负责人手工推导的黄金用例逐项一致，所以覆盖哪些迁移、非法事件怎么取、编号怎么排，必须事先写死。本规格只规定输出，不规定代码怎么写。

覆盖准则采用黑盒测试中状态转换测试的通行做法 `[通行做法]`：

- 每条有效迁移至少测一次，即"0 切换覆盖"（参考资料：ISTQB 基础级大纲"状态转换测试"一节）；
- 用状态—事件表找出所有未定义的组合，各测一次，验证系统拒绝非法事件且不改变状态。

教材第 12 章的具体讲法为 `[待正文核实]`，核实后如有出入，按变更流程修订本规格。

## 2. 输入与输出

```python
# core/src/veriloop/design/state_transition.py（内环，负责人实现）
def derive_state_transitions(model: ConstraintModel, baseline_id: str) -> list[TestCase]: ...


# core/src/veriloop/design/derive.py（内环，负责人实现）
def derive(model: ConstraintModel, baseline_id: str) -> list[TestCase]:
    return derive_ecp_bva(model, baseline_id) + derive_state_transitions(model, baseline_id)
```

- **输入**：已建立基线的约束模型快照和基线 ID。不读数据库、不联网、不调用大模型。
- **输出**：对模型中的每个状态机 `sm.*`，先输出它的全部有效迁移用例，再输出全部非法事件用例；状态机之间按 `id` 的字典序排列。
- **`derive`**：推导接口今后调用 `derive`，ECP、BVA 用例在前，ST 用例在后。ECP、BVA 部分的输出与 SPEC-002 完全相同，已有用例的编号和 `derivation_key` 不变。
- **确定性**：同一快照多次调用，结果完全相同，包括顺序、编号和内容。

## 3. 用例的来源

### 3.1 有效迁移

状态机 `transitions` 中的每条迁移产生一条用例，按迁移在模型中出现的顺序排列。

- 前置状态是迁移的 `source`，施加的事件是迁移的 `event`。
- 预期结果是迁移的 `outcome`。
- 迁移的 `guard` 视为成立。守卫不成立的情形属于等价类或判定表的范围，状态转换用例不覆盖。
- 自迁移（`source` 与 `target` 相同，如 `sm.order/T4`）也是有效迁移，照常产生用例。

### 3.2 非法事件

对每个状态 `s`（按 `states` 中的顺序）和每个事件 `e`（按 `events` 中的顺序），如果没有任何一条迁移满足 `source = s` 且 `event = e`，这个组合就是非法事件，产生一条用例。

- 前置状态是 `s`，施加的事件是 `e`。
- 预期结果：`illegal_events` 中有 `state = s`、`event = e` 的项时，取该项的 `outcome`；否则取状态机的 `illegal_event_outcome`。
- 终态（`final: true`）也要列入。对终态施加事件同样必须被拒绝，例如订单"已支付"后用户取消。

### 3.3 不可观察的状态

状态的 `observable: false` 不影响推导：以它为前置状态的用例照常产生（SPEC-001 第 4.5 节）。执行时如果无法建立这个前置状态，判为 `BLOCKED`，由执行记录说明原因，M1 不需要处理。

## 4. 输出字段的取值

除下表外，其余约定（数值写法、规范化 JSON）与 SPEC-002 第 6 节相同。

| 字段 | 有效迁移 | 非法事件 |
|---|---|---|
| `id` | `TC-<状态机 ID>-ST-<NN>` | 同左，序号接在有效迁移之后 |
| `method` | `ST` | `ST` |
| `constraint` | 状态机 ID | 状态机 ID |
| `requirements` | 状态机的 `refines`，按原顺序 | 同左 |
| `derivation` | `{"kind": "transition", "transition": 迁移 ID, "state": source, "event": event}` | `{"kind": "illegal_event", "state": s, "event": e}`；如果预期来自 `illegal_events`，再加 `"refines": 该项的 refines` |
| `derivation_key` | 规范化 JSON 的 SHA-256 前 12 位，JSON 内容为 `{"constraint", "method", "derivation"}` | 同左 |
| `inputs` | `{}` | `{}` |
| `preconditions` | `["<状态机 ID>: <source>"]` | `["<状态机 ID>: <s>"]` |
| `expected` | 迁移的 `outcome` | 第 3.2 节的预期结果 |
| `baseline` | 输入的基线 ID | 同左 |

- **序号**：`NN` 在同一状态机内从 01 开始，先编有效迁移，再编非法事件。
- **施加哪个事件**：写在 `derivation.event` 中，执行适配层从这里读取。`inputs` 只放变量取值，状态转换用例不涉及变量，所以为空。
- **`requirements` 取整个状态机的 `refines`**，与 SPEC-001 第 7 节"由来源约束的 `refines` 得到"一致。非法事件的专门依据另记在 `derivation.refines` 中，供追溯页显示。

## 5. 例子：`sm.order`

`sm.order` 有 3 个状态（待支付、已支付、已取消）、3 个事件（支付回执、超时、用户取消）、5 条迁移。状态—事件表共 9 格，其中 5 格有迁移，其余 4 格是非法事件，一共 9 条用例：

| 编号 | 种类 | 前置状态 | 事件 | 预期结果 | 依据 |
|---|---|---|---|---|---|
| `TC-sm.order-ST-01` | 有效 | 待支付 | 支付回执 | `out.sm_order_t1` | `sm.order/T1` |
| `TC-sm.order-ST-02` | 有效 | 待支付 | 超时 | `out.sm_order_t2` | `sm.order/T2` |
| `TC-sm.order-ST-03` | 有效 | 待支付 | 用户取消 | `out.sm_order_t3` | `sm.order/T3` |
| `TC-sm.order-ST-04` | 有效 | 已取消 | 支付回执 | `out.sm_order_t4` | `sm.order/T4` |
| `TC-sm.order-ST-05` | 有效 | 已支付 | 支付回执 | `out.sm_order_t5` | `sm.order/T5` |
| `TC-sm.order-ST-06` | 非法 | 已支付 | 超时 | `out.invalid_transition` | 默认结果 |
| `TC-sm.order-ST-07` | 非法 | 已支付 | 用户取消 | `out.reject_req_pay_06` | `illegal_events`，REQ-PAY-06 |
| `TC-sm.order-ST-08` | 非法 | 已取消 | 超时 | `out.invalid_transition` | 默认结果 |
| `TC-sm.order-ST-09` | 非法 | 已取消 | 用户取消 | `out.reject_req_pay_06` | `illegal_events`，REQ-PAY-06 |

`TC-sm.order-ST-07` 的 `derivation` 为：

```json
{"event": "用户取消", "kind": "illegal_event", "refines": ["REQ-PAY-06"], "state": "已支付"}
```

TrainLab 模型的四个状态机按本规格共推导出 39 条用例：

| 状态机 | 状态 × 事件 | 有效迁移 | 非法事件 | 合计 |
|---|---|---|---|---|
| `sm.order` | 3 × 3 | 5 | 4 | 9 |
| `sm.refund_request` | 4 × 4 | 4 | 12 | 16 |
| `sm.seat` | 3 × 4 | 4 | 8 | 12 |
| `sm.ticket` | 2 × 1 | 1 | 1 | 2 |

## 6. 对其他模块的要求

1. **推导接口（T14.3）**：
   - `get_deriver` 改为返回 `derive`；
   - 推导接口对用例的检查（`invalid_case`）目前只接受字段域，要扩展为也接受状态机：`constraint` 是基线中的状态机，`requirements` 等于状态机的 `refines`；
   - `derives` 边对状态机用例照常写入。
2. **执行**：本周的执行适配层不支持 ST 用例，执行时计为 SKIPPED，原因写"暂不支持状态转换用例"。
3. **已推导的基线**：已有执行记录的基线不能重新推导（T13.2）。要演示 ST 用例，需要在新库或没有执行记录的基线上推导。

## 7. 验收

- `sm.order` 的输出与第 5 节的表逐项一致。
- `sm.refund_request` 的 16 条用例与负责人手工推导的黄金文件逐项一致。黄金文件为 `core/tests/golden/trainlab/expected_st.yaml`，由负责人按本规格手工推导，写明"未运行 M1 算法"。
- 其余状态机做性质测试：
  - 有效迁移用例数等于迁移数；
  - 有效迁移与非法事件用例数之和等于"状态数 × 事件数"；
  - 每条用例都有预期结果；
  - 编号不重复；
  - 两次调用结果相同。
- `derive` 输出中的 ECP、BVA 部分与 `derive_ecp_bva` 的输出完全相同。
- `veriloop.design` 只依赖 `veriloop.model`，import-linter 契约保持通过。

## 8. 版本记录

| 版本 | 日期 | 内容 | 批准 |
|---|---|---|---|
| v0.1 | 2026-11-27 | 初稿 | 负责人（2026-11-28，PR #65） |
