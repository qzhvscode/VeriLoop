import React, { useState, useEffect } from "react";
import {
  CheckCircle2,
  XCircle,
  HelpCircle,
  AlertTriangle,
  Terminal,
  Wrench,
  Clock,
  ShieldCheck,
  Server,
  ChevronDown,
  Edit3,
  Bug,
  ArrowRight,
  Loader2,
  Lock,
  GitCommitHorizontal,
} from "lucide-react";
import {
  type ExecutionRecord,
  type Evidence,
  type CorrectableVerdict,
  type BaselineTestCaseItem,
} from "@/api/runs";
import { type Defect, type CorrectExecutionPayload } from "@/api/defects";
import { VERDICT_CONFIG } from "@/design-tokens/tokens";
import { VerdictBadge } from "@/components/common/VerdictBadge";
import { PendingVerdictBadge } from "./PendingVerdictBadge";
import { DefectStatusBadge } from "./DefectStatusBadge";

export interface ExecutionDetailProps {
  execution: ExecutionRecord | null;
  testCase?: BaselineTestCaseItem["test_case"] | null;
  relatedDefects?: Defect[];
  defaultCorrectedBy?: string;
  onCorrectVerdict?: (
    executionId: string,
    payload: CorrectExecutionPayload
  ) => Promise<void>;
  onConfirmDefect?: (defectId: string, description: string) => Promise<void>;
}

const CORRECTABLE_VERDICTS: CorrectableVerdict[] = [
  "PASS",
  "FAIL",
  "ERROR",
  "BLOCKED",
  "INCONCLUSIVE",
];

const formatJson = (val: unknown): string => {
  try {
    return JSON.stringify(val, null, 2);
  } catch {
    return String(val);
  }
};

