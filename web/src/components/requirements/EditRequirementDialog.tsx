import React, { useState, useEffect, useMemo } from "react";
import { FileEdit, X, Loader2, Info } from "lucide-react";
import {
  type RequirementView,
  type ChangeRequest,
  updateRequirementText,
} from "@/api/models";
import { useDialogAccessibility } from "@/hooks/useDialogAccessibility";

export interface EditRequirementDialogProps {
  isOpen: boolean;
  onClose: () => void;
  modelId: string;
  requirement: RequirementView;
  hasBaselines: boolean;
  changeRequests: ChangeRequest[];
  onSuccess: (updated: RequirementView) => void;
}

/**
 * 修订工作版本需求原文对话框（PUT /api/models/{id}/requirements/{req_id}）
 * - 原文修改后自动清除「需澄清」状态，并按当前精化情况恢复为「已精化」或「未精化」
 * - 若模型已有基线，支持关联同模型未绑定且涉及当前需求的变更请求
 */
export const EditRequirementDialog: React.FC<EditRequirementDialogProps> = ({
  isOpen,
  onClose,
  modelId,
  requirement,
  hasBaselines,
  changeRequests,
  onSuccess,
}) => {
  const [text, setText] = useState(requirement.text);
  const [selectedCr, setSelectedCr] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { dialogRef } = useDialogAccessibility({
    isOpen,
    onClose,
  });

  // 过滤可用变更请求：非历史占位、尚未绑定目标基线、且涉及当前需求
  const eligibleChangeRequests = useMemo(
    () =>
      changeRequests.filter(
        (cr) =>
          !cr.legacy &&
          cr.to_baseline === null &&
          cr.affected.includes(requirement.id)
      ),
    [changeRequests, requirement.id]
  );

  useEffect(() => {
    if (isOpen) {
      setText(requirement.text);
      setSelectedCr(eligibleChangeRequests[0]?.id || "");
      setValidationError(null);
      setSubmitError(null);
    }
  }, [isOpen, requirement.id, requirement.text, eligibleChangeRequests]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) {
      setValidationError("需求原文不能为空");
      return;
    }

    try {
      setIsSubmitting(true);
      setValidationError(null);
      setSubmitError(null);
      const updated = await updateRequirementText(modelId, requirement.id, {
        text,
        change_request: selectedCr.trim() || null,
      });
      onSuccess(updated);
      onClose();
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : "修订需求原文失败");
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
        aria-labelledby="edit-req-dialog-title"
        tabIndex={-1}
        className="w-full max-w-lg rounded-xl border border-hairline bg-surface-card p-6 shadow-xl space-y-4 animate-in fade-in-50 zoom-in-95 duration-150 focus:outline-none"
      >
        <div className="flex items-center justify-between pb-3 border-b border-hairline">
          <div className="flex items-center gap-2">
            <FileEdit className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <h3
              id="edit-req-dialog-title"
              className="font-serif font-semibold text-base text-ink"
            >
              修订需求原文 <span className="font-mono">{requirement.id}</span>
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭修订需求原文对话框"
            className="p-1 rounded-md text-muted hover:text-ink hover:bg-surface focus:outline-none focus:ring-2 focus:ring-focus-ring"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-3 rounded-lg border border-hairline bg-surface text-xs text-body flex items-start gap-2">
          <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            修订原文会同步清除「需澄清」标记（既有基线快照保持不变）。若该需求已进入某份基线，须先登记涉及它的变更请求。
          </p>
        </div>

        {submitError && (
          <div
            role="alert"
            className="p-3 rounded-lg border border-[#a1202d]/40 dark:border-[#ff9b9b]/40 bg-[#f7dcdc]/60 dark:bg-[#45191d]/60 text-xs text-[#a1202d] dark:text-[#ff9b9b]"
          >
            {submitError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="edit-req-text-input"
              className="block text-xs font-medium text-ink"
            >
              需求原文 <span className="text-primary">*</span>
            </label>
            <textarea
              id="edit-req-text-input"
              rows={4}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (validationError) setValidationError(null);
              }}
              className="w-full px-3 py-2 rounded-md border border-hairline bg-canvas text-xs text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring"
            />
            {validationError && (
              <p role="alert" className="text-[11px] text-[#a1202d] dark:text-[#ff9b9b]">
                {validationError}
              </p>
            )}
          </div>

          {hasBaselines && (
            <div className="space-y-1.5">
              <label
                htmlFor="edit-req-cr-select"
                className="block text-xs font-medium text-ink"
              >
                关联变更请求（已入基线需求必填）
              </label>
              {eligibleChangeRequests.length > 0 ? (
                <select
                  id="edit-req-cr-select"
                  value={selectedCr}
                  onChange={(e) => setSelectedCr(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-md border border-hairline bg-canvas text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring"
                >
                  <option value="">不关联（仅未进入任何基线的需求可用）</option>
                  {eligibleChangeRequests.map((cr) => (
                    <option key={cr.id} value={cr.id}>
                      {cr.id} · {(cr.problem || "").slice(0, 36)}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-[11px] text-muted">
                  当前尚无涉及 {requirement.id} 的未绑定变更请求；若该需求尚未进入基线可直接保存，否则请先提交变更请求。
                </p>
              )}
            </div>
          )}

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
              disabled={isSubmitting}
              className="h-9 px-4 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-focus-ring inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>保存需求原文</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
