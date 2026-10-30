import React, { useState } from "react";
import { ReviewStatus, submitReview } from "@/api/models";
import { useDialogAccessibility } from "@/hooks/useDialogAccessibility";
import { X, CheckCircle2, AlertCircle, XCircle, Loader2 } from "lucide-react";

interface ReviewDialogProps {
  isOpen: boolean;
  onClose: () => void;
  modelId: string;
  itemId: string;
  currentStatus?: ReviewStatus | string;
  onSuccess: () => void;
}

export const ReviewDialog: React.FC<ReviewDialogProps> = ({
  isOpen,
  onClose,
  modelId,
  itemId,
  currentStatus = "draft",
  onSuccess,
}) => {
  const [decision, setDecision] = useState<"approved" | "needs_change" | "rejected">(
    currentStatus === "approved" || currentStatus === "needs_change" || currentStatus === "rejected"
      ? currentStatus
      : "approved"
  );
  // 建议 4：评审人输入框默认留空，或记住上次输入的值，不预填任何角色身份
  const [reviewer, setReviewer] = useState<string>(() => {
    return localStorage.getItem("veriloop_reviewer") || "";
  });
  const [comment, setComment] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { dialogRef } = useDialogAccessibility({
    isOpen,
    onClose,
  });

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewer.trim()) {
      setError("请填写评审人姓名");
      return;
    }
    if (!comment.trim()) {
      setError("请填写评审意见");
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);
      localStorage.setItem("veriloop_reviewer", reviewer.trim());
      await submitReview(modelId, itemId, {
        decision,
        reviewer: reviewer.trim(),
        comment: comment.trim(),
      });
      onSuccess();
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "提交评审记录失败";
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
        aria-labelledby="review-dialog-title"
        tabIndex={-1}
        className="w-full max-w-lg rounded-xl border border-hairline bg-surface-card p-6 shadow-xl space-y-5 animate-in fade-in-50 zoom-in-95 duration-150 focus:outline-none"
      >
        <div className="flex items-center justify-between pb-3 border-b border-hairline">
          <div>
            <h3 id="review-dialog-title" className="font-serif font-semibold text-base text-ink">
              追加人工评审记录
            </h3>
            <p className="text-xs text-muted font-mono mt-0.5">目标约束条目: {itemId}</p>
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

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* 评审决定选项 */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-ink block">评审结论</label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setDecision("approved")}
                aria-pressed={decision === "approved"}
                className={`py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                  decision === "approved"
                    ? "bg-sky-50 text-sky-800 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-700 ring-2 ring-sky-400/30"
                    : "bg-surface border-hairline text-muted hover:text-ink"
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <span>通过</span>
              </button>

              <button
                type="button"
                onClick={() => setDecision("needs_change")}
                aria-pressed={decision === "needs_change"}
                className={`py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                  decision === "needs_change"
                    ? "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700 ring-2 ring-amber-400/30"
                    : "bg-surface border-hairline text-muted hover:text-ink"
                }`}
              >
                <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span>需修改</span>
              </button>

              <button
                type="button"
                onClick={() => setDecision("rejected")}
                aria-pressed={decision === "rejected"}
                className={`py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                  decision === "rejected"
                    ? "bg-zinc-100 text-zinc-900 border-zinc-400 dark:bg-zinc-800 dark:text-zinc-100 dark:border-zinc-600 ring-2 ring-zinc-400/30"
                    : "bg-surface border-hairline text-muted hover:text-ink"
                }`}
              >
                <XCircle className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-400" aria-hidden="true" />
                <span>驳回</span>
              </button>
            </div>
          </div>

          {/* 评审人 */}
          <div className="space-y-1.5">
            <label htmlFor="reviewer-name-input" className="text-xs font-medium text-ink block">
              评审人
            </label>
            <input
              id="reviewer-name-input"
              type="text"
              value={reviewer}
              onChange={(e) => setReviewer(e.target.value)}
              placeholder="请输入评审人姓名（留空不预填）"
              className="w-full h-9 px-3 rounded-md border border-hairline bg-canvas text-xs text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring"
            />
          </div>

          {/* 评审意见 */}
          <div className="space-y-1.5">
            <label htmlFor="review-comment-input" className="text-xs font-medium text-ink block">
              评审意见与核对说明
            </label>
            <textarea
              id="review-comment-input"
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="请详述核验理由，例如：已核对业务规则基线 REQ-ORD-08，有效区间与离散步长无误。"
              className="w-full p-2.5 rounded-md border border-hairline bg-canvas text-xs text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring leading-relaxed"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2 border-t border-hairline">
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
              className="h-9 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-focus-ring flex items-center gap-1.5 disabled:opacity-50"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>保存评审记录</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
