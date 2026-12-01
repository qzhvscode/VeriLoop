import { apiFetch } from "./client";

/**
 * 约束模型与基线数据契约（严格对齐 SPEC-001 与 docs/api/openapi.yaml）
 */

export type ReviewStatus = "draft" | "approved" | "rejected" | "needs_change";

export interface ReviewRecord {
  status: ReviewStatus;
  reviewer?: string | null;
  at?: string | null;
  comment?: string | null;
}

export interface Origin {
  kind: "manual" | "llm";
  model?: string | null;
  prompt_version?: string | null;
  generated_at?: string | null;
}

export interface Requirement {
  id: string;
  text: string;
}

export type RequirementStatus = "未精化" | "已精化" | "需澄清";

export interface RequirementView {
  id: string;
  text: string;
  status: RequirementStatus;
  clarification_question: string | null;
}

export interface ChangeRequestInput {
  problem: string;
  change: string;
  affected: string[];
  from_baseline?: string | null;
}

export interface ChangeRequest {
  id: string;
  legacy: boolean;
  problem: string | null;
  change: string | null;
  affected: string[];
  created_at: string | null;
  from_baseline: string | null;
  to_baseline: string | null;
}

export interface EditItemResponse {
  category: "variables" | "domains" | "decision_tables" | "state_machines";
  content: Variable | FieldDomain | DecisionTable | StateMachine;
  review_status: "draft";
}

export interface Interval {
  lower: number | string | null;
  lower_closed: boolean;
  upper: number | string | null;
  upper_closed: boolean;
}

export interface Partition {
  name: string;
  valid: boolean;
  interval?: Interval | null;
  members?: string[];
  outcome?: string | null;
}

export interface FieldDomain {
  id: string;
  refines: string[];
  origin: Origin;
  review: ReviewRecord;
  excerpt: string;
  variable: string;
  partitions: Partition[];
  on_invalid: string;
  on_valid?: string | null;
}

export interface Condition {
  id: string;
  text: string;
  values: string[];
}

export interface Action {
  id: string;
  text: string;
  outcome: string;
}

export interface Rule {
  id: string;
  when: Record<string, string | string[]>;
  then: string[];
}

export interface DecisionTable {
  id: string;
  refines: string[];
  origin: Origin;
  review: ReviewRecord;
  excerpt: string;
  conditions: Condition[];
  actions: Action[];
  rules: Rule[];
  infeasible?: Record<string, string | string[]>[];
}

export interface State {
  name: string;
  initial?: boolean;
  final?: boolean;
  observable?: boolean;
}

export interface Transition {
  id: string;
  source: string;
  event: string;
  guard: string;
  target: string;
  outcome: string;
}

export interface IllegalEvent {
  state: string;
  event: string;
  outcome: string;
  refines?: string[];
}

export interface StateMachine {
  id: string;
  refines: string[];
  origin: Origin;
  review: ReviewRecord;
  excerpt: string;
  entity: string;
  states: State[];
  events: string[];
  transitions: Transition[];
  illegal_event_outcome: string;
  illegal_events?: IllegalEvent[];
}

export interface Variable {
  id: string;
  refines: string[];
  origin: Origin;
  review: ReviewRecord;
  excerpt: string;
  type: "int" | "decimal" | "date" | "duration" | "enum" | "string" | "bool";
  unit?: string;
  step?: number | string | null;
  bounds?: Interval | null;
  values?: string[];
  definition: string;
  control: "input" | "clock" | "fixture" | "observed";
}

export interface Assertion {
  target: string;
  op: "eq" | "ne" | "in";
  expr: string;
}

export interface Outcome {
  id: string;
  kind: "accept" | "reject";
  error_code?: string | null;
  http_status?: number | null;
  assertions?: Assertion[];
}

export interface Observation {
  id: string;
  type: string;
  definition: string;
}

export interface ConstraintModel {
  requirements: Requirement[];
  variables: Variable[];
  domains: FieldDomain[];
  decision_tables: DecisionTable[];
  state_machines: StateMachine[];
  outcomes: Outcome[];
  observations?: Observation[];
}

export interface ModelResponse {
  id: string;
  model: ConstraintModel;
}

export interface ModelSummary {
  id: string;
  imported_at: string | null;
  requirement_count: number;
  item_count: number;
  review_counts: Record<string, number>;
  latest_baseline_id: string | null;
}

export interface BaselineSummary {
  id: string;
  parent: string | null;
  created_at: string;
  approved_by: string;
  change_request: string | null;
  content_hash: string;
  derived: boolean;
  derived_at: string | null;
}

export interface ValidationError {
  rule: string;
  path: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
}

export interface BaselineResponse {
  id: string;
  parent: string | null;
  created_at: string;
  approved_by: string;
  change_request: string | null;
  content_hash: string;
  snapshot: ConstraintModel;
}

