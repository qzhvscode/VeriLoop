import { apiFetch } from "./client";
import type { TestCase } from "./cases";

/** 自定义推导方法与报告综述（SPEC-010，分支 feat/custom-methods） */

export interface StrategyParam {
  key: string;
  label: string;
  minimum: number;
  maximum: number;
  default: number;
}

export interface Strategy {
  key: string;
  name: string;
  base: "ECP" | "BVA" | "DT";
  category: "domains" | "decision_tables";
  summary: string;
  principle: string;
  params: StrategyParam[];
}

export interface CustomMethodDefinition {
  key: string;
  name: string;
  description?: string;
  strategy: string;
  params?: Record<string, number>;
  scope?: string[];
}

export interface AdmissionCheck {
  code: string;
  title: string;
  passed: boolean;
  detail: string;
}

export interface AdmissionReport {
  admitted: boolean;
  checks: AdmissionCheck[];
  case_count: number;
  coverage: Record<string, number>;
  preview: TestCase[];
}

export interface CustomMethod {
  key: string;
  definition: CustomMethodDefinition;
  admission: AdmissionReport;
  created_by: string;
  created_at: string;
  applied: Record<string, number>;
}

export interface ReportSummary {
  summary: string;
  provider: string | null;
  model: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  generated_at: string;
}

const enc = encodeURIComponent;

export const listStrategies = () => apiFetch<Strategy[]>("/api/custom-methods/strategies");

export const checkMethod = (modelId: string, definition: CustomMethodDefinition) =>
  apiFetch<AdmissionReport>(`/api/models/${enc(modelId)}/custom-methods/check`, {
    method: "POST",
    body: JSON.stringify(definition),
  });

export const listMethods = (modelId: string) =>
  apiFetch<CustomMethod[]>(`/api/models/${enc(modelId)}/custom-methods`);

export const createMethod = (modelId: string, createdBy: string, definition: CustomMethodDefinition) =>
  apiFetch<CustomMethod>(`/api/models/${enc(modelId)}/custom-methods`, {
    method: "POST",
    body: JSON.stringify({ created_by: createdBy, definition }),
  });

export const applyMethod = (baselineId: string, key: string) =>
  apiFetch<{ baseline_id: string; key: string; added: number }>(
    `/api/baselines/${enc(baselineId)}/custom-methods/${enc(key)}/derivations`,
    { method: "POST" },
  );

export const summarizeReport = (baselineId: string, runId: string | null, facts: unknown) =>
  apiFetch<ReportSummary>("/api/report-summaries", {
    method: "POST",
    body: JSON.stringify({ baseline_id: baselineId, run_id: runId, facts }),
  });
