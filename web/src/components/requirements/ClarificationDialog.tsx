import React, { useState, useEffect } from "react";
import { HelpCircle, X, Loader2 } from "lucide-react";
import {
  type RequirementView,
  markRequirementClarification,
} from "@/api/models";
import { useDialogAccessibility } from "@/hooks/useDialogAccessibility";

export interface ClarificationDialogProps {
  isOpen: boolean;
  onClose: () => void;
  modelId: string;
  requirement: RequirementView;
  onSuccess: (updated: RequirementView) => void;
}

/**
 * 标记需求「需澄清」对话框（UC04 扩展 3a）
 * - 校验澄清问题去空白非空
 * - 调用 POST /api/models/{id}/requirements/{req_id}/clarification
 */
export const ClarificationDialog: React.FC<ClarificationDialogProps> = ({
  isOpen,
  onClose,
  modelId,
  requirement,
  onSuccess,
}) => {
  const [question, setQuestion] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { dialogRef } = useDialogAccessibility({
    isOpen,
    onClose,
  });

  useEffect(() => {
    if (isOpen) {
      setQuestion("");
      setValidationError(null);
      setSubmitError(null);
    }
  }, [isOpen, requirement.id]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) {
      setValidationError("请填写澄清问题（不能为空）");
      return;
    }

    try {
      setIsSubmitting(true);
      setValidationError(null);
      setSubmitError(null);
      const updated = await markRequirementClarification(
        modelId,
        requirement.id,
        trimmed
      );
      onSuccess(updated);
      onClose();
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : "标记需澄清失败");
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
        aria-labelledby="clarification-dialog-title"
        tabIndex={-1}
        className="w-full max-w-lg rounded-xl border border-hairline bg-surface-card p-6 shadow-xl space-y-4 animate-in fade-in-50 zoom-in-95 duration-150 focus:outline-none"
      >
        <div className="flex items-center justify-between pb-3 border-b border-hairline">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <h3
              id="clarification-dialog-title"
              className="font-serif font-semibold text-base text-ink"
            >
              标记需求需澄清 <span className="font-mono">{requirement.id}</span>
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭标记需澄清对话框"
            className="p-1 rounded-md text-muted hover:text-ink hover:bg-surface focus:outline-none focus:ring-2 focus:ring-focus-ring"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-3 rounded-lg border border-hairline bg-surface text-xs text-body space-y-1">
          <div className="text-[11px] font-mono text-muted">需求原文：</div>
          <p className="leading-relaxed text-ink">{requirement.text}</p>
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
              htmlFor="clarification-question-input"
              className="block text-xs font-medium text-ink"
            >
              澄清问题 (question) <span className="text-primary">*</span>
            </label>
            <textarea
              id="clarification-question-input"
              rows={3}
              value={question}
              onChange={(e) => {
                setQuestion(e.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder="请明确指出当前需求表述中存在歧义、边界遗漏或冲突的具体问题..."
              className="w-full px-3 py-2 rounded-md border border-hairline bg-canvas text-xs text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring"
            />
            {validationError && (
              <p role="alert" className="text-[11px] text-[#a1202d] dark:text-[#ff9b9b]">
                {validationError}
              </p>
            )}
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
              disabled={isSubmitting}
              className="h-9 px-4 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-focus-ring inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>确认标记需澄清</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