export interface DiffResponse {
  added: string[];
  removed: string[];
  modified: string[];
  review_changed: string[];
}

export interface ConstraintItemEntry {
  category: "variables" | "domains" | "decision_tables" | "state_machines";
  content: Variable | FieldDomain | DecisionTable | StateMachine;
}

export interface ReviewSubmission {
  decision: "approved" | "rejected" | "needs_change";
  reviewer: string;
  comment: string;
}

export interface CreateBaselinePayload {
  id: string;
  approved_by: string;
  parent?: string | null;
  change_request?: string | null;
}

/**
 * 导入模型 YAML
 */
export async function importModel(yamlContent: string): Promise<ModelResponse> {
  return apiFetch<ModelResponse>("/api/models", {
    method: "POST",
    headers: {
      "Content-Type": "application/yaml",
    },
    body: yamlContent,
  });
}

/**
 * 获取模型详情
 */
export async function getModel(id: string): Promise<ModelResponse> {
  return apiFetch<ModelResponse>(`/api/models/${encodeURIComponent(id)}`);
}

/**
 * 获取模型约束条目
 */
export async function getModelItems(
  id: string,
  category?: "variables" | "domains" | "decision_tables" | "state_machines"
): Promise<ConstraintItemEntry[]> {
  const query = category ? `?category=${encodeURIComponent(category)}` : "";
  return apiFetch<ConstraintItemEntry[]>(`/api/models/${encodeURIComponent(id)}/items${query}`);
}

/**
 * 校验模型完整性 (V1–V10)
 */
export async function validateModel(id: string): Promise<ValidationResult> {
  return apiFetch<ValidationResult>(`/api/models/${encodeURIComponent(id)}/validate`, {
    method: "POST",
  });
}

/**
 * 提交针对特定条目的评审意见
 */
export async function submitReview(
  modelId: string,
  itemId: string,
  data: ReviewSubmission
): Promise<{
  item_id: string;
  decision: string;
  reviewer: string;
  at: string;
  comment: string;
}> {
  return apiFetch(
    `/api/models/${encodeURIComponent(modelId)}/items/${encodeURIComponent(itemId)}/reviews`,
    {
      method: "POST",
      body: JSON.stringify(data),
    }
  );
}

/**
 * 建立不可变需求基线
 */
export async function createBaseline(
  modelId: string,
  data: CreateBaselinePayload
): Promise<BaselineResponse> {
  return apiFetch<BaselineResponse>(
    `/api/models/${encodeURIComponent(modelId)}/baselines`,
    {
      method: "POST",
      body: JSON.stringify(data),
    }
  );
}

/**
 * 获取基线快照详情
 */
export async function getBaseline(id: string): Promise<BaselineResponse> {
  return apiFetch<BaselineResponse>(`/api/baselines/${encodeURIComponent(id)}`);
}

/**
 * 获取两份基线的对比差异 (added, removed, modified, review_changed)
 */
export async function getBaselineDiff(a: string, b: string): Promise<DiffResponse> {
  return apiFetch<DiffResponse>(
    `/api/baselines/${encodeURIComponent(a)}/diff/${encodeURIComponent(b)}`
  );
}

/**
 * 列出所有已导入的模型及评审和基线概况
 */
export async function listModels(): Promise<ModelSummary[]> {
  return apiFetch<ModelSummary[]>("/api/models");
}

/**
 * 列出指定模型的全部基线（按建立时间从早到晚排列）
 */
export async function listBaselines(modelId: string): Promise<BaselineSummary[]> {
  return apiFetch<BaselineSummary[]>(`/api/models/${encodeURIComponent(modelId)}/baselines`);
}

/**
 * 替换一条现有约束条目的工作版本（PUT /api/models/{id}/items/{item_id}）
 * - 保存后服务端校验整份模型，不通过返回 422 { errors: ValidationError[] }
 * - 通过后评审状态退回 draft，已有基线快照保持不变
 */
export async function updateConstraintItem(
  modelId: string,
  itemId: string,
  content: Variable | FieldDomain | DecisionTable | StateMachine
): Promise<EditItemResponse> {
  return apiFetch<EditItemResponse>(
    `/api/models/${encodeURIComponent(modelId)}/items/${encodeURIComponent(itemId)}`,
    {
      method: "PUT",
      body: JSON.stringify(content),
    }
  );
}

/**
 * 列出当前工作版本需求及澄清状态（GET /api/models/{id}/requirements）
 */
export async function listRequirements(modelId: string): Promise<RequirementView[]> {
  return apiFetch<RequirementView[]>(
    `/api/models/${encodeURIComponent(modelId)}/requirements`
  );
}

/**
 * 标记需求需澄清并记录澄清问题（POST /api/models/{id}/requirements/{req_id}/clarification）
 */
