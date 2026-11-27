import { apiFetch } from "./client";
import { Outcome } from "./models";
import { type VerdictCode } from "@/design-tokens/tokens";

/**
 * 准备阶段单步记录（SPEC-003 第 3 节）
 */
export interface PrepStep {
  name: string;
  ok: boolean;
  detail: string;
}

/**
 * 准备阶段失败原因（SPEC-003 第 3 节）
 */
export interface PrepFailure {
  step: string;
  kind: "environment_error" | "precondition_unmet";
  message: string;
}

/**
 * 前置条件准备结果（SPEC-003 第 3 节）
 */
export interface Prep {
  status: "ready" | "failed";
  steps: PrepStep[];
  bindings: Record<string, string>;
  failure: PrepFailure | null;
}

/**
 * 原始 HTTP 通信证据（SPEC-003 第 4 节）
 */
export interface Evidence {
  method: string;
  path: string;
  request: Record<string, unknown>;
  status_code: number;
  response: unknown;
}

/**
 * 实际执行结果与观察量（SPEC-003 第 4 节）
 */
export interface Actual {
  transport: "ok" | "error" | "timeout";
  http_status: number | null;
  error_code: string | null;
  observed: Record<string, string | null>;
  evidence: Evidence[];
}

/**
 * 逐项检查记录（SPEC-003 第 6.3 节）
 */
export interface Check {
  kind: "http_status" | "error_code" | "assertion";
  target: string | null;
  op: string;
  expected: string;
  actual: string | null;
  result: "pass" | "fail" | "unknown";
  note: string | null;
}

/**
 * 判定详情（SPEC-003 第 6.3 节）
 */
export interface VerdictDetail {
  verdict: Exclude<VerdictCode, "SKIPPED">;
  reason: string;
  message: string;
  checks: Check[];
}

/**
 * 测试运行进度状态（区别于六类判定结论，严禁复用结论配色）
 */
export type RunStatus = "running" | "finished" | "aborted";

/**
 * 运行结论分布计数（包含六类判定及 pending 待判定）
 */
export interface RunCounts {
  PASS: number;
  FAIL: number;
  ERROR: number;
  BLOCKED: number;
  INCONCLUSIVE: number;
  SKIPPED: number;
  pending: number;
}

export interface SkippedCaseInfo {
  case_id: string;
  reason: string;
}

/**
 * 测试运行记录（对齐 docs/api/openapi.yaml TestRun）
 */
export interface TestRun {
  id: string;
  baseline_id: string;
  mode: "deterministic";
  target: string;
  started_at: string;
  finished_at: string | null;
  status: RunStatus;
  selected_case_ids: string[];
  counts: RunCounts;
  skipped: SkippedCaseInfo[];
}

/**
 * 单条用例执行记录（对齐 docs/api/openapi.yaml Execution）
 */
export interface ExecutionRecord {
  id: string;
  run_id: string;
  case_id: string;
  expected: string;
  started_at: string;
  finished_at: string | null;
  prep: Prep | null;
  actual: Actual | null;
  verdict: Exclude<VerdictCode, "SKIPPED"> | null;
  verdict_detail: VerdictDetail | null;
}

/**
 * 基线用例摘要（用于执行范围选择，纯只读 GET /api/baselines/{id}/test-cases）
 */
export interface BaselineTestCaseItem {
  test_case: {
    id: string;
    method: string;
    constraint: string;
    requirements: string[];
    expected: string;
    baseline: string;
  };
  outcome: Outcome;
}

/**
 * 发起指定基线的同步测试运行（POST /api/baselines/{id}/runs）
 * - 未配置靶场环境变量时后端返回 HTTP 503
 * - 基线尚未推导用例或靶场已有运行中任务时返回 HTTP 409
 */
export async function startRun(
  baselineId: string,
  caseIds?: string[]
): Promise<TestRun> {
  const body = caseIds !== undefined ? JSON.stringify({ case_ids: caseIds }) : JSON.stringify({});
  return apiFetch<TestRun>(`/api/baselines/${baselineId}/runs`, {
    method: "POST",
    body,
  });
}

/**
 * 列出指定基线的历史运行记录（按开始时间倒序）
 */
export async function listBaselineRuns(baselineId: string): Promise<TestRun[]> {
  return apiFetch<TestRun[]>(`/api/baselines/${baselineId}/runs`);
}

/**
 * 获取单次运行的概要信息与六类结论计数
 */
export async function getRun(runId: string): Promise<TestRun> {
  return apiFetch<TestRun>(`/api/runs/${runId}`);
}

/**
 * 获取指定运行的全部执行记录（含 prep、actual、verdict 与 verdict_detail）
 */
export async function getRunExecutions(runId: string): Promise<ExecutionRecord[]> {
  return apiFetch<ExecutionRecord[]>(`/api/runs/${runId}/executions`);
}

/**
 * 只读查询已推导的基线用例列表（供发起运行前挑选执行范围）
 */
export async function listBaselineTestCases(
  baselineId: string
): Promise<BaselineTestCaseItem[]> {
  return apiFetch<BaselineTestCaseItem[]>(`/api/baselines/${baselineId}/test-cases`);
}
