# SPEC-008 度量口径

> 版本：v0.2（2026-12-01）｜状态：**已批准**（负责人，2026-12-01，PR #92；v0.1 见 PR #82）｜起草：主控 AI
> 依据：需求获取报告 UC14；RFC-001 第 2 节第 3 条（方法学覆盖可度量）、第 4 节（度量与报告）；概要设计说明书第 2.4.3 节（度量统计器）；SPEC-002、SPEC-005、SPEC-006（各方法的覆盖项）；SPEC-003（六类结论）。
> 范围：第 15 周规定需求覆盖率、方法学覆盖率、结论与缺陷统计，以及与上一次运行的对比。缺陷检出率、执行成本和实验看板属于第 16 周。

## 1. 为什么要先定这份规格

UC14 要求"指标的计算口径在报告中注明"。如果口径不先写死：
- 后端 AI（T15.4）和前端 AI（T15.5）可能各算各的；
- 同一个指标在度量页、系统测试计划和结项报告里，可能对不上。

统计在 `api` 层完成，不属于内环。统计只读取已有数据，不调用 M1 去重新推导，也不访问被测系统。

## 2. 基本约定

- **统计范围**：一个基线，加上该基线的一次运行。
- **覆盖项**：每个指标都是"覆盖项"的计数，分两个层面：
  - **设计层面**：覆盖项至少有一条用例。
  - **执行层面**：覆盖项至少有一条用例，在这次运行中的**有效结论**是 PASS 或 FAIL。有效结论指有更正时取更正后的结论（T14.3）。
- **不算执行覆盖的结论**：ERROR、BLOCKED、INCONCLUSIVE、SKIPPED 和未判定。原因是这些情况下，被测系统的行为没有被真正检验到。这就是 UC14 业务规则中"资源类错误不计入需求覆盖统计"的具体化。
- **比例的写法**：

  ```json
  {"covered": 4, "total": 26, "ratio": "0.1538", "definition": "……"}
  ```

  - `ratio` 是 `covered ÷ total`，按 Decimal 计算，四舍五入保留 4 位小数，写成字符串；
  - `total` 为 0 时，`ratio` 为 `null`；
  - `definition` 是本规格第 3、4 节给出的口径说明，原文照抄。

## 3. 需求覆盖率

覆盖项是基线快照 `requirements` 中的每一条需求。

| 层面 | 已覆盖的需求 | `definition` |
|---|---|---|
| 设计 | 该基线的用例中，至少有一条的 `requirements` 包含这条需求 | 基线中至少有一条推导用例的需求数 ÷ 基线需求总数 |
| 执行 | 本次运行中，至少有一条有效结论为 PASS 或 FAIL 的用例，其 `requirements` 包含这条需求 | 本次运行中至少有一条用例得出 PASS 或 FAIL 的需求数 ÷ 基线需求总数；ERROR、BLOCKED、INCONCLUSIVE、SKIPPED 不计入 |

## 4. 方法学覆盖率

共五行，按下表顺序返回。`key` 是固定的英文标识，供前端区分各行。

| `key` | 方法 | 覆盖项（分母） | 一条用例对应哪个覆盖项 | `definition` |
|---|---|---|---|---|
| `partition` | ECP | 快照中各字段域**声明的**划分，记为（字段域 ID，划分名） | ECP 用例的（`constraint`，`derivation.class`） | 声明的划分中有对应等价类用例的数量 ÷ 声明的划分总数；M1 自动补出的补集无效类不计入 |
| `boundary` | BVA | 该基线的全部 BVA 用例，每条用例是一个边界点 | 用例本身 | 边界点由 M1 按 SPEC-002 第 5 节产生，设计层面恒为 100%；执行层面为得出 PASS 或 FAIL 的边界点数 ÷ 边界点总数 |
| `rule` | DT | 快照中各判定表的规则，记为（判定表 ID，规则 ID） | DT 用例的（`constraint`，`derivation.rule`） | 有对应判定表用例的规则数 ÷ 规则总数 |
| `transition` | ST | 快照中各状态机的迁移，记为迁移 ID | `derivation.kind` 为 `transition` 的 ST 用例的 `derivation.transition` | 有对应状态转换用例的迁移数 ÷ 迁移总数 |
| `illegal_event` | ST | 各状态机中没有迁移的（状态，事件）组合，按 SPEC-005 第 3.2 节由快照直接算出 | `derivation.kind` 为 `illegal_event` 的 ST 用例的（`constraint`，`derivation.state`，`derivation.event`） | 有对应用例的非法事件组合数 ÷ 非法事件组合总数 |

