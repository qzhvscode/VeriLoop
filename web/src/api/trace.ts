import { apiFetch } from "./client";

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
