import { apiFetch } from "./client";
import { type RunCounts } from "./runs";

/**
 * 覆盖率比例与口径说明（对齐 docs/api/openapi.yaml MetricsRatio 与 SPEC-008 §2）
 */
export interface MetricsRatio {
  covered: number;
  total: number;
  ratio: string | null;
  definition: string;
}

/**
 * 设计层面与执行层面双维度覆盖率
 */
export interface MetricsCoverage {
  design: MetricsRatio;
  execution: MetricsRatio | null;
}

export type MethodCoverageKey =
  | "partition"
  | "boundary"
  | "rule"
  | "transition"
  | "illegal_event";

export type MethodCoverageMethod = "ECP" | "BVA" | "DT" | "ST";

export type MethodCoverageLabel =
  | "划分"
  | "边界点"
  | "判定规则"
  | "状态迁移"
  | "非法事件";

/**
 * 单行方法学覆盖率指标
 */
export interface MetricsMethodCoverage extends MetricsCoverage {
  key: MethodCoverageKey;
  method: MethodCoverageMethod;
  item: MethodCoverageLabel;
}

/**
 * 缺陷统计与口径说明（SPEC-008 §5）
 */
export interface MetricsDefects {
  created_in_run: number | null;
  open: number;
  by_status: {
    待确认: number;
    已确认: number;
    已撤销: number;
    已关闭: number;
  };
  definition: string;
}

/**
 * 上一次已完成运行的执行层面度量快照（用于前端计算差值对比）
 */
export interface MetricsPreviousRun {
  run_id: string;
  requirement_coverage: MetricsRatio;
  method_coverage: Array<{
    key: MethodCoverageKey;
    method: MethodCoverageMethod;
    item: MethodCoverageLabel;
    execution: MetricsRatio;
  }>;
  verdicts: RunCounts;
}

/**
 * 基线与运行度量报告完整响应（对齐 docs/api/openapi.yaml MetricsResponse）
 */
export interface MetricsResponse {
  baseline_id: string;
  run_id: string | null;
  requirement_coverage: MetricsCoverage;
  method_coverage: MetricsMethodCoverage[];
  verdicts: RunCounts | null;
  verdicts_definition: string | null;
  defects: MetricsDefects;
  previous: MetricsPreviousRun | null;
}

/**
 * 只读查询指定基线的覆盖率、运行结论、缺陷统计与上一次运行对比
 * GET /api/baselines/{id}/metrics?run_id=...
 */
export async function getBaselineMetrics(
  baselineId: string,
  runId?: string | null
): Promise<MetricsResponse> {
  const query = new URLSearchParams();
  if (runId && runId.trim() !== "") {
    query.set("run_id", runId.trim());
  }
  const qs = query.toString();
  const path = `/api/baselines/${encodeURIComponent(baselineId)}/metrics${
    qs ? `?${qs}` : ""
  }`;
  return apiFetch<MetricsResponse>(path);
}
