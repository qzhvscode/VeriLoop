# SPEC-007 M3 需求变更影响分析

> 版本：v0.2（2026-11-30）｜状态：**已批准**（负责人，2026-11-30，PR #88；v0.1 见 PR #82）｜起草：主控 AI
> 依据：
> - RFC-001 第 5.3 节（影响分析与召回率、误报率）；
> - 需求获取报告 UC13；
> - SPEC-001 第 4.6、4.7 节（预期结果与表达式）、第 6 节（基线差异）、第 7 节（`derivation_key`）；
> - SPEC-004（追溯图）。
>
> 范围：比较同一模型的两个基线，找出受影响的约束、用例和缺陷，并给出新基线上需要回归的用例。

## 1. 为什么要先定这份规格

影响分析是 M3 的第二个功能，由负责人实现（T15.1）。后端 AI 要写影响分析接口（T15.3），前端 AI 要做影响分析页和"在新基线上回归"（T15.5）。

三方并行，所以以下几件事必须先写死：
- 从哪些变化出发；
- 沿哪些关系走；
- 什么算"可疑用例"；
- 回归哪些用例；
- 结果怎么排序。

和 SPEC-004 一样，M3 只做计算：输入由 `api` 层从数据库组装好，M3 不读数据库，不访问被测系统。

## 2. 输入与输出

```python
# core/src/veriloop/trace/impact.py（内环，负责人实现）
def analyze_impact(
    old: ConstraintModel,
    new: ConstraintModel,
    old_graph: TraceGraph,
    old_cases: list[TestCase],
    new_cases: list[TestCase],
    max_depth: int | None = None,
) -> ImpactResult: ...
```

| 参数 | 含义 |
|---|---|
| `old`、`new` | 旧基线、新基线的快照 |
| `old_graph` | 旧基线的追溯图，按 SPEC-004 第 5 节组装，包含执行记录和缺陷 |
| `old_cases`、`new_cases` | 两个基线已推导的用例；没推导过就传空列表 |
| `max_depth` | 遍历深度上限，`None` 表示不限 |

数据类型加在 `core/src/veriloop/model/trace.py` 中。T15.1 与 T15.3 谁先开工，谁就按下面原样加入：

```python
ChangeGroup = Literal[
    "requirement",
    "variable",
    "domain",
    "decision_table",
    "state_machine",
    "outcome",
    "observation",
]


class ChangedItem(StrictModel):
    id: str
    group: ChangeGroup
    change: Literal["added", "removed", "modified"]


class SuspiciousCase(StrictModel):
    id: str
    status: Literal["affected", "obsolete"]
    path: list[str]


class ImpactResult(StrictModel):
    from_baseline: str
    to_baseline: str
    identical: bool
    changes: list[ChangedItem]
    review_changed: list[str]
    constraints: list[str]
    suspicious_cases: list[SuspiciousCase]
    defects: list[str]
    regression_case_ids: list[str]
    truncated: bool
```

**输入检查**：以下任一情况抛出 `ValueError`：
- `old_graph.baseline` 与 `old_cases` 中用例的 `baseline` 不一致；
- `new_cases` 中有用例的 `baseline` 不一致；
- `old_graph` 不合法（按 SPEC-004 第 2.3 节检查）；
- `max_depth` 为负数。

## 3. 第一步：基线差异

用 `veriloop.model.codec.baseline_diff` 比较两个快照，口径见 SPEC-001 第 6 节。

| 结果字段 | 取值 |
|---|---|
| `changes` | `added`、`removed`、`modified` 中的每个编号各一项。`group` 按编号在快照中所在的分组确定：删除的条目查旧快照，其余查新快照。按（`group` 在 `ChangeGroup` 中的顺序，`id`）升序排列 |
| `review_changed` | 原样取差异中的 `review_changed`，只用于展示，不作为影响分析的起点 |
| `identical` | `changes` 为空时为 `true`。这时 `review_changed` 照常给出，其余结果全为空，`truncated` 为 `false`（UC13 扩展 2a）（v0.2 明确） |

只有在旧基线中存在的变化（`modified`、`removed`）才作为遍历的起点。新增的条目在旧基线里没有下游，它们的影响体现在第 6 节的回归用例中。

## 4. 第二步：两类关系

遍历沿两类关系进行，方向都是"从原因到结果"。

### 4.1 追溯边

`old_graph` 中的四种正向边：`refines`、`derives`、`verifies`、`detects`，见 SPEC-004 第 2.2 节。

### 4.2 依赖边

由旧快照和 `old_cases` 计算，不存入数据库：

