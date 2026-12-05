import React, { useEffect, useRef } from "react";
import { Play } from "lucide-react";

/**
 * 发起运行前的确认框：运行会真实访问靶场并写入运行记录，不能撤销，
 * 因此先列出基线、用例数和执行方式，用户确认后才发 POST。
 */
export interface RunConfirmDialogProps {
  baselineId: string;
  /** null 表示不限范围（基线全部用例） */
  caseCount: number | null;
  totalCases: number;
  executor: "adapter" | "script";
  onConfirm: () => void;
  onCancel: () => void;
}

export const RunConfirmDialog: React.FC<RunConfirmDialogProps> = ({
  baselineId,
  caseCount,
  totalCases,
  executor,
  onConfirm,
  onCancel,
}) => {
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;

  useEffect(() => {
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancelRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const scope =
    caseCount === null
      ? totalCases > 0
        ? `全部 ${totalCases} 条用例`
        : "基线全部用例"
      : `已选 ${caseCount} / ${totalCases} 条用例`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="run-confirm-title"
        className="w-full max-w-md rounded-xl border border-hairline bg-surface-card p-6 shadow-xl space-y-4"
      >
        <h2 id="run-confirm-title" className="font-serif font-semibold text-sm text-ink">
          确认发起测试运行
        </h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-xs">
          <dt className="text-muted">基线</dt>
          <dd className="font-mono text-ink">{baselineId}</dd>
          <dt className="text-muted">执行范围</dt>
          <dd className="text-ink">{scope}</dd>
          <dt className="text-muted">执行方式</dt>
          <dd className="text-ink">
            {executor === "script" ? "已批准脚本（无已批准脚本的用例记为 SKIPPED）" : "手写适配层"}
          </dd>
        </dl>
        <p className="text-[11px] text-muted">
          运行会依次访问 TrainLab 靶场并保存证据，完成前页面保持等待；运行记录保存后不能删除。
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-9 px-4 rounded-md border border-hairline bg-canvas text-ink text-xs font-medium hover:bg-surface-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            取消
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            className="h-9 px-4 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold inline-flex items-center gap-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            确认发起
          </button>
        </div>
      </div>
    </div>
  );
};
