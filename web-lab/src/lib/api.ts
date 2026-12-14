/**
 * 展台只读取数据：这里只有 GET 请求，不发起推导、执行或任何写操作。
 * 类型取自主线前端 web/src/api 中与本页面相关的字段，对齐 docs/api/openapi.yaml。
 */

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(path, { headers: { Accept: "application/json" } });
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      // 响应体不是 JSON 时沿用状态行
    }
    throw new ApiError(detail, res.status);
  }
  return (await res.json()) as T;
}

export interface ModelSummary {
  id: string;
  requirement_count: number;
  item_count: number;
  latest_baseline_id: string | null;
}

export interface BaselineSummary {
  id: string;
  parent: string | null;
  created_at: string;
  change_request: string | null;
  content_hash: string;
  derived: boolean;
}

export interface Requirement {
  id: string;
  text: string;
}

export interface BaselineDetail {
  id: string;
  content_hash: string;
  snapshot: { requirements: Requirement[] };
}

export interface RunCounts {
  PASS: number;
  FAIL: number;
  ERROR: number;
  BLOCKED: number;
  INCONCLUSIVE: number;
  SKIPPED: number;
  pending: number;
}

export interface RunSummary {
  id: string;
  baseline_id: string;
  executor: string;
  started_at: string;
  finished_at: string | null;
  status: string;
  counts: RunCounts;
}

export interface Ratio {
  covered: number;
  total: number;
  ratio: string | null;
  definition: string;
}

export interface MethodRow {
  key: string;
  method: string;
  item: string;
  design: Ratio;
  execution: Ratio | null;
}

export interface Metrics {
  baseline_id: string;
  run_id: string | null;
  requirement_coverage: { design: Ratio; execution: Ratio | null };
  method_coverage: MethodRow[];
  verdicts: RunCounts | null;
  defects: { open: number; by_status: Record<string, number>; definition: string };
}

export type TraceKind = "requirement" | "constraint" | "test_case" | "execution" | "defect";

export interface TraceNode {
  kind: TraceKind;
  id: string;
  depth: number;
  label: string | null;
}

export interface TraceResult {
  start: string;
  nodes: TraceNode[];
  edges: { kind: string; source: string; target: string }[];
}

const enc = encodeURIComponent;

export const api = {
  health: () => get<{ status: string; version: string }>("/health"),
  models: () => get<ModelSummary[]>("/api/models"),
  baselines: (modelId: string) => get<BaselineSummary[]>(`/api/models/${enc(modelId)}/baselines`),
  baseline: (id: string) => get<BaselineDetail>(`/api/baselines/${enc(id)}`),
  testCases: (baselineId: string) =>
    get<{ test_case: { id: string; method: string; constraint: string; requirements: string[] } }[]>(`/api/baselines/${enc(baselineId)}/test-cases`),
  executions: (runId: string) =>
    get<{ case_id: string; verdict: string; corrected_verdict: string | null; defects?: unknown[] }[]>(`/api/runs/${enc(runId)}/executions`),
  runs: (baselineId: string) => get<RunSummary[]>(`/api/baselines/${enc(baselineId)}/runs`),
  metrics: (baselineId: string, runId?: string | null) =>
    get<Metrics>(
      `/api/baselines/${enc(baselineId)}/metrics${runId ? `?run_id=${enc(runId)}` : ""}`,
    ),
  trace: (baselineId: string, node: string) =>
    get<TraceResult>(`/api/baselines/${enc(baselineId)}/trace?node=${enc(node)}&direction=forward`),
};
