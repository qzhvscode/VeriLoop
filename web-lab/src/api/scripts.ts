import { apiFetch } from "./client";

/** SPEC-009 第 2 节：脚本中的一个 HTTP 步骤 */
export interface ScriptStep {
  name: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  params?: Record<string, unknown> | null;
  json?: Record<string, unknown> | null;
  save?: Record<string, string>;
}

export interface ScriptObservationSource {
  from: string;
  pointer: string;
}

export type ScriptObservation =
  | ({ target: string } & ScriptObservationSource)
  | { target: string; diff: [ScriptObservationSource, ScriptObservationSource] }
  | { target: string; count: ScriptObservationSource };

export interface CompiledScript {
  case_id: string;
  setup: ScriptStep[];
  request: ScriptStep;
  before?: ScriptStep[];
  after?: ScriptStep[];
  observe: ScriptObservation[];
}

export interface ScriptIssue {
  rule: string;
  path: string;
  message: string;
}

export interface ScriptCompileRecord {
  id: string;
  script_id: string | null;
  provider: string | null;
  model: string | null;
  prompt_version: string;
  temperature: number;
  input_tokens: number | null;
  output_tokens: number | null;
  started_at: string;
  duration_ms: number;
  result: "ok" | "service_error" | "invalid_output";
}

export interface ScriptReview {
  reviewer: string;
  comment: string;
  reviewed_at: string;
}

export type ScriptStatus = "draft" | "approved" | "rejected";

export interface ScriptVersion {
  id: string;
  baseline_id: string;
  case_id: string;
  version: number;
  status: ScriptStatus;
  script: CompiledScript;
  check_issues: ScriptIssue[];
  compilation: ScriptCompileRecord;
  review: ScriptReview | null;
}

/** 422 / 503 时响应体：错误说明与本次编译记录 */
export interface ScriptCompileError {
  detail: string;
  compilation: ScriptCompileRecord;
}

const casePath = (baselineId: string, caseId: string) =>
  `/api/baselines/${encodeURIComponent(baselineId)}/test-cases/${encodeURIComponent(caseId)}`;

export async function compileScript(baselineId: string, caseId: string): Promise<ScriptVersion> {
  return apiFetch<ScriptVersion>(`${casePath(baselineId, caseId)}/scripts`, { method: "POST" });
}

export async function listScripts(baselineId: string, caseId: string): Promise<ScriptVersion[]> {
  return apiFetch<ScriptVersion[]>(`${casePath(baselineId, caseId)}/scripts`);
}

export async function listCompilations(
  baselineId: string,
  caseId: string
): Promise<ScriptCompileRecord[]> {
  return apiFetch<ScriptCompileRecord[]>(`${casePath(baselineId, caseId)}/compilations`);
}

export async function approveScript(
  scriptId: string,
  input: { reviewer: string; comment: string }
): Promise<ScriptVersion> {
  return apiFetch<ScriptVersion>(`/api/scripts/${encodeURIComponent(scriptId)}/approve`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function rejectScript(
  scriptId: string,
  input: { reviewer: string; comment: string }
): Promise<ScriptVersion> {
  return apiFetch<ScriptVersion>(`/api/scripts/${encodeURIComponent(scriptId)}/reject`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}