const EvidenceBlock: React.FC<{ evidence: Evidence; defaultExpanded?: boolean }> = ({
  evidence,
  defaultExpanded = false,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  return (
    <div className="rounded-lg border border-hairline bg-surface/50 overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        aria-label={`${expanded ? "折叠" : "展开"}原始通信报文: ${evidence.method} ${evidence.path}`}
        className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-surface-strong/40 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Terminal className="w-3.5 h-3.5 text-muted shrink-0" aria-hidden="true" />
          <span className="font-mono text-xs font-medium text-ink truncate">
            {evidence.method} {evidence.path}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="px-2 py-0.5 rounded-md border border-hairline bg-surface font-mono text-[11px] text-ink">
            HTTP {evidence.status_code}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-muted transition-transform ${expanded ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </div>
      </button>
      {expanded && (
        <div className="p-3 border-t border-hairline bg-code-surface text-on-code text-[11px] font-mono overflow-x-auto space-y-2.5">
          <div>
            <div className="text-on-code/70 mb-1">Request Payload / Query:</div>
            <pre className="whitespace-pre-wrap break-all leading-relaxed">
              {formatJson(evidence.request)}
            </pre>
          </div>
          <div className="pt-2 border-t border-white/10">
            <div className="text-on-code/70 mb-1">
              Response Body (HTTP {evidence.status_code}):
            </div>
            <pre className="whitespace-pre-wrap break-all leading-relaxed">
              {formatJson(evidence.response)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};

const renderCheckResultIcon = (result: "pass" | "fail" | "unknown") => {
  if (result === "pass") {
    return (
      <span className="inline-flex items-center gap-1 text-[#2e7346] dark:text-[#86d19f] font-semibold">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>pass</span>
      </span>
    );
  }
  if (result === "fail") {
    return (
      <span className="inline-flex items-center gap-1 text-[#a1202d] dark:text-[#ff9b9b] font-semibold">
        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>fail</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[#1d6683] dark:text-[#86c6e0] font-semibold">
      <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>unknown</span>
    </span>
  );
};

/**
 * 单条用例执行证据、判定详情与缺陷/更正管理面板（SPEC-003 + T14.5）
 * - 保留原结论并列展示更正后结论与更正记录，绝不掩盖原判定
 * - 展示关联缺陷（状态徽章与判定结论严格分色）并支持对「待确认」缺陷确认说明
 * - 当 verdict 为空时渲染「待判定」并提示等待判定函数，绝不推算结论
 */
export const ExecutionDetail: React.FC<ExecutionDetailProps> = ({
  execution,
  testCase = null,
  relatedDefects = [],
  defaultCorrectedBy = "",
  onCorrectVerdict,
  onConfirmDefect,
}) => {
  const [showCorrectionForm, setShowCorrectionForm] = useState(false);
  const [selectedNewVerdict, setSelectedNewVerdict] = useState<string>("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctedBy, setCorrectedBy] = useState(defaultCorrectedBy);
  const [correctionValidationErr, setCorrectionValidationErr] = useState<string | null>(null);
  const [correctionSubmitErr, setCorrectionSubmitErr] = useState<string | null>(null);
  const [isSubmittingCorrection, setIsSubmittingCorrection] = useState(false);

  const [confirmingDefectId, setConfirmingDefectId] = useState<string | null>(null);
  const [defectDescInput, setDefectDescInput] = useState("");
  const [defectValidationErr, setDefectValidationErr] = useState<string | null>(null);
  const [defectSubmitErr, setDefectSubmitErr] = useState<string | null>(null);
  const [isSubmittingDefect, setIsSubmittingDefect] = useState(false);

  useEffect(() => {
    setShowCorrectionForm(false);
    setSelectedNewVerdict("");
    setCorrectionReason("");
    setCorrectedBy((prev) => prev || defaultCorrectedBy);
    setCorrectionValidationErr(null);
    setCorrectionSubmitErr(null);
    setConfirmingDefectId(null);
    setDefectDescInput("");
    setDefectValidationErr(null);
    setDefectSubmitErr(null);
  }, [execution?.id, defaultCorrectedBy]);

  if (!execution) {
    return (
      <div className="h-full min-h-[360px] flex flex-col items-center justify-center p-8 text-center rounded-xl border border-dashed border-hairline bg-surface/40">
        <Terminal className="w-8 h-8 text-muted mb-3" strokeWidth={1.5} aria-hidden="true" />
        <p className="font-serif text-sm font-semibold text-ink mb-1">
          请选择一条执行记录查看证据
        </p>
        <p className="text-xs text-muted max-w-sm leading-relaxed">
          点击左侧列表中的任意测试用例执行记录，即可展开其准备步骤（Prep）、原始通信报文（Actual）及 Oracle 逐项检查详情。
        </p>
      </div>
    );
  }

  const {
    prep,
    actual,
    verdict,
    verdict_detail,
    corrected_verdict,
    correction_reason,
    corrected_by,
    corrected_at,
    defects = [],
  } = execution;

  const canCorrect = Boolean(verdict && !corrected_verdict && onCorrectVerdict);
  const effectiveVerdict = corrected_verdict ?? verdict;
  const stDeriv =
    testCase?.method === "ST" && testCase.derivation && typeof testCase.derivation === "object"
      ? (testCase.derivation as { state?: string; event?: string; transition?: string; kind?: string })
      : null;
  const blockedReasonText =
    effectiveVerdict === "BLOCKED"
      ? verdict_detail?.message || prep?.failure?.message || verdict_detail?.reason || null
      : null;

  // 将 Execution.defects（简明引用）与基线全量缺陷对象合并展示完整字段
  const mergedDefects = defects.map((ref) => {
    const full = relatedDefects.find((d) => d.id === ref.id);
    return {
      id: ref.id,
      status: full?.status ?? ref.status,
      description: full?.description ?? null,
      reason: full?.reason ?? null,
      created_at: full?.created_at ?? null,
      confirmed_at: full?.confirmed_at ?? null,
      closed_at: full?.closed_at ?? null,
    };
  });

  const handleCorrectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCorrectVerdict || !verdict) return;

    if (!selectedNewVerdict || !CORRECTABLE_VERDICTS.includes(selectedNewVerdict as CorrectableVerdict)) {
      setCorrectionValidationErr("请选择更正后的判定结论");
      return;
    }
    if (selectedNewVerdict === verdict) {
      setCorrectionValidationErr("更正后的结论不能与原结论相同");
      return;
    }
    const trimmedReason = correctionReason.trim();
    if (!trimmedReason) {
      setCorrectionValidationErr("请填写更正理由（不能为空）");
      return;
    }
    const trimmedBy = correctedBy.trim();
    if (!trimmedBy) {
      setCorrectionValidationErr("请填写更正人（不能为空）");
      return;
    }

    try {
      setIsSubmittingCorrection(true);
      setCorrectionValidationErr(null);
      setCorrectionSubmitErr(null);
      await onCorrectVerdict(execution.id, {
        verdict: selectedNewVerdict as CorrectableVerdict,
        reason: trimmedReason,
        corrected_by: trimmedBy,
      });
      setShowCorrectionForm(false);
    } catch (err: unknown) {
      setCorrectionSubmitErr(err instanceof Error ? err.message : "提交结论更正失败");
    } finally {
      setIsSubmittingCorrection(false);
    }
  };

  const handleInlineConfirmDefect = async (e: React.FormEvent, defectId: string) => {
    e.preventDefault();
    if (!onConfirmDefect) return;
    const trimmed = defectDescInput.trim();
    if (!trimmed) {
      setDefectValidationErr("请填写缺陷确认说明（不能为空）");
      return;
    }
    try {
      setIsSubmittingDefect(true);
      setDefectValidationErr(null);
      setDefectSubmitErr(null);
      await onConfirmDefect(defectId, trimmed);
      setConfirmingDefectId(null);
      setDefectDescInput("");
    } catch (err: unknown) {
      setDefectSubmitErr(err instanceof Error ? err.message : "确认缺陷失败");
    } finally {
      setIsSubmittingDefect(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* 1. 执行摘要与原结论 / 更正后结论保留对比 */}
      <div className="pb-4 border-b border-hairline flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="font-mono font-bold text-sm text-ink">{execution.case_id}</h3>
            {verdict ? (
              corrected_verdict ? (
                <div className="inline-flex items-center gap-1.5 flex-wrap" aria-label="原结论与更正后结论对比">
                  <span className="text-[11px] font-sans text-muted">原结论:</span>
                  <VerdictBadge code={verdict} size="sm" />
                  <ArrowRight className="w-3.5 h-3.5 text-muted shrink-0" aria-hidden="true" />
                  <span className="text-[11px] font-sans text-ink font-semibold">更正后:</span>
                  <VerdictBadge code={corrected_verdict} emphasis={true} size="sm" />
                </div>
              ) : (
                <VerdictBadge code={verdict} emphasis={true} size="sm" />
              )
            ) : (
              <PendingVerdictBadge size="sm" />
            )}
          </div>
          <div className="flex items-center gap-2 text-xs font-mono text-muted flex-wrap">
            <span>
              预期结果: <strong className="text-ink">{execution.expected}</strong>
            </span>
            <span>·</span>
            <span>执行编号: {execution.id.slice(0, 8)}...</span>
          </div>
        </div>

        <div className="text-right text-[11px] font-mono text-muted space-y-0.5">
          <div className="flex items-center gap-1 justify-end">
            <Clock className="w-3 h-3" aria-hidden="true" />
            <span>开始: {new Date(execution.started_at).toLocaleString()}</span>
          </div>
          {execution.finished_at && (
            <div>完成: {new Date(execution.finished_at).toLocaleString()}</div>
          )}
        </div>
      </div>

      {/* 1.1 状态转换用例上下文（前置状态与施加事件） */}
      {testCase?.method === "ST" && (
        <section
          aria-label="状态转换用例上下文"
          className="p-3 rounded-lg border border-hairline bg-surface flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1 font-serif font-semibold text-ink">
              <GitCommitHorizontal className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
              <span>状态转换上下文:</span>
            </span>
            <span className="font-mono text-muted">
              状态机 <strong className="text-ink">{testCase.constraint}</strong>
            </span>
            {(stDeriv?.state || (testCase.preconditions && testCase.preconditions.length > 0)) && (
              <span className="font-mono text-muted">
                · 前置状态:{" "}
                <strong className="text-ink">
                  {stDeriv?.state || testCase.preconditions?.join("；")}
                </strong>
              </span>
            )}
            {stDeriv?.event && (
              <span className="font-mono text-muted">
                · 施加事件: <strong className="text-ink">{stDeriv.event}</strong>
              </span>
            )}
          </div>
          {stDeriv?.kind && (
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-canvas border border-hairline text-muted">
              {stDeriv.kind === "illegal_event" ? "非法事件验证" : "有效迁移验证"}
            </span>
          )}
        </section>
      )}

      {/* 1.2 BLOCKED 前置未满足阻塞原因（DESIGN.md §4 统一语义配色） */}
      {effectiveVerdict === "BLOCKED" && (
        <section
          role="status"
          aria-label="前置未满足阻塞原因"
          className="p-3.5 rounded-xl border border-[#d6bc82] dark:border-[#634f25] bg-[#f5e9cc]/70 dark:bg-[#3a2e14]/70 text-[#835600] dark:text-[#efc46b] space-y-1.5 text-xs"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 font-semibold">
              <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>执行被阻塞（BLOCKED）：前置条件无法满足</span>
            </div>
            {verdict_detail?.reason && (
              <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-canvas/80 text-ink border border-hairline">
                {verdict_detail.reason}
              </span>
            )}
          </div>
          <p className="leading-relaxed">
            {blockedReasonText || "靶场环境或前置状态未满足（例如不可观察状态或缺少可用实体）。"}
          </p>
          {prep?.failure && (
            <p className="font-mono text-[11px] opacity-90">
              失败步骤: [{prep.failure.step}] · {prep.failure.message}
            </p>
          )}
        </section>
      )}

      {/* 1.5 结论人工更正历史 / 交互表单 */}
      {corrected_verdict ? (
        <section
          aria-label="结论更正记录"
          className="p-3.5 rounded-xl border border-hairline bg-surface space-y-2 text-xs"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 font-serif font-semibold text-ink">
              <Edit3 className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
              <span>人工结论更正记录（每条执行记录仅允许更正一次）</span>
            </div>
            <span className="font-mono text-[11px] text-muted">
              更正人: <strong className="text-ink">{corrected_by || "—"}</strong>
              {corrected_at ? ` · ${new Date(corrected_at).toLocaleString()}` : ""}
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap text-[11px] text-muted">
            <span>原判定: <strong className="font-mono text-ink">{verdict}</strong></span>
            <span>→</span>
            <span>有效判定: <strong className="font-mono text-ink">{corrected_verdict}</strong></span>
          </div>
          <div className="p-2.5 rounded-md border border-hairline bg-canvas text-ink leading-relaxed">
            <span className="text-muted mr-1.5">更正理由:</span>
            <span>{correction_reason}</span>
          </div>
        </section>
      ) : canCorrect && (
        <section aria-label="人工结论更正" className="space-y-2">
          <div className="flex items-center justify-between gap-2 p-3 rounded-xl border border-hairline bg-surface">
            <div className="text-xs text-body">
              若当前机器判定结论与实际情况不符（例如应改判为 <code className="font-mono">ERROR</code> 或确认漏判为{" "}
              <code className="font-mono">FAIL</code>），可保留原结论并追加一次人工更正。
            </div>
            <button
              type="button"
              onClick={() => setShowCorrectionForm((prev) => !prev)}
              aria-expanded={showCorrectionForm}
              aria-label="更正当前执行记录判定结论"
              className="h-8 px-3 rounded-md border border-hairline bg-canvas text-xs font-medium text-ink hover:bg-surface-strong shrink-0 inline-flex items-center gap-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              <Edit3 className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
              <span>{showCorrectionForm ? "收起更正表单" : "更正结论"}</span>
            </button>
          </div>

          {showCorrectionForm && (
            <form
              onSubmit={handleCorrectionSubmit}
              className="p-4 rounded-xl border border-hairline bg-surface-card space-y-3"
              aria-label="执行结论更正表单"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-hairline">
                <span className="text-xs font-serif font-semibold text-ink">
                  提交结论更正（原结论将完整保留）
                </span>
                <span className="text-[11px] font-mono text-muted">
                  原结论: {verdict}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="correction-verdict-select"
                    className="block text-xs font-medium text-ink"
                  >
                    更正后结论 <span className="text-muted">(必填)</span>
                  </label>
                  <select
                    id="correction-verdict-select"
                    value={selectedNewVerdict}
                    onChange={(e) => {
                      setSelectedNewVerdict(e.target.value);
                      if (correctionValidationErr) setCorrectionValidationErr(null);
                    }}
                    className="w-full h-9 px-2.5 rounded-md border border-hairline bg-canvas text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring"
                  >
                    <option value="">请选择更正后结论...</option>
                    {CORRECTABLE_VERDICTS.filter((v) => v !== verdict).map((v) => (
                      <option key={v} value={v}>
                        {v} ({VERDICT_CONFIG[v].label})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="correction-operator-input"
                    className="block text-xs font-medium text-ink"
                  >
                    更正人 <span className="text-muted">(必填)</span>
                  </label>
                  <input
                    id="correction-operator-input"
                    type="text"
                    value={correctedBy}
                    onChange={(e) => {
                      setCorrectedBy(e.target.value);
                      if (correctionValidationErr) setCorrectionValidationErr(null);
                    }}
                    placeholder="填写提交更正的测试人员姓名"
                    className="w-full h-9 px-3 rounded-md border border-hairline bg-canvas text-xs text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="correction-reason-textarea"
                  className="block text-xs font-medium text-ink"
                >
                  更正理由 <span className="text-muted">(必填)</span>
                </label>
                <textarea
                  id="correction-reason-textarea"
                  rows={2}
                  value={correctionReason}
                  onChange={(e) => {
                    setCorrectionReason(e.target.value);
                    if (correctionValidationErr) setCorrectionValidationErr(null);
                  }}
                  placeholder="说明为何与原自动判定不同，例如：靶场返回 500 属于测试环境配置异常而非业务缺陷..."
                  className="w-full px-3 py-2 rounded-md border border-hairline bg-canvas text-xs text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring"
                />
              </div>

              {verdict === "FAIL" && selectedNewVerdict && selectedNewVerdict !== "FAIL" && (
                <p className="text-[11px] text-muted">
                  提示：将原 <code className="font-mono">FAIL</code> 更正为其他结论时，仅会自动撤销本记录关联的「待确认」缺陷；「已确认」缺陷保持不变。
                </p>
              )}
              {verdict !== "FAIL" && selectedNewVerdict === "FAIL" && (
                <p className="text-[11px] text-muted">
                  提示：更正为 <code className="font-mono">FAIL</code> 后，若同一基线下该用例尚无活动缺陷，系统将自动新建一条「待确认」缺陷。
                </p>
              )}

              {correctionValidationErr && (
                <p role="alert" className="text-[11px] text-[#a1202d] dark:text-[#ff9b9b]">
                  {correctionValidationErr}
                </p>
              )}
              {correctionSubmitErr && (
                <p role="alert" className="text-[11px] text-[#a1202d] dark:text-[#ff9b9b]">
                  提交失败：{correctionSubmitErr}
                </p>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowCorrectionForm(false);
                    setCorrectionValidationErr(null);
                    setCorrectionSubmitErr(null);
                  }}
                  className="h-8 px-3 rounded-md border border-hairline bg-canvas text-xs text-ink hover:bg-surface-strong"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingCorrection}
                  className="h-8 px-3.5 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  {isSubmittingCorrection && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  )}
                  <span>提交结论更正</span>
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* 1.8 本条执行记录直接检出的缺陷 */}
      {mergedDefects.length > 0 && (
        <section aria-label="本执行记录关联缺陷" className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-serif font-semibold text-ink">
            <Bug className="w-3.5 h-3.5 text-ink" aria-hidden="true" />
            <span>本记录关联缺陷 ({mergedDefects.length})</span>
          </div>
          <div className="space-y-2">
            {mergedDefects.map((defect) => {
              const isConfirmOpen = confirmingDefectId === defect.id;
              return (
                <div
                  key={defect.id}
                  className="p-3 rounded-lg border border-hairline bg-surface space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-semibold text-ink">
                        缺陷 #{defect.id.slice(0, 8)}
                      </span>
                      <DefectStatusBadge status={defect.status} />
                    </div>
                    {defect.status === "待确认" && onConfirmDefect && !isConfirmOpen && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmingDefectId(defect.id);
                          setDefectDescInput("");
                          setDefectValidationErr(null);
                          setDefectSubmitErr(null);
                        }}
                        aria-label={`确认关联缺陷 ${defect.id.slice(0, 8)}`}
                        className="h-7 px-2.5 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground text-[11px] font-semibold"
                      >
                        确认缺陷
                      </button>
                    )}
                  </div>

                  {defect.description && (
                    <p className="text-xs text-body">
                      <span className="text-muted">确认说明：</span>
                      {defect.description}
                    </p>
                  )}
                  {defect.reason && (
                    <p className="text-xs text-muted">
                      撤销原因：{defect.reason}
                    </p>
                  )}

                  {isConfirmOpen && defect.status === "待确认" && (
                    <form
                      onSubmit={(e) => handleInlineConfirmDefect(e, defect.id)}
                      className="p-3 rounded-md border border-hairline bg-canvas space-y-2.5"
                    >
                      <label
                        htmlFor={`inline-defect-desc-${defect.id}`}
                        className="block text-xs font-medium text-ink"
                      >
                        缺陷确认说明 <span className="text-muted">(必填)</span>
                      </label>
                      <textarea
                        id={`inline-defect-desc-${defect.id}`}
                        rows={2}
                        value={defectDescInput}
                        onChange={(e) => {
                          setDefectDescInput(e.target.value);
                          if (defectValidationErr) setDefectValidationErr(null);
                        }}
                        placeholder="请输入确认缺陷的说明..."
                        className="w-full px-2.5 py-1.5 rounded-md border border-hairline bg-surface text-xs text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring"
                      />
                      {defectValidationErr && (
                        <p role="alert" className="text-[11px] text-[#a1202d] dark:text-[#ff9b9b]">
                          {defectValidationErr}
                        </p>
                      )}
                      {defectSubmitErr && (
                        <p role="alert" className="text-[11px] text-[#a1202d] dark:text-[#ff9b9b]">
                          {defectSubmitErr}
                        </p>
                      )}
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmingDefectId(null)}
                          className="h-7 px-2.5 rounded border border-hairline bg-surface text-[11px] text-ink"
                        >
                          取消
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmittingDefect}
                          className="h-7 px-3 rounded bg-primary text-primary-foreground text-[11px] font-semibold disabled:opacity-50"
                        >
                          {isSubmittingDefect ? "提交中..." : "提交确认"}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. Oracle 判定详情与逐项检查 (verdict_detail) */}
      <section aria-label="判定结论与逐项检查" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-serif font-semibold text-ink">
            <ShieldCheck className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
            <span>Oracle 判定结论与逐项检查 (SPEC-003 §5–6)</span>
          </div>
          {verdict_detail?.reason && (
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface border border-hairline text-ink">
              原因码: {verdict_detail.reason}
            </span>
          )}
        </div>

        {!verdict || !verdict_detail ? (
          <div className="p-3.5 rounded-lg border border-dashed border-hairline bg-surface text-xs text-muted leading-relaxed">
            <p className="font-medium text-ink mb-1">当前状态：待判定</p>
            <p>
              后端判定函数（M2 `judge`）尚未产出结果，`verdict` 为空。界面严格遵循真实性红线，不根据 HTTP 状态码或响应体自行推算结论，请等待判定函数就绪并执行判定。
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="p-3 rounded-lg border border-hairline bg-surface text-xs text-ink leading-relaxed">
              {verdict_detail.message}
            </div>

            {verdict_detail.checks.length > 0 && (
              <div className="rounded-lg border border-hairline overflow-x-auto bg-canvas">
                <table className="w-full text-left text-xs font-mono">
                  <thead>
                    <tr className="border-b border-hairline bg-surface-card text-[11px] text-muted">
                      <th className="py-1.5 px-2.5 font-medium">检查类别</th>
                      <th className="py-1.5 px-2.5 font-medium">目标 / 操作</th>
                      <th className="py-1.5 px-2.5 font-medium">预期值</th>
                      <th className="py-1.5 px-2.5 font-medium">实际值</th>
                      <th className="py-1.5 px-2.5 font-medium">结果</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {verdict_detail.checks.map((chk, idx) => (
                      <tr key={idx} className="hover:bg-surface-card/40">
                        <td className="py-1.5 px-2.5 text-ink">{chk.kind}</td>
                        <td className="py-1.5 px-2.5 text-ink">
                          {chk.target ? `${chk.target} (${chk.op})` : chk.op}
                        </td>
                        <td className="py-1.5 px-2.5 text-ink break-all">{chk.expected}</td>
                        <td className="py-1.5 px-2.5 text-ink break-all">
                          {chk.actual === null ? (
                            <span className="text-muted italic">null</span>
                          ) : (
                            chk.actual
                          )}
                        </td>
                        <td className="py-1.5 px-2.5">
                          <div>{renderCheckResultIcon(chk.result)}</div>
                          {chk.note && (
                            <div className="text-[10px] text-muted font-sans mt-0.5">
                              {chk.note}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. 前置条件准备步骤与绑定变量 (prep) */}
      <section aria-label="前置条件准备过程" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-serif font-semibold text-ink">
            <Wrench className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
            <span>
              {testCase?.method === "ST"
                ? "状态转换准备步骤与夹具绑定 (Prep Steps & Bindings)"
                : "前置条件准备 (Prep Steps & Bindings)"}
            </span>
          </div>
          {prep && (
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface border border-hairline text-ink">
              状态: {prep.status === "ready" ? "ready（就绪）" : "failed（准备失败）"}
            </span>
          )}
        </div>

        {!prep ? (
          <div className="p-3 rounded-lg border border-hairline bg-surface text-xs text-muted">
            暂无准备步骤记录。
          </div>
        ) : (
          <div className="space-y-3">
            {prep.failure && (
              <div className="p-3 rounded-lg border border-hairline bg-surface-card text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-ink">
                  <AlertTriangle className="w-3.5 h-3.5 text-body shrink-0" aria-hidden="true" />
                  <span>
                    准备失败于步骤 [{prep.failure.step}] · 归类:{" "}
                    {prep.failure.kind === "environment_error"
                      ? "environment_error（环境故障）"
                      : "precondition_unmet（前置条件不满足）"}
                  </span>
                </div>
                <p className="font-mono text-body pl-5">{prep.failure.message}</p>
              </div>
            )}

            {prep.steps.length > 0 && (
              <div className="rounded-lg border border-hairline overflow-hidden bg-surface">
                <ul className="divide-y divide-hairline text-xs">
                  {prep.steps.map((step, idx) => (
                    <li
                      key={idx}
                      className="flex items-center justify-between gap-3 px-3 py-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {step.ok ? (
                          <CheckCircle2
                            className="w-3.5 h-3.5 text-[#2e7346] dark:text-[#86d19f] shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <XCircle
                            className="w-3.5 h-3.5 text-[#a1202d] dark:text-[#ff9b9b] shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span className="font-mono text-[11px] text-muted shrink-0">
                          #{idx + 1}
                        </span>
                        <span className="font-sans font-medium text-ink truncate">
                          {step.name}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-muted shrink-0">
                        {step.detail}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {Object.keys(prep.bindings).length > 0 && (
              <div className="rounded-lg border border-hairline overflow-hidden bg-canvas">
                <table className="w-full text-left text-xs font-mono">
                  <thead>
                    <tr className="border-b border-hairline bg-surface-card text-[11px] text-muted">
                      <th className="py-1 px-2.5 font-medium">夹具 / 时钟绑定变量</th>
                      <th className="py-1 px-2.5 font-medium">实际取值</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {Object.entries(prep.bindings).map(([k, v]) => (
                      <tr key={k}>
                        <td className="py-1 px-2.5 text-ink font-semibold">{k}</td>
                        <td className="py-1 px-2.5 text-ink">{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 4. 被测系统请求与实际响应观察量 (actual) */}
      <section aria-label="实际请求与响应证据" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-serif font-semibold text-ink">
            <Server className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
            <span>实际响应、观察量与通信证据 (Actual & Evidence)</span>
          </div>
          {actual && (
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface border border-hairline text-ink">
              transport: {actual.transport}
            </span>
          )}
        </div>

        {!actual ? (
          <div className="p-3.5 rounded-lg border border-hairline bg-surface text-xs text-muted leading-relaxed">
            未发起被测系统业务请求（`actual` 为空）。通常由前置条件或夹具准备阶段失败导致，系统已阻断后续调用。
          </div>
        ) : (
          <div className="space-y-3">
            {/* HTTP 状态与错误码 */}
            <div className="grid grid-cols-3 gap-3 p-3 rounded-lg border border-hairline bg-surface text-xs">
              <div>
                <span className="text-[11px] text-muted block mb-0.5">传输状态</span>
                <span className="font-mono font-semibold text-ink">{actual.transport}</span>
              </div>
              <div>
                <span className="text-[11px] text-muted block mb-0.5">实际 HTTP 状态</span>
                <span className="font-mono font-semibold text-ink">
                  {actual.http_status ?? "—"}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-muted block mb-0.5">实际错误码</span>
                <span className="font-mono text-ink">{actual.error_code ?? "—"}</span>
              </div>
            </div>

            {/* 观察量字典 */}
            {Object.keys(actual.observed).length > 0 && (
              <div className="rounded-lg border border-hairline overflow-hidden bg-canvas">
                <table className="w-full text-left text-xs font-mono">
                  <thead>
                    <tr className="border-b border-hairline bg-surface-card text-[11px] text-muted">
                      <th className="py-1.5 px-2.5 font-medium">观察量 (Observed)</th>
                      <th className="py-1.5 px-2.5 font-medium">读取结果</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {Object.entries(actual.observed).map(([obsKey, obsVal]) => (
                      <tr key={obsKey}>
                        <td className="py-1.5 px-2.5 text-ink font-semibold">{obsKey}</td>
                        <td className="py-1.5 px-2.5 text-ink">
                          {obsVal === null ? (
                            <span className="text-muted italic">null（被测系统未返回）</span>
                          ) : (
                            obsVal
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* 原始请求/响应报文块（使用 code-surface / on-code 规范样式） */}
            {actual.evidence.length > 0 && (
              <div className="space-y-2">
                <span className="text-[11px] text-muted font-medium block">
                  原始通信报文 ({actual.evidence.length} 次交互):
                </span>
                {actual.evidence.map((ev, idx) => (
                  <EvidenceBlock
                    key={idx}
                    evidence={ev}
                    defaultExpanded={idx === actual.evidence.length - 1}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
