import { apiFetch } from "./client";
import {
  type CorrectableVerdict,
  type DefectStatus,
  type ExecutionRecord,
} from "./runs";

/**
 * 缺陷完整记录（对齐 docs/api/openapi.yaml Defect）
 */
export interface Defect {
  id: string;
  status: DefectStatus;
  execution_id: string;
  case_id: string;
  run_id: string;
  baseline_id: string;
  description: string | null;
  created_at: string;
  confirmed_at: string | null;
  closed_at: string | null;
  reason: string | null;
}

export interface CorrectExecutionPayload {
  verdict: CorrectableVerdict;
  reason: string;
  corrected_by: string;
}

export interface ConfirmDefectPayload {
  description: string;
}

export interface ListDefectsParams {
  baseline_id?: string;
  status?: DefectStatus;
}

/**
 * 提交执行结论人工更正（POST /api/executions/{id}/correction）
 * - 每条执行记录仅允许更正一次，重复提交或尚无原结论返回 409
 * - 将 FAIL 更正为其他结论时，只撤销本记录关联的待确认缺陷
 */
export async function correctExecutionVerdict(
  executionId: string,
  payload: CorrectExecutionPayload
): Promise<ExecutionRecord> {
  return apiFetch<ExecutionRecord>(
    `/api/executions/${encodeURIComponent(executionId)}/correction`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

/**
 * 查询缺陷列表（GET /api/defects?baseline_id=&status=）
 */
export async function listDefects(params?: ListDefectsParams): Promise<Defect[]> {
  const query = new URLSearchParams();
  if (params?.baseline_id) {
    query.set("baseline_id", params.baseline_id);
  }
  if (params?.status) {
    query.set("status", params.status);
  }
  const qs = query.toString();
  return apiFetch<Defect[]>(`/api/defects${qs ? `?${qs}` : ""}`);
}

/**
 * 确认待确认的缺陷（POST /api/defects/{id}/confirm）
 * - 缺陷不在「待确认」状态时返回 409，确认说明为空返回 422
 */
export async function confirmDefect(
  defectId: string,
  payload: ConfirmDefectPayload
): Promise<Defect> {
  return apiFetch<Defect>(`/api/defects/${encodeURIComponent(defectId)}/confirm`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
