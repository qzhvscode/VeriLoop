# SPEC-004 M3 追溯查询与覆盖缺口

> 版本：v0.1（2026-11-27）｜状态：**已批准**（负责人，2026-11-28，PR #65）｜起草：主控 AI
> 依据：RFC-001 第 5.3 节；SPEC-001 第 2 节（`refines`）、第 7 节（测试用例）；数据库设计说明书表 3.9 与第 3.4 节第 3、5 条；需求分析报告第 2.1 节"追溯关系"。
> 范围：第 14 周只规定**正向与反向追溯查询、覆盖缺口**。变更影响分析（UC13）是 P1，第 15 周另行规定。

## 1. 为什么要先定这份规格

M3 是内环模块，由负责人实现（T14.1）；后端 AI 同时要写追溯接口（T14.3），前端 AI 要做追溯页（T14.5）。三方并行，所以图里有哪些点和边、边朝哪个方向、结果怎么排序，必须先写死。

M3 只做图上的计算：输入是一张已经组装好的追溯图，输出是查询结果。它不读数据库，不访问被测系统。图由 `api` 层从数据库组装（第 5 节）。

## 2. 追溯图

### 2.1 节点

| 种类 `kind` | 编号 | 来源 |
|---|---|---|
| `requirement` 需求 | 需求编号，如 `REQ-RFD-02` | 基线快照的 `requirements` |
| `constraint` 约束条目 | 条目编号，如 `dom.refund_lead`、`sm.order` | 基线快照的 `variables`、`domains`、`decision_tables`、`state_machines` |
| `test_case` 测试用例 | 用例编号，如 `TC-dom.refund_lead-ECP-02` | 该基线的 `test_case` 表 |
| `execution` 执行记录 | 执行记录编号 | 该基线全部运行的 `execution` 表 |
| `defect` 缺陷 | 缺陷编号 | 上述执行记录的 `defect` 表 |

一张图只包含一个基线的数据。不同基线的同一需求是不同的节点，比较两个基线属于变更影响分析（P1）。

### 2.2 边

四种边都按"需求 → 缺陷"的方向存放，称为**正向**：

| 种类 `kind` | 源点 → 终点 | 含义 | 来源 |
|---|---|---|---|
| `refines` 精化 | 需求 → 约束条目 | 条目精化了该需求 | 条目的 `refines` 字段，从快照中读出，不存入 `trace_link` |
| `derives` 推导 | 约束条目 → 测试用例 | 用例由该条目推导 | `trace_link`，M1 推导时写入 |
| `verifies` 验证 | 测试用例 → 执行记录 | 该执行记录执行了这条用例 | `trace_link`，T14.3 起在创建执行记录时写入 |
| `detects` 检出 | 执行记录 → 缺陷 | 缺陷由这次执行发现 | `trace_link`，T14.3 起在创建缺陷时写入 |

注意 `refines` 在模型中写作"条目精化需求"，即条目指向需求；在追溯图中把它反过来存放，使四种边方向一致。需求分析报告第 2.1 节的"精化"关联不受影响，只是存放方向的约定。

状态机中 `illegal_events` 自带的 `refines` 不另成边，因为它们所在的状态机已经精化了同样的需求。

### 2.3 数据类型

放在 `core/src/veriloop/model/trace.py`。T14.1 与 T14.3 谁先开工，谁就按下面原样加入；另一方合并后直接使用，不要改动。

```python
from typing import Literal

from veriloop.model.schema import StrictModel

NodeKind = Literal["requirement", "constraint", "test_case", "execution", "defect"]
EdgeKind = Literal["refines", "derives", "verifies", "detects"]


class TraceNode(StrictModel):
    kind: NodeKind
    id: str


class TraceEdge(StrictModel):
    kind: EdgeKind
    source: str
    target: str


class TraceGraph(StrictModel):
    baseline: str
    nodes: list[TraceNode]
    edges: list[TraceEdge]


class ReachedNode(StrictModel):
    kind: NodeKind
    id: str
    depth: int


class TraceResult(StrictModel):
    start: str
    direction: Literal["forward", "backward"]
    nodes: list[ReachedNode]
    edges: list[TraceEdge]


class CoverageGaps(StrictModel):
    requirements_without_constraints: list[str]
    constraints_without_cases: list[str]
    cases_without_executions: list[str]
```

**图的合法性**由 M3 在计算前检查，不合法时抛出 `ValueError` 并说明原因：节点编号不重复；每条边的两端都是图中的节点；边的两端种类与第 2.2 节一致，例如 `derives` 必须从 `constraint` 指向 `test_case`。

## 3. 追溯查询

```python
# core/src/veriloop/trace/query.py（内环，负责人实现）
def trace(
    graph: TraceGraph,
    start: str,
    direction: Literal["forward", "backward"],
    max_depth: int | None = None,
) -> TraceResult: ...
```

### 3.1 规则