| 源点 → 终点 | 条件 |
|---|---|
| 变量 → 字段域 | 字段域的 `variable` 是该变量 |
| 变量 → 预期结果 | 预期结果中有断言的 `expr` 引用了该变量。引用关系按 SPEC-001 第 4.7 节的语法解析得到，不用字符串匹配 |
| 观察量 → 预期结果 | 预期结果中有断言的 `target` 是该观察量 |
| 预期结果 → 测试用例 | 用例的 `expected` 是该预期结果 |

`veriloop.model` 目前没有对外提供"列出表达式引用的变量"的函数。负责人实现时，在 `veriloop/model/expression.py` 中加一个公开函数 `referenced_variables(expr: str) -> set[str]`，复用现有的解析器。

### 4.3 为什么分两类

依赖边只在**真正变化的条目**处才往下走。追溯边则在所有到达的节点处都往下走。

以 TrainLab 为例：`var.fare` 精化了 REQ-RFD-02。修改 REQ-RFD-02 的原文时，`var.fare` 本身没有变。如果从 `var.fare` 继续沿依赖边走，会经过 `out.order_created` 把下单类的用例都牵进来。用 TL-B1 的 118 条用例计算，可疑用例会从 17 条膨胀到 40 条，多出来的全是误报。

规定如下：
- 节点被标为**依赖活跃**，有两种情况：它是起点；或者它第一次被到达时，经过的是一条从依赖活跃节点出发的依赖边。
- 依赖边只从依赖活跃的节点出发；追溯边从任何已到达的节点出发。

## 5. 第三步：遍历

从全部起点出发，做多源广度优先遍历：

1. 起点按 `id` 升序入队，深度为 0，没有前驱。
2. 取出节点 n，候选终点包括两部分：n 的追溯边终点；如果 n 依赖活跃，再加上 n 的依赖边终点。
   - 候选按 `id` 升序处理。同一终点既能经追溯边、又能经依赖边到达时，按依赖边处理。
3. 终点还没有到达过时，记下它的深度（n 的深度 + 1）、前驱（n）和是否依赖活跃，然后入队。
   - 深度超过 `max_depth` 的终点不加入结果，并把 `truncated` 置为 `true`。
4. 每个节点只到达一次，深度取第一次到达时的值。

**影响路径**：从用例沿前驱一直回溯到起点，再反转，就得到从起点到用例的编号列表，起点在前、用例在后。

规则同 SPEC-004：队列先进先出，候选按编号排序，所以同一输入的路径完全确定。

## 6. 第四步：结果

| 字段 | 取值 | 排序 |
|---|---|---|
| `constraints` | 到达的节点中，属于旧追溯图 `constraint` 类的编号，包括起点中的约束条目 | `id` 升序 |
| `suspicious_cases` | 到达的节点中，属于旧追溯图 `test_case` 类的用例，见下 | `id` 升序 |
| `defects` | 到达的节点中，属于旧追溯图 `defect` 类的编号 | `id` 升序 |
| `regression_case_ids` | 新基线中需要回归的用例，见下 | 按 `new_cases` 的原顺序 |

**可疑用例的状态**：
- **`affected`**：新基线中有 `derivation_key` 相同的用例，即这条用例在新基线中还在，但受到了影响；
- **`obsolete`**：新基线中没有对应的用例，即这条用例已经不存在。

**回归用例**：新基线中满足以下任一条件的用例：
1. 它的 `derivation_key` 不在 `old_cases` 中，即新增的用例或推导依据变了的用例；
2. 它的 `derivation_key` 与某条 `affected` 可疑用例相同。

**`old_cases` 为空时**，即旧基线没有推导过用例，`regression_case_ids` 为空列表（v0.2）。没有旧用例可比，就无法确定回归范围。如果按第 1 条，新基线的全部用例都会被选中，看起来像"全部需要回归"，其实只是缺少比较依据。这时应当对新基线做一次完整运行，由接口用 `old_baseline_derived` 告诉前端（第 9 节）。

`derivation_key` 是 SPEC-001 第 7 节规定的"在两个基线之间识别同一条用例"的依据。推导依据没变、也没被波及的用例不回归。

执行记录到达后会继续走向缺陷，但执行记录本身不出现在结果中。

## 7. 例子

以 TL-B1 当前的 118 条用例（不含判定表用例）为旧基线，计算几种假设的变更：

| 变更 | 起点 | 可疑用例 | 例：影响路径 |
|---|---|---|---|
| 修改 REQ-RFD-02 的原文 | REQ-RFD-02 | `dom.refund_lead` 的 17 条。到达的约束：`dom.refund_lead`、`dt.refund_fee`、`var.fare`、`var.refund_lead` | `REQ-RFD-02 → dom.refund_lead → TC-dom.refund_lead-BVA-01` |
| 修改 `out.refund_rate10` 的断言 | `out.refund_rate10` | 4 条：`TC-dom.refund_lead-BVA-05`、`BVA-06`、`BVA-07`、`ECP-03` | `out.refund_rate10 → TC-dom.refund_lead-BVA-05` |
| 修改 `var.fare` | `var.fare` | 37 条，因为票价出现在 8 个预期结果的断言中 | `var.fare → out.order_created → TC-dom.identity_valid-ECP-01` |

