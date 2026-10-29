# 第 9 周进度记录（2026-10-26 至 11-01）

> RUP 阶段：初始　　版本 tag：`v0.1.0`

## 1. 本周目标

- [x] 确定选题与总体方案（RFC-001）
- [x] 建立仓库、CI、协作规范（AGENTS.md）与首批 ADR
- [x] 起草 TrainLab 业务规则基线 v0.1
- [ ] 评审并冻结业务规则基线（T9.5）
- [x] 开题报告与项目计划（T9.4，待负责人审阅）

## 2. 完成情况

| 任务 | PR / Commit | 状态 | 证据 |
|---|---|---|---|
| 仓库骨架、CI、RFC、ADR、基线、任务卡 | 初始提交 | 完成 | `uv run pytest` 3 passed；import-linter 2 kept |
| 开题报告、项目计划及 Word 生成脚本 | `docs/proposal-and-plan` 分支 PR | 待审阅 | 开题报告 6 页、项目计划 9 页（Word 导出 PDF 检查版式） |

## 3. 演示步骤

```bash
uv sync --all-packages
uv run pytest
uv run lint-imports
```

## 4. 问题与思考（本人撰写）

> 

## 5. 决策记录

| 决策 | 备选方案 | 选择理由 |
|---|---|---|
| 选题 VeriLoop + TrainLab | SpecDrift、SkyGuard、FlightLab 靶场 | 产品核心功能直接对应课程的需求、测试、维护内容；靶场沿用作业 1–3，体现连续性 |
| 靶场目录放在 `targets/` | 根目录 `trainlab/` | 根目录同名目录会在 pytest 导入时遮蔽 `trainlab` 包（已复现） |

## 6. 风险与阻塞

- 教材第 9、12、14 章正文尚未取得，相关引用暂标"目录确认"或"待正文核实"。

## 7. 下周计划

- T9.1、T9.2、T9.3 开工；T9.4 完成；T9.5 冻结基线。
