import { apiFetch } from "./client";
import { Outcome } from "./models";

export type TestMethod = "ECP" | "BVA" | "DT" | "ST";

export interface EcpDerivation {
  class: string;
  valid: boolean;
}

export interface BvaSource {
  boundary: number | string;
  offset: number; // -1: 边界减 1 步长, 0: 边界原点, 1: 边界加 1 步长
}

export interface BvaDerivation {
  value?: number | string;
  sources: BvaSource[];
}

/**
 * 判定表 (DT) 推导依据（对齐 SPEC-006 §5）
 */
export interface DtDerivation {
  rule: string;
  conditions: Record<string, string>;
}

/**
 * 状态转换 (ST) 推导依据（对齐 SPEC-005 §4）
 */
export interface StDerivation {
  kind: "transition" | "illegal_event";
  state: string;
  event: string;
  transition?: string;
  refines?: string[];
}

export interface TestCase {
  id: string;
  method: TestMethod | string;
  constraint: string;
  requirements: string[];
  derivation:
    | EcpDerivation
    | BvaDerivation
    | DtDerivation
    | StDerivation
    | Record<string, unknown>;
  derivation_key: string;
  inputs: Record<string, string>;
  preconditions: string[];
  expected: string;
  baseline: string;
}

export interface DerivedCase {
  test_case: TestCase;
  outcome: Outcome;
}

export interface TestCaseQueryParams {
  method?: string;
  constraint?: string;
  requirement?: string;
}

/**
 * 触发指定基线的测试用例推导并持久化
 * 若 M1 算法尚未实现，后端返回 HTTP 501 (Not Implemented)
 */
export async function deriveTestCases(baselineId: string): Promise<DerivedCase[]> {
  return apiFetch<DerivedCase[]>(
    `/api/baselines/${encodeURIComponent(baselineId)}/derivations`,
    {
      method: "POST",
    }
  );
}

/**
 * 查询指定受控需求基线的全部或过滤用例列表
 */
export async function getTestCases(
  baselineId: string,
  params?: TestCaseQueryParams
): Promise<DerivedCase[]> {
  const query = new URLSearchParams();
  if (params?.method && params.method !== "all") {
    query.set("method", params.method);
  }
  if (params?.constraint && params.constraint.trim() !== "") {
    query.set("constraint", params.constraint.trim());
  }
  if (params?.requirement && params.requirement.trim() !== "") {
    query.set("requirement", params.requirement.trim());
  }
  const queryString = query.toString();
  const path = `/api/baselines/${encodeURIComponent(baselineId)}/test-cases${
    queryString ? `?${queryString}` : ""
  }`;
  return apiFetch<DerivedCase[]>(path);
}
