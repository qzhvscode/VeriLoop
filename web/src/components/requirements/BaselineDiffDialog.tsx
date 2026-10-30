import React, { useState } from "react";
import { DiffResponse, getBaselineDiff } from "@/api/models";
import { useDialogAccessibility } from "@/hooks/useDialogAccessibility";
import { X, GitCompare, Loader2, Plus, Minus, Edit, MessageSquareQuote } from "lucide-react";

interface BaselineDiffDialogProps {
  isOpen: boolean;
  onClose: () => void;
  defaultBaselineA?: string;
}

export const BaselineDiffDialog: React.FC<BaselineDiffDialogProps> = ({
  isOpen,
  onClose,
  defaultBaselineA = "TL-B1",
}) => {
  const [baselineA, setBaselineA] = useState<string>(defaultBaselineA);
  const [baselineB, setBaselineB] = useState<string>("");
  const [diff, setDiff] = useState<DiffResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { dialogRef } = useDialogAccessibility({
    isOpen,
    onClose,
  });

  if (!isOpen) return null;

  const handleCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!baselineA.trim() || !baselineB.trim()) {
      setError("请完整输入待对比的两个基线编号");
      return;
    }
    if (baselineA.trim() === baselineB.trim()) {
      setError("基线 A 与基线 B 编号相同，请选择两个不同的基线进行差异比对");
      return;
    }

    try {
      setIsLoading(true);
      setError(null);
      const res = await getBaselineDiff(baselineA.trim(), baselineB.trim());
      setDiff(res);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "获取基线差异对比失败，请检查基线是否存在";
      setError(msg);
      setDiff(null);
    } finally {
      setIsLoading(false);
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
        aria-labelledby="baseline-diff-title"
        tabIndex={-1}
        className="w-full max-w-2xl rounded-xl border border-hairline bg-surface-card p-6 shadow-xl space-y-5 animate-in fade-in-50 zoom-in-95 duration-150 max-h-[85vh] flex flex-col focus:outline-none"
      >
        <div className="flex items-center justify-between pb-3 border-b border-hairline shrink-0">
          <div className="flex items-center gap-2">
            <GitCompare className="w-5 h-5 text-primary" aria-hidden="true" />
            <h3 id="baseline-diff-title" className="font-serif font-semibold text-base text-ink">
              需求基线版本差异对比 (Baseline Diff)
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

        <form onSubmit={handleCompare} className="space-y-4 shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="baseline-a-input" className="text-xs font-medium text-ink block">
                基准基线 A (原始版本)
              </label>
              <input
                id="baseline-a-input"
                type="text"
                value={baselineA}
                onChange={(e) => setBaselineA(e.target.value)}
                placeholder="例如：TL-B1"
                className="w-full h-9 px-3 rounded-md border border-hairline bg-canvas text-xs font-mono text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="baseline-b-input" className="text-xs font-medium text-ink block">
                对比基线 B (目标版本)
              </label>
              <input
                id="baseline-b-input"
                type="text"
                value={baselineB}
                onChange={(e) => setBaselineB(e.target.value)}
                placeholder="例如：TL-B2"
                className="w-full h-9 px-3 rounded-md border border-hairline bg-canvas text-xs font-mono text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <p className="text-[11px] text-muted">
              依据 SPEC-001 §6 语义：实质内容变化（modified）与仅评审记录变化（review_changed）严格分离。
            </p>
            <button
              type="submit"
              disabled={isLoading}
              className="h-9 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-focus-ring flex items-center gap-1.5 disabled:opacity-50 shrink-0"
            >
              {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>比对基线差异</span>
            </button>
          </div>
        </form>

        {error && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 shrink-0">
            {error}
          </div>
        )}

        {/* 差异结果渲染区 */}
        <div className="overflow-y-auto pr-1 flex-1 space-y-4">
          {diff ? (
            <div className="space-y-4 text-xs">
              {/* 新增项 */}
              <div className="p-3 rounded-lg bg-surface border border-hairline space-y-2">
                <div className="flex items-center gap-1.5 font-medium text-ink">
                  <Plus className="w-4 h-4 text-sky-600" aria-hidden="true" />
                  <span>新增约束条目 (Added: {diff.added.length})</span>
                </div>
                {diff.added.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 font-mono">
                    {diff.added.map((id) => (
                      <span key={id} className="px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300">
                        +{id}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-muted italic">无新增条目</p>
                )}
              </div>

              {/* 删除项 */}
              <div className="p-3 rounded-lg bg-surface border border-hairline space-y-2">
                <div className="flex items-center gap-1.5 font-medium text-ink">
                  <Minus className="w-4 h-4 text-rose-600" aria-hidden="true" />
                  <span>删除约束条目 (Removed: {diff.removed.length})</span>
                </div>
                {diff.removed.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 font-mono">
                    {diff.removed.map((id) => (
                      <span key={id} className="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300">
                        -{id}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-muted italic">无删除条目</p>
                )}
              </div>

              {/* 实质内容修改项 */}
              <div className="p-3 rounded-lg bg-surface border border-hairline space-y-2">
                <div className="flex items-center gap-1.5 font-medium text-ink">
                  <Edit className="w-4 h-4 text-amber-600" aria-hidden="true" />
                  <span>实质规则变更 (Modified: {diff.modified.length}，触发 M3 用例重新推导)</span>
                </div>
                {diff.modified.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 font-mono">
                    {diff.modified.map((id) => (
                      <span key={id} className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 font-semibold">
                        ~{id}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-muted italic">无实质规则变更</p>
                )}
              </div>

              {/* 仅评审记录变化 */}
              <div className="p-3 rounded-lg bg-surface border border-hairline space-y-2">
                <div className="flex items-center gap-1.5 font-medium text-ink">
                  <MessageSquareQuote className="w-4 h-4 text-muted" aria-hidden="true" />
                  <span>仅评审记录更新 (Review Changed: {diff.review_changed.length}，不影响下游用例)</span>
                </div>
                {diff.review_changed.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 font-mono text-muted">
                    {diff.review_changed.map((id) => (
                      <span key={id} className="px-2 py-0.5 rounded bg-canvas border border-hairline">
                        {id}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-muted italic">无仅评审更新条目</p>
                )}
              </div>
            </div>
          ) : (
            <div className="py-8 text-center text-muted">
              <p>输入待比对的两个基线编号并点击「比对基线差异」</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