1. **起点**：`start` 不在图中时抛出 `KeyError`。`max_depth` 为负数时抛出 `ValueError`；为 `None` 时不限深度。
2. **遍历**：从起点做广度优先遍历。`forward` 沿边的方向走，`backward` 逆着边走。起点的深度为 0，每走一条边深度加 1；深度超过 `max_depth` 的节点不加入结果。
3. **环**：按第 2.2 节的方向，图中不会有环，但实现仍要记录已访问的节点，每个节点只加入结果一次，深度取第一次到达时的值，即最短距离。
4. **结果中的边**：遍历中从已加入结果的节点出发、走到也在结果中的节点的每一条边，都列入 `edges`，包括走到已访问节点的边。`edges` 中的边一律按正向书写，即使是反向查询。

### 3.2 排序

结果必须确定，同一张图、同样的参数，两次调用的结果完全相同：

- `nodes` 按（深度，种类，编号）升序排列。种类的顺序为 `requirement`、`constraint`、`test_case`、`execution`、`defect`。
- `edges` 按（种类，源点，终点）升序排列。种类的顺序为 `refines`、`derives`、`verifies`、`detects`。
- 编号按字符串比较。

### 3.3 例子

TL-B1 中，`dom.refund_lead` 精化 `REQ-RFD-01`、`REQ-RFD-02`，并推导出 ECP、BVA 两组用例。

- 从 `REQ-RFD-02` 正向查询：深度 1 是精化它的条目，含 `dom.refund_lead`；深度 2 是这些条目推导出的用例，含全部 `TC-dom.refund_lead-*`；深度 3 是这些用例的执行记录；深度 4 是缺陷。
- 从某条缺陷反向查询：深度 1 是发现它的执行记录，深度 2 是用例，深度 3 是条目，深度 4 是需求。

## 4. 覆盖缺口

```python
# core/src/veriloop/trace/coverage.py（内环，负责人实现）
def coverage_gaps(graph: TraceGraph) -> CoverageGaps: ...
```

| 字段 | 含义 | 判定方法 |
|---|---|---|
| `requirements_without_constraints` | 没有被任何条目精化的需求 | `requirement` 节点没有出边 `refines` |
| `constraints_without_cases` | 没有推导出用例的条目 | 编号以 `dom.`、`dt.`、`sm.` 开头的 `constraint` 节点没有出边 `derives` |
| `cases_without_executions` | 没有被执行过的用例 | `test_case` 节点没有出边 `verifies` |

说明：

- 变量 `var.*` 不是推导的来源，不计入第二项。
- SKIPPED 不入库（数据库设计说明书第 4.1 节），所以被跳过的用例没有执行记录，会出现在第三项中。这是有意的：用例虽然推导出来了，但没有真正执行过。例如 TL-B1 运行一次后，53 条 SKIPPED 的用例都会列在这里。
- 只看有没有边，不看执行结论。执行过但结论为 ERROR 的用例不算缺口。
- 三个列表都按编号升序排列。

## 5. 对接口的要求（T14.3）

### 5.1 组装追溯图

`api` 层按第 2 节组装 `TraceGraph`：

- 需求和约束条目节点来自基线快照；`refines` 边来自快照中各条目的 `refines`；
- 用例、执行记录、缺陷节点来自对应的表；
- `derives`、`verifies`、`detects` 边来自 `trace_link`，只取该基线的。

组装时跳过 `trace_link` 中端点已不存在的边，并在日志中记一条警告。

### 5.2 接口

先改 `docs/api/openapi.yaml`，再实现。M3 函数通过依赖注入获得；负责人实现之前只放 `raise NotImplementedError`，此时两个接口都返回 501。

| 接口 | 参数 | 返回 | 错误 |
|---|---|---|---|
| `GET /api/baselines/{id}/trace` | `node`（必填）、`direction`（`forward` / `backward`，必填）、`max_depth`（可选） | `TraceResult`，每个节点另加 `label`：需求为原文前 40 个字，条目为 `excerpt` 前 40 个字，用例为预期结果编号，执行记录为有效结论，缺陷为状态 | 基线或节点不存在 404；`direction`、`max_depth` 不合法 422 |
| `GET /api/baselines/{id}/coverage-gaps` | — | `CoverageGaps` | 基线不存在 404 |

`label` 只用于显示，由 `api` 层补充，M3 不需要知道。

## 6. 验收

- 第 3.1 节四条规则、第 3.2 节排序、第 4 节三项缺口，各有单元测试。测试用手工构造的小图，不依赖数据库。
- 图不合法的三种情形（编号重复、边的端点不存在、边的两端种类不对）各有测试。
- 在 TL-B1 的真实追溯图上，从 `REQ-RFD-02` 正向查询能查到全部 `TC-dom.refund_lead-*` 用例。
- `veriloop.trace` 只依赖 `veriloop.model`，import-linter 契约保持通过。

## 7. 版本记录

| 版本 | 日期 | 内容 | 批准 |
|---|---|---|---|
| v0.1 | 2026-11-27 | 初稿 | 负责人（2026-11-28，PR #65） |
