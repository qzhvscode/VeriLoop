import { apiFetch } from "./client";
import { Outcome } from "./models";
export type VerdictCode = "PASS" | "FAIL" | "ERROR" | "BLOCKED" | "INCONCLUSIVE" | "SKIPPED";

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
 * 可用于更正结论的有效判定枚举（EXCLUDING SKIPPED）
 */
export type CorrectableVerdict = Exclude<VerdictCode, "SKIPPED">;

/**
 * 缺陷生命周期状态（来自需求分析报告图 3.6）
 * 注意：与六类判定结论、运行进度状态完全分离，不复用判定颜色
 */
export type DefectStatus = "待确认" | "已确认" | "已撤销" | "已关闭";

/**
 * 关联缺陷简明引用（Execution.defects）
 */
export interface DefectRef {
  id: string;
  status: DefectStatus;
}

/**
 * 测试运行记录（对齐 docs/api/openapi.yaml TestRun）
 */
export interface TestRun {
  id: string;
  baseline_id: string;
  mode: "deterministic";
  /** adapter：手写适配层；script：已批准的接口脚本（SPEC-009） */
  executor?: "adapter" | "script";
  target: string;
  started_at: string;
  finished_at: string | null;
  status: RunStatus;
  selected_case_ids: string[];
  corrected_count: number;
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
  verdict: CorrectableVerdict | null;
  verdict_detail: VerdictDetail | null;
  corrected_verdict: CorrectableVerdict | null;
  correction_reason: string | null;
  corrected_by: string | null;
  corrected_at: string | null;
  defects: DefectRef[];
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
    preconditions?: string[];
    derivation?: Record<string, unknown>;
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
  caseIds?: string[],
  executor: "adapter" | "script" = "adapter"
): Promise<TestRun> {
  const payload: Record<string, unknown> = {};
  if (caseIds !== undefined) payload.case_ids = caseIds;
  if (executor === "script") payload.executor = "script";
  const body = JSON.stringify(payload);
  return apiFetch<TestRun>(`/api/baselines/${encodeURIComponent(baselineId)}/runs`, {
    method: "POST",
    body,
  });
}

/**
 * 列出指定基线的历史运行记录（按开始时间倒序）
 */
export async function listBaselineRuns(baselineId: string): Promise<TestRun[]> {
  return apiFetch<TestRun[]>(`/api/baselines/${encodeURIComponent(baselineId)}/runs`);
}

/**
 * 获取单次运行的概要信息与六类结论计数
 */
export async function getRun(runId: string): Promise<TestRun> {
  return apiFetch<TestRun>(`/api/runs/${encodeURIComponent(runId)}`);
}

/**
 * 获取指定运行的全部执行记录（含 prep、actual、verdict 与 verdict_detail）
 */
export async function getRunExecutions(runId: string): Promise<ExecutionRecord[]> {
  return apiFetch<ExecutionRecord[]>(`/api/runs/${encodeURIComponent(runId)}/executions`);
}

/**
 * 只读查询已推导的基线用例列表（供发起运行前挑选执行范围）
 */
export async function listBaselineTestCases(
  baselineId: string
): Promise<BaselineTestCaseItem[]> {
  return apiFetch<BaselineTestCaseItem[]>(
    `/api/baselines/${encodeURIComponent(baselineId)}/test-cases`
  );
}
