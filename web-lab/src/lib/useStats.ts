import { api } from "./api";
import { useQuery } from "./useSource";

/** 一条基线的汇总：用例、最近一次运行、度量。各页面共用。 */
export function useStats(baselineId: string | null) {
  const cases = useQuery(baselineId ? () => api.testCases(baselineId) : null, [baselineId]);
  const runs = useQuery(baselineId ? () => api.runs(baselineId) : null, [baselineId]);
  const metrics = useQuery(baselineId ? () => api.metrics(baselineId) : null, [baselineId]);
  const latest = runs.data?.at(-1) ?? null;
  return {
    cases: cases.data,
    runs: runs.data,
    latest,
    metrics: metrics.data,
    loading: cases.loading || runs.loading || metrics.loading,
  };
}

export const KIND_HEX = {
  requirement: "#D99A0B",
  constraint: "#7B61E8",
  test_case: "#0C9CC4",
  execution: "#1F9D5C",
  defect: "#E2486F",
} as const;

export const SIGNAL_HEX = "#EA5A26";

export const VERDICT_HEX: Record<string, string> = {
  PASS: "#1F9D5C",
  FAIL: "#E2486F",
  ERROR: "#EA5A26",
  BLOCKED: "#D99A0B",
  INCONCLUSIVE: "#7B61E8",
  SKIPPED: "#C3C6D6",
  pending: "#E3E4EE",
};

export interface StepInfo {
  no: string;
  title: string;
  en: string;
  hex: string;
  who: string;
  text: string;
}

export const STEPS: StepInfo[] = [
  { no: "01", title: "导入需求", en: "INGEST", hex: KIND_HEX.requirement, who: "需求分析员", text: "需求文档按编号切成条目，每一条都是追溯图的起点。" },
  { no: "02", title: "抽取约束", en: "EXTRACT", hex: KIND_HEX.constraint, who: "大模型，可选", text: "大模型只起草值域、判定规则和状态机，输出一律是草稿。" },
  { no: "03", title: "评审成基线", en: "BASELINE", hex: KIND_HEX.constraint, who: "需求分析员、项目负责人", text: "人逐条评审，通过后冻结为基线并记录内容哈希，基线只读。" },
  { no: "04", title: "推导用例", en: "DERIVE", hex: KIND_HEX.test_case, who: "系统", text: "等价类、边界值、判定表、状态转换四法确定性推导，预期只来自约束。" },
  { no: "05", title: "执行判定", en: "EXECUTE", hex: KIND_HEX.execution, who: "系统、被测系统", text: "复位、设时钟、提交输入，比对响应，落到六类结论之一。" },
  { no: "06", title: "追溯度量", en: "TRACE", hex: SIGNAL_HEX, who: "系统", text: "需求到缺陷连成一张图，覆盖率按定义自动计算，只有失败才算缺陷。" },
  { no: "07", title: "变更回归", en: "REGRESS", hex: KIND_HEX.defect, who: "项目负责人", text: "新基线与旧基线求差，只回归受影响的用例，再回到第 04 步。" },
];
