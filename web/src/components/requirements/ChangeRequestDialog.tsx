import React, { useState, useEffect } from "react";
import {
  GitPullRequest,
  X,
  Loader2,
  CheckSquare,
  Square,
  AlertCircle,
} from "lucide-react";
import {
  type Requirement,
  type BaselineSummary,
  type ChangeRequest,
  createChangeRequest,
} from "@/api/models";
import { useDialogAccessibility } from "@/hooks/useDialogAccessibility";
import { cn } from "@/lib/utils";

export interface ChangeRequestDialogProps {
  isOpen: boolean;
  onClose: () => void;
  modelId: string;
  baselines: BaselineSummary[];
  requirements: Requirement[];
  defaultSelectedReqIds?: string[];
  onSuccess: (created: ChangeRequest) => void;
}

/**
 * 提交变更请求对话框（UC12，POST /api/models/{id}/change-requests）
 * - 校验问题、变更内容非空，且至少勾选 1 条涉及需求
 * - 需基于模型已有基线提交，保存后由服务端分配编号（CR-001...）
 */
export const ChangeRequestDialog: React.FC<ChangeRequestDialogProps> = ({
  isOpen,
  onClose,
  modelId,
  baselines,
  requirements,
  defaultSelectedReqIds = [],
  onSuccess,
}) => {
  const [fromBaseline, setFromBaseline] = useState<string>("");
  const [problem, setProblem] = useState("");
  const [change, setChange] = useState("");
  const [affected, setAffected] = useState<string[]>(defaultSelectedReqIds);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { dialogRef } = useDialogAccessibility({
    isOpen,
    onClose,
  });

  useEffect(() => {
    if (isOpen) {
      const latest = baselines[baselines.length - 1]?.id || "";
      setFromBaseline(latest);
      setProblem("");
      setChange("");
      setAffected(defaultSelectedReqIds);
      setValidationError(null);
      setSubmitError(null);
    }
  }, [isOpen, baselines, defaultSelectedReqIds]);

  if (!isOpen) return null;

  const hasBaselines = baselines.length > 0;

  const toggleReq = (reqId: string) => {
    setAffected((prev) =>
      prev.includes(reqId) ? prev.filter((id) => id !== reqId) : [...prev, reqId]
    );
    if (validationError) setValidationError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasBaselines) {
      setValidationError("模型尚无已建立的需求基线，无法提交变更请求");
      return;
    }
    if (!problem.trim()) {
      setValidationError("请填写变更问题描述（不能为空）");
      return;
    }
    if (!change.trim()) {
      setValidationError("请填写具体变更内容（不能为空）");
      return;
    }
    if (affected.length === 0) {
      setValidationError("请至少选择 1 条涉及需求");
      return;
    }

    try {
      setIsSubmitting(true);
      setValidationError(null);
      setSubmitError(null);
      const created = await createChangeRequest(modelId, {
        problem: problem.trim(),
        change: change.trim(),
        affected,
        from_baseline: fromBaseline || null,
      });
      onSuccess(created);
      onClose();
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : "提交变更请求失败");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cr-dialog-title"
        tabIndex={-1}
        className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-xl border border-hairline bg-surface-card p-6 shadow-xl space-y-4 animate-in fade-in-50 zoom-in-95 duration-150 focus:outline-none"
      >
        <div className="flex items-center justify-between pb-3 border-b border-hairline shrink-0">
          <div className="flex items-center gap-2">
            <GitPullRequest className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <h3 id="cr-dialog-title" className="font-serif font-semibold text-base text-ink">
              提交需求变更请求 (Change Request)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭提交变更请求对话框"
            className="p-1 rounded-md text-muted hover:text-ink hover:bg-surface focus:outline-none focus:ring-2 focus:ring-focus-ring"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto pr-1 space-y-4 flex-1">
          {!hasBaselines && (
            <div
              role="alert"
              className="p-3 rounded-lg border border-hairline bg-surface text-xs text-ink flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-body shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                变更请求用于登记已封版基线的后续修改，需先至少建立 1 份需求基线后才可提交。
              </span>
            </div>
          )}

          {submitError && (
            <div
              role="alert"
              className="p-3 rounded-lg border border-[#a1202d]/40 dark:border-[#ff9b9b]/40 bg-[#f7dcdc]/60 dark:bg-[#45191d]/60 text-xs text-[#a1202d] dark:text-[#ff9b9b]"
            >
              {submitError}
            </div>
          )}

          <form id="cr-submit-form" onSubmit={handleSubmit} className="space-y-4">
            {hasBaselines && (
              <div className="space-y-1.5">
                <label htmlFor="cr-from-baseline" className="block text-xs font-medium text-ink">
                  基于源基线 (from_baseline)
                </label>
                <select
                  id="cr-from-baseline"
                  value={fromBaseline}
                  onChange={(e) => setFromBaseline(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-md border border-hairline bg-canvas text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring"
                >
                  {baselines.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.id} (批准人: {b.approved_by})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="cr-problem-input" className="block text-xs font-medium text-ink">
                问题描述 (problem) <span className="text-primary">*</span>
              </label>
              <textarea
                id="cr-problem-input"
                rows={2}
                value={problem}
                onChange={(e) => {
                  setProblem(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                placeholder="说明为什么需要变更（如发现二义性、业务规则调整等）..."
                className="w-full px-3 py-2 rounded-md border border-hairline bg-canvas text-xs text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cr-change-input" className="block text-xs font-medium text-ink">
                变更内容 (change) <span className="text-primary">*</span>
              </label>
              <textarea
                id="cr-change-input"
                rows={2}
                value={change}
                onChange={(e) => {
                  setChange(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                placeholder="描述拟修订的需求原文或约束调整范围..."
                className="w-full px-3 py-2 rounded-md border border-hairline bg-canvas text-xs text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-ink">
                  涉及需求 (affected) <span className="text-primary">*</span>
                </span>
                <span className="font-mono text-[11px] text-muted">
                  已选 {affected.length} / {requirements.length}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-40 overflow-y-auto p-2 rounded-lg border border-hairline bg-canvas">
                {requirements.map((req) => {
                  const checked = affected.includes(req.id);
                  return (
                    <button
                      key={req.id}
                      type="button"
                      onClick={() => toggleReq(req.id)}
                      aria-pressed={checked}
                      aria-label={`${checked ? "取消勾选" : "勾选"}涉及需求 ${req.id}`}
                      className={cn(
                        "flex items-center gap-1.5 px-2 py-1 rounded text-left text-[11px] font-mono border transition-colors",
                        checked
                          ? "bg-surface-strong border-ink/40 text-ink font-semibold"
                          : "bg-surface border-hairline text-muted hover:text-ink"
                      )}
                    >
                      {checked ? (
                        <CheckSquare className="w-3 h-3 text-primary shrink-0" aria-hidden="true" />
                      ) : (
                        <Square className="w-3 h-3 shrink-0" aria-hidden="true" />
                      )}
                      <span className="truncate">{req.id}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {validationError && (
              <p role="alert" className="text-[11px] text-[#a1202d] dark:text-[#ff9b9b]">
                {validationError}
              </p>
            )}
          </form>
        </div>

        <div className="pt-3 flex items-center justify-end gap-2 border-t border-hairline shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="h-9 px-3.5 rounded-md border border-hairline bg-canvas text-ink text-xs font-medium hover:bg-surface focus:outline-none focus:ring-2 focus:ring-focus-ring"
          >
            取消
          </button>
          <button
            type="submit"
            form="cr-submit-form"
            disabled={isSubmitting || !hasBaselines}
            className="h-9 px-4 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-focus-ring inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
            <span>提交变更请求</span>
          </button>
        </div>
      </div>
    </div>
  );
};