export async function markRequirementClarification(
  modelId: string,
  reqId: string,
  question: string
): Promise<RequirementView> {
  return apiFetch<RequirementView>(
    `/api/models/${encodeURIComponent(modelId)}/requirements/${encodeURIComponent(
      reqId
    )}/clarification`,
    {
      method: "POST",
      body: JSON.stringify({ question }),
    }
  );
}

/**
 * 修订当前工作版本的需求原文（PUT /api/models/{id}/requirements/{req_id}）
 * - 已进入过任一基线的需求必须关联当前模型尚未绑定目标基线的非历史变更请求
 */
export async function updateRequirementText(
  modelId: string,
  reqId: string,
  payload: { text: string; change_request?: string | null }
): Promise<RequirementView> {
  return apiFetch<RequirementView>(
    `/api/models/${encodeURIComponent(modelId)}/requirements/${encodeURIComponent(reqId)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
}

/**
 * 列出该模型的变更请求列表（GET /api/models/{id}/change-requests）
 */
export async function listChangeRequests(modelId: string): Promise<ChangeRequest[]> {
  return apiFetch<ChangeRequest[]>(
    `/api/models/${encodeURIComponent(modelId)}/change-requests`
  );
}

/**
 * 为已有基线的模型提交变更请求（POST /api/models/{id}/change-requests）
 */
export async function createChangeRequest(
  modelId: string,
  payload: ChangeRequestInput
): Promise<ChangeRequest> {
  return apiFetch<ChangeRequest>(
    `/api/models/${encodeURIComponent(modelId)}/change-requests`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

/**
 * 预期结果与观察量修改记录（对齐 docs/api/openapi.yaml ModelDefinitionChange）
 */
export type ModelDefinitionKind = "outcome" | "observation";

export interface ModelDefinitionChange {
  id: string;
  target_id: string;
  kind: ModelDefinitionKind;
  changed_by: string;
  changed_at: string;
  operation: "create" | "update";
  before: Outcome | Observation | null;
  after: Outcome | Observation;
}

export interface ModelDefinitionWritePayload<T extends Outcome | Observation> {
  changed_by: string;
  content: T;
}

export interface ModelDefinitionEditResponse<T extends Outcome | Observation> {
  content: T;
  affected_item_ids: string[];
  change: ModelDefinitionChange | null;
}

/**
 * 在当前模型工作版本中新增预期结果（POST /api/models/{id}/outcomes）
 */
export async function createOutcome(
  modelId: string,
  payload: ModelDefinitionWritePayload<Outcome>
): Promise<ModelDefinitionEditResponse<Outcome>> {
  return apiFetch<ModelDefinitionEditResponse<Outcome>>(
    `/api/models/${encodeURIComponent(modelId)}/outcomes`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

/**
 * 替换当前模型工作版本中的预期结果（PUT /api/models/{id}/outcomes/{outcome_id}）
 */
export async function updateOutcome(
  modelId: string,
  outcomeId: string,
  payload: ModelDefinitionWritePayload<Outcome>
): Promise<ModelDefinitionEditResponse<Outcome>> {
  return apiFetch<ModelDefinitionEditResponse<Outcome>>(
    `/api/models/${encodeURIComponent(modelId)}/outcomes/${encodeURIComponent(outcomeId)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
}

/**
 * 在当前模型工作版本中新增观察量（POST /api/models/{id}/observations）
 */
export async function createObservation(
  modelId: string,
  payload: ModelDefinitionWritePayload<Observation>
): Promise<ModelDefinitionEditResponse<Observation>> {
  return apiFetch<ModelDefinitionEditResponse<Observation>>(
    `/api/models/${encodeURIComponent(modelId)}/observations`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

/**
 * 替换当前模型工作版本中的观察量（PUT /api/models/{id}/observations/{observation_id}）
 */
export async function updateObservation(
  modelId: string,
  observationId: string,
  payload: ModelDefinitionWritePayload<Observation>
): Promise<ModelDefinitionEditResponse<Observation>> {
  return apiFetch<ModelDefinitionEditResponse<Observation>>(
    `/api/models/${encodeURIComponent(modelId)}/observations/${encodeURIComponent(
      observationId
    )}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
}

/**
 * 查询当前模型的预期结果与观察量修改历史（GET /api/models/{id}/definition-changes）
 */
export async function listDefinitionChanges(
  modelId: string,
  targetId?: string | null
): Promise<ModelDefinitionChange[]> {
  const query = new URLSearchParams();
  if (targetId && targetId.trim() !== "") {
    query.set("target_id", targetId.trim());
  }
  const qs = query.toString();
  return apiFetch<ModelDefinitionChange[]>(
    `/api/models/${encodeURIComponent(modelId)}/definition-changes${
      qs ? `?${qs}` : ""
    }`
  );
}
