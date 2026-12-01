import { apiFetch } from "./client";
import { type DefectStatus } from "./runs";

/**
 * 追溯图节点类别（SPEC-004 §2.1）
 */
export type TraceNodeKind =
  | "requirement"
  | "constraint"
  | "test_case"
  | "execution"
  | "defect";

/**
 * 追溯图边类别（SPEC-004 §2.2，均按正向存放：需求 → 缺陷）
 */
export type TraceEdgeKind = "refines" | "derives" | "verifies" | "detects";

/**
 * 追溯查询方向
 */
export type TraceDirection = "forward" | "backward";

/**
 * 带展示标签的追溯命中节点（对齐 docs/api/openapi.yaml TraceNode）
 */
export interface TraceNode {
  kind: TraceNodeKind;
  id: string;
  depth: number;
  label: string | null;
}

/**
 * 追溯边（对齐 docs/api/openapi.yaml TraceEdge）
 */
export interface TraceEdge {
  kind: TraceEdgeKind;
  source: string;
  target: string;
}

/**
 * 正向或反向追溯结果（对齐 docs/api/openapi.yaml TraceResult）
 */
export interface TraceResult {
  start: string;
  direction: TraceDirection;
  nodes: TraceNode[];
  edges: TraceEdge[];
}

/**
 * 三类覆盖缺口（SPEC-004 §4，对齐 docs/api/openapi.yaml CoverageGaps）
 */
export interface CoverageGaps {
  requirements_without_constraints: string[];
  constraints_without_cases: string[];
  cases_without_executions: string[];
}

export interface TraceQueryParams {
  node: string;
  direction: TraceDirection;
  max_depth?: number | null;
}

/**
 * 正向或反向查询指定基线的追溯图（GET /api/baselines/{id}/trace）
 * - M3 尚未实现时返回 HTTP 501
 * - 基线或起点不存在返回 HTTP 404
 */
export async function getBaselineTrace(
  baselineId: string,
  params: TraceQueryParams
): Promise<TraceResult> {
  const query = new URLSearchParams();
  query.set("node", params.node);
  query.set("direction", params.direction);
  if (params.max_depth !== undefined && params.max_depth !== null) {
    query.set("max_depth", String(params.max_depth));
  }
  return apiFetch<TraceResult>(
    `/api/baselines/${encodeURIComponent(baselineId)}/trace?${query.toString()}`
  );
}

/**
 * 查询指定基线的三类覆盖缺口（GET /api/baselines/{id}/coverage-gaps）
 * - M3 尚未实现时返回 HTTP 501
 */
export async function getBaselineCoverageGaps(
  baselineId: string
): Promise<CoverageGaps> {
  return apiFetch<CoverageGaps>(
    `/api/baselines/${encodeURIComponent(baselineId)}/coverage-gaps`
  );
}

/**
 * 变更条目所属模型分组（SPEC-007 §2）
 */
export type ChangeGroup =
  | "requirement"
  | "variable"
  | "domain"
  | "decision_table"
  | "state_machine"
  | "outcome"
  | "observation";

/**
 * 变更类型
 */
export type ChangeKind = "added" | "removed" | "modified";

/**
 * 两条基线间的单条差异记录
 */
export interface ChangedItem {
  id: string;
  group: ChangeGroup;
  change: ChangeKind;
}

/**
 * 可疑旧基线用例及从变更起点到用例的影响路径
 */
export interface SuspiciousCase {
  id: string;
  status: "affected" | "obsolete";
  path: string[];
}

/**
 * 变更影响分析完整响应（对齐 docs/api/openapi.yaml ImpactResponse）
 */
export interface ImpactResponse {
  from_baseline: string;
  to_baseline: string;
  identical: boolean;
  changes: ChangedItem[];
  review_changed: string[];
  constraints: string[];
  suspicious_cases: SuspiciousCase[];
  defects: string[];
  regression_case_ids: string[];
  truncated: boolean;
  defect_status: Record<string, DefectStatus>;
  old_baseline_derived: boolean;
}

export interface ImpactQueryParams {
  against: string;
  max_depth?: number | null;
}

/**
 * 查询同一模型两份基线之间的变更影响并获取新基线回归范围
 * GET /api/baselines/{id}/impact?against={old_id}&max_depth=...
 * - M3 影响分析未实现时返回 HTTP 501
 * - 新基线未推导用例时返回 HTTP 409
 * - 两基线相同或不属于同模型等参数问题返回 HTTP 422
 */
export async function getBaselineImpact(
  baselineId: string,
  params: ImpactQueryParams
): Promise<ImpactResponse> {
  const query = new URLSearchParams();
  query.set("against", params.against);
  if (params.max_depth !== undefined && params.max_depth !== null) {
    query.set("max_depth", String(params.max_depth));
  }
  return apiFetch<ImpactResponse>(
    `/api/baselines/${encodeURIComponent(baselineId)}/impact?${query.toString()}`
  );
}