第一行中，`var.fare` 是经追溯边到达的，不是依赖活跃节点，所以不会再牵出下单类用例（第 4.3 节）。判定表用例加入后，第一行还会多出 `dt.refund_fee` 的 8 条。

这些数字由主控 AI 用脚本按本规格算出，只作为对照。

## 8. 召回率与误报率

按 RFC-001 第 5.3 节，用固定的"变更 + 受影响用例真值"度量影响分析的准确程度：

- P 是 `suspicious_cases` 的编号集合，包括 `affected` 和 `obsolete` 两种；T 是负责人手工列出的真值集合。
- **召回率** = |P ∩ T| ÷ |T|；T 为空时不计算。
- **误报率** = |P − T| ÷ |P|；P 为空时记为 0。

负责人在 `core/tests/golden/trainlab/` 中准备至少两组变更（T15.1）：
- 一组只改需求原文；
- 一组改预期结果或变量。

每组手工写出 T。测试断言召回率为 1，即真正受影响的用例一条都不能漏；误报率在 PR 中如实报告。真值必须手工确定，不能用 `analyze_impact` 的输出反推。

## 9. 接口

先改 `docs/api/openapi.yaml`，再实现。M3 函数通过依赖注入获得；负责人实现之前，函数里只放 `raise NotImplementedError`，此时接口返回 501。

`GET /api/baselines/{id}/impact?against={old_id}&max_depth=`

- **`id` 与 `against`**：`id` 是新基线，`against` 是旧基线。两者必须属于同一模型，但不要求有父子关系，因为 UC13 允许比较任意两个基线。
- **返回**：`ImpactResult` 原样返回，另加两个字段，供页面显示：
  - `defect_status`：从缺陷编号到当前状态的映射；
  - `old_baseline_derived`：旧基线是否推导过用例（v0.2）。

| 情形 | 状态码 |
|---|---|
| 基线不存在 | 404 |
| `against` 缺失，与 `id` 相同，或两个基线不属于同一模型 | 422 |
| `max_depth` 为负数 | 422 |
| 新基线尚未推导用例，此时无法给出回归用例 | 409 |
| M3 未实现 | 501 |
| M3 抛出 `ValueError`（数据不一致） | 500，并记日志 |

**判断顺序**（v0.2）：依次检查 404、422；然后用 `baseline_diff` 比较两个快照，内容无差异时直接返回 200 和 `identical: true` 的结果，不要求新基线已推导，也不调用 M3；有差异时，再检查 409，最后调用 M3（501、500）。

无差异只需要比较快照，不涉及影响分析，所以放在 409、501 之前。这样即使 M3 尚未实现，UC13 扩展 2a（"无差异，用例结束"）也能演示。

旧基线没有推导过用例时照常计算，`old_cases` 为空。结果中只有变化和到达的约束，`regression_case_ids` 为空（第 6 节），`old_baseline_derived` 为 `false`。

**回归**：前端用 `regression_case_ids` 调用现有的 `POST /api/baselines/{id}/runs`（请求体带 `case_ids`），在新基线上发起运行。不新增运行接口。当前执行适配层不支持的用例照常计为 SKIPPED。

## 10. 验收

- `added`、`removed`、`modified` 三类变化各有测试；四种依赖边各有测试；第 4.3 节"依赖边只从变化的条目出发"有测试；测试用手工构造的小模型。
- `affected` 和 `obsolete` 两种状态、两条回归规则、`old_cases` 为空时回归为空、`max_depth` 截断与 `truncated`、`identical` 各有测试。
- 在负责人准备的黄金变更上，召回率为 1，误报率写进 PR。
- 5000 个节点以内的图，分析在 2 秒内完成（UC13 非功能需求），用构造的图测一次。
- 同一输入两次调用，结果完全相同。
- `veriloop.trace` 只依赖 `veriloop.model`，import-linter 契约保持通过。

## 11. 版本记录

| 版本 | 日期 | 内容 | 批准 |
|---|---|---|---|
| v0.1 | 2026-11-29 | 初稿 | 负责人（2026-11-29，PR #82） |
| v0.2 | 2026-11-30 | 审查 PR #87（T15.3 契约）时明确三处：`old_cases` 为空时回归用例为空，接口增加 `old_baseline_derived`；`identical` 时 `review_changed` 照常给出；无差异的判断先于 409、501。其他规则不变 | 负责人（2026-11-30，PR #88） |