每一行都有设计和执行两个层面，"已覆盖"的含义见第 2 节。

几点说明：
- **声明的划分可能少于 100%**：SPEC-002 v0.3 规定，离散化后为空的显式无效划分会被丢弃，这时声明的划分没有对应用例。度量页能直接看出这一点。
- **边界点没有独立的分母**：如果要独立地算边界点，就得在 `api` 层重做 M1 的取点算法，这违反了"统计不重做推导"的约定。所以边界点直接以 BVA 用例为分母，设计层面恒为 100%，这一点在 `definition` 中写明。
- **非法事件组合可以直接算**：它只是"状态 × 事件"减去已有迁移的集合运算，不涉及 M1 的取点规则，所以可以由快照直接算出。

## 5. 结论与缺陷

| 字段 | 取值 |
|---|---|
| `verdicts` | 本次运行六类结论的数量，加上 `pending`，按有效结论统计，与 `TestRun.counts` 一致 |
| `verdicts_definition` | 固定文字（v0.2）：六类结论按有效结论统计，有更正时取更正后的结论；SKIPPED 为未执行的用例，pending 为已执行但尚无结论的记录。没有可用运行时为 `null` |
| `defects.created_in_run` | 由本次运行的执行记录产生的缺陷数（经 `detects` 边），不论缺陷现在是什么状态 |
| `defects.open` | 该基线下状态为"待确认"或"已确认"的缺陷数，按查询时刻统计 |
| `defects.by_status` | 该基线下四种状态各自的缺陷数，按查询时刻统计 |
| `defects.definition` | 缺陷只由 FAIL 产生（T14.3），ERROR 等其他结论不产生缺陷；"未关闭"指待确认和已确认 |

## 6. 选哪次运行，和谁对比

- **`run_id` 不传**：取该基线 `status` 为 `finished`、且至少有一条执行记录的运行中 `started_at` 最晚的一次（v0.2）。没有执行记录的运行，例如 `case_ids` 为空数组时产生的运行，不作为默认选择，否则度量页会因为一次空运行显示全零。
- **`run_id` 传了**：可以是中止的运行，但必须属于该基线，否则返回 404。
- **没有可用的运行**（UC14 扩展 1a）：
  - `run_id` 为 `null`；
  - 需求覆盖率和方法学覆盖率只给设计层面，执行层面为 `null`；
  - `verdicts`、`defects.created_in_run` 和 `previous` 都为 `null`；
  - `defects.open` 和 `by_status` 照常给出。
- **上一次运行**：同一基线、`status` 为 `finished`、至少有一条执行记录（v0.2）、`started_at` 早于本次的运行中最晚的一次。
  - 有的话，在 `previous` 中给出它的 `run_id`、执行层面的需求覆盖率、执行层面的方法学覆盖率（五行）和 `verdicts`；
  - 没有的话，`previous` 为 `null`。
  - 差值由前端计算，接口不返回差值，这样就不需要另外规定差值的写法。

## 7. 接口

先改 `docs/api/openapi.yaml`，再实现。

`GET /api/baselines/{id}/metrics?run_id=`

