import React, { useState } from "react";
import { BaselineResponse, createBaseline } from "@/api/models";
import { useDialogAccessibility } from "@/hooks/useDialogAccessibility";
import { X, ShieldCheck, AlertCircle, Loader2 } from "lucide-react";

interface CreateBaselineDialogProps {
  isOpen: boolean;
  onClose: () => void;
  modelId: string;
  isEligible: boolean;
  ineligibilityReason?: string;
  onSuccess: (baseline: BaselineResponse) => void;
}

const BASELINE_ID_REGEX = /^[A-Za-z][A-Za-z0-9_-]*-B[1-9][0-9]*$/;

export const CreateBaselineDialog: React.FC<CreateBaselineDialogProps> = ({
  isOpen,
  onClose,
  modelId,
  isEligible,
  ineligibilityReason,
  onSuccess,
}) => {
  const [baselineId, setBaselineId] = useState<string>("TL-B1");
  // 建议 4：批准人输入框默认留空或记住上次输入，不预填任何具体角色身份
  const [approvedBy, setApprovedBy] = useState<string>(() => {
    return localStorage.getItem("veriloop_approved_by") || "";
  });
  const [parent, setParent] = useState<string>("");
  const [changeRequest, setChangeRequest] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { dialogRef } = useDialogAccessibility({
    isOpen,
    onClose,
  });

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEligible) {
      setError(ineligibilityReason || "当前模型未满足建立基线的条件");
      return;
    }

    if (!baselineId.trim() || !BASELINE_ID_REGEX.test(baselineId.trim())) {
      setError("基线编号格式无效，必须符合正则：^[A-Za-z][A-Za-z0-9_-]*-B[1-9][0-9]*$（例如：TL-B1）");
      return;
    }

    if (!approvedBy.trim()) {
      setError("请填写批准人姓名（approved_by）");
      return;
    }

    if (parent.trim() && !changeRequest.trim()) {
      setError("指定父基线时必须同时填写变更请求编号（例如：CR-004）");
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);
      localStorage.setItem("veriloop_approved_by", approvedBy.trim());
      const res = await createBaseline(modelId, {
        id: baselineId.trim(),
        approved_by: approvedBy.trim(),
        parent: parent.trim() || null,
        change_request: changeRequest.trim() || null,
      });
      onSuccess(res);
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "建立需求基线失败";
      setError(msg);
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
        aria-labelledby="baseline-dialog-title"
        tabIndex={-1}
        className="w-full max-w-lg rounded-xl border border-hairline bg-surface-card p-6 shadow-xl space-y-5 animate-in fade-in-50 zoom-in-95 duration-150 focus:outline-none"
      >
        <div className="flex items-center justify-between pb-3 border-b border-hairline">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-primary" aria-hidden="true" />
            <h3 id="baseline-dialog-title" className="font-serif font-semibold text-base text-ink">
              建立受控需求基线 (Baseline)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭对话框"
            className="p-1 rounded-md text-muted hover:text-ink hover:bg-surface focus:outline-none focus:ring-2 focus:ring-focus-ring"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {!isEligible && ineligibilityReason && (
          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" aria-hidden="true" />
            <div className="leading-relaxed">
              <strong>暂不可建立基线：</strong>
              <span>{ineligibilityReason}</span>
            </div>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="baseline-id-input" className="text-xs font-medium text-ink block">
              基线编号 (Baseline ID) <span className="text-primary">*</span>
            </label>
            <input
              id="baseline-id-input"
              type="text"
              value={baselineId}
              onChange={(e) => setBaselineId(e.target.value)}
              placeholder="例如：TL-B1"
              className="w-full h-9 px-3 rounded-md border border-hairline bg-canvas text-xs font-mono text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring"
            />
            <p className="text-[11px] text-muted">
              格式规范：&lt;项目代号&gt;-B&lt;序号&gt;，基线一经建立完全不可篡改。
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="approved-by-input" className="text-xs font-medium text-ink block">
              批准人 (Approved By) <span className="text-primary">*</span>
            </label>
            <input
              id="approved-by-input"
              type="text"
              value={approvedBy}
              onChange={(e) => setApprovedBy(e.target.value)}
              placeholder="例如：演示数据"
              className="w-full h-9 px-3 rounded-md border border-hairline bg-canvas text-xs text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-hairline">
            <div className="space-y-1.5">
              <label htmlFor="parent-baseline-input" className="text-xs font-medium text-ink block">
                父基线 ID (可选)
              </label>
              <input
                id="parent-baseline-input"
                type="text"
                value={parent}
                onChange={(e) => setParent(e.target.value)}
                placeholder="首个基线留空"
                className="w-full h-9 px-3 rounded-md border border-hairline bg-canvas text-xs font-mono text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="change-request-input" className="text-xs font-medium text-ink block">
                变更请求 (CR, 可选)
              </label>
              <input
                id="change-request-input"
                type="text"
                value={changeRequest}
                onChange={(e) => setChangeRequest(e.target.value)}
                placeholder="例如：CR-004"
                className="w-full h-9 px-3 rounded-md border border-hairline bg-canvas text-xs font-mono text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring"
              />
            </div>
          </div>

          <div className="pt-3 flex items-center justify-end gap-2 border-t border-hairline">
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
              disabled={isSubmitting || !isEligible}
              className="h-9 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-focus-ring flex items-center gap-1.5 disabled:opacity-50"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>确认封版并建立基线</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
