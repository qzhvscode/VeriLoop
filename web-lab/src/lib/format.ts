/**
 * 把接口给出的比值字符串（如 "0.9615"）换成百分数。
 * 动画只负责过渡，最终显示的数值必须与接口一致，所以换算集中在这里并有单元测试。
 */
export function ratioToPercent(ratio: string | null): number | null {
  if (ratio === null) return null;
  const value = Number(ratio);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 10000) / 100;
}

export const VERDICTS = ["PASS", "FAIL", "ERROR", "BLOCKED", "INCONCLUSIVE", "SKIPPED"] as const;
export type Verdict = (typeof VERDICTS)[number];

export const VERDICT_TEXT: Record<Verdict, string> = {
  PASS: "通过",
  FAIL: "失败",
  ERROR: "环境错误",
  BLOCKED: "前置未满足",
  INCONCLUSIVE: "需求不明确",
  SKIPPED: "未执行",
};

export const TRACE_COLUMNS = [
  { kind: "requirement", title: "需求" },
  { kind: "constraint", title: "约束" },
  { kind: "test_case", title: "用例" },
  { kind: "execution", title: "执行记录" },
  { kind: "defect", title: "缺陷" },
] as const;

/** 把追溯节点按类别分列，保持接口返回的顺序。 */
export function groupByKind<T extends { kind: string }>(nodes: T[]): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const node of nodes) (out[node.kind] ??= []).push(node);
  return out;
}