```json
{
  "baseline_id": "TL-B1",
  "run_id": "…",
  "requirement_coverage": {"design": Ratio, "execution": Ratio},
  "method_coverage": [
    {"key": "partition", "method": "ECP", "item": "划分", "design": Ratio, "execution": Ratio},
    {"key": "boundary", "method": "BVA", "item": "边界点", "design": Ratio, "execution": Ratio},
    {"key": "rule", "method": "DT", "item": "判定规则", "design": Ratio, "execution": Ratio},
    {"key": "transition", "method": "ST", "item": "状态迁移", "design": Ratio, "execution": Ratio},
    {"key": "illegal_event", "method": "ST", "item": "非法事件", "design": Ratio, "execution": Ratio}
  ],
  "verdicts": {"PASS": 0, "FAIL": 0, "ERROR": 0, "BLOCKED": 0, "INCONCLUSIVE": 0, "SKIPPED": 0, "pending": 0},
  "verdicts_definition": "……",
  "defects": {"created_in_run": 0, "open": 0, "by_status": {"待确认": 0, "已确认": 0, "已撤销": 0, "已关闭": 0}, "definition": "……"},
  "previous": null
}
```

其中 `Ratio` 的结构见第 2 节。

| 情形 | 状态码 |
|---|---|
| 基线不存在；或 `run_id` 不存在、不属于该基线 | 404 |
| 基线尚未推导用例 | 200。这时设计层面的 `covered` 全为 0，`total` 照常给出 |

只读接口，打开度量页时只发这一个 GET。

## 8. 例子：TL-B1

以下数字由主控 AI 用脚本按本规格算出，只作为对照。T15.4 的测试仍要用手工构造的小数据集，预期数值手工算出。

**设计层面**：

| 指标 | 当前（118 条用例） | 加上判定表用例后（126 条） |
|---|---|---|
| 需求覆盖率 | 25 / 26 = 0.9615。精化 REQ-RFD-03 的只有 `var.fare` 和 `dt.refund_fee`，变量不产生用例，所以没有判定表用例时，没有用例覆盖它 | 26 / 26 = 1.0000 |
| 划分 | 29 / 29 | 29 / 29 |
| 边界点 | 39 / 39 | 39 / 39 |
| 判定规则 | 0 / 8 | 8 / 8 |
| 状态迁移 | 14 / 14 | 14 / 14 |
| 非法事件 | 25 / 25 | 25 / 25 |

**执行层面**：以第 14 周的运行为例，26 条 PASS，都出自 `dom.passenger_count` 和 `dom.refund_lead`。

| 指标 | 结果 |
|---|---|
| 需求覆盖率 | 4 / 26 = 0.1538，即 REQ-ORD-01、REQ-ORD-11、REQ-RFD-01、REQ-RFD-02 |
| 划分 | 5 / 29 = 0.1724。执行的 8 条 ECP 用例中，有 3 条是补集无效类，不计入 |
| 边界点 | 18 / 39 = 0.4615 |
| 判定规则、状态迁移、非法事件 | 0 |

T15.2 让状态转换用例可以执行之后，状态迁移和非法事件两行的执行层面数字会上升。

## 9. 验收

- 第 3～5 节的每一项都有测试。测试用手工构造的小数据集，至少包含：一条 ERROR 和一条 BLOCKED，用来验证它们不计入执行覆盖；一条更正过的记录，用来验证按有效结论统计；一个被丢弃的空无效划分。
- 有运行、没有运行、指定中止的运行、有上一次运行这四种情形，各有测试。
- 所有 `definition` 与本规格原文一致。

## 10. 版本记录

| 版本 | 日期 | 内容 | 批准 |
|---|---|---|---|
| v0.1 | 2026-11-29 | 初稿 | 负责人（2026-11-29，PR #82） |
| v0.2 | 2026-12-01 | 审查 PR #90（T15.4 契约）时补充：结论统计的口径文字 `verdicts_definition`；默认运行和上一次运行都只选至少有一条执行记录的运行，显式传入的 `run_id` 不受此限制。其他口径不变 | 负责人（2026-12-01，PR #92） |
