import React, { useState, useEffect, useMemo } from "react";
import {
  BaselineResponse,
  BaselineSummary,
  ChangeRequest,
  createBaseline,
} from "@/api/models";
import { useDialogAccessibility } from "@/hooks/useDialogAccessibility";
import { X, ShieldCheck, AlertCircle, Loader2, GitPullRequest } from "lucide-react";

interface CreateBaselineDialogProps {
  isOpen: boolean;
  onClose: () => void;
  modelId: string;
  isEligible: boolean;
  ineligibilityReason?: string;
  baselines?: BaselineSummary[];
  changeRequests?: ChangeRequest[];
  changeRequestsError?: string | null;
  onOpenCreateChangeRequest?: () => void;
  onSuccess: (baseline: BaselineResponse) => void;
}

const BASELINE_ID_REGEX = /^[A-Za-z][A-Za-z0-9_-]*-B[1-9][0-9]*$/;

function suggestNextBaselineId(baselines: BaselineSummary[]): string {
  if (baselines.length === 0) return "TL-B1";
  const latest = baselines[baselines.length - 1];
  if (!latest) return "TL-B1";
  const match = latest.id.match(/^(.+-B)([1-9][0-9]*)$/);
  if (match && match[1] && match[2]) {
    return `${match[1]}${Number(match[2]) + 1}`;
  }
  return `${latest.id}-B2`;
}

/**
 * 建立受控需求基线对话框（支持首个基线与非首个基线关联变更请求）
 * - 首个基线（baselines.length === 0）：无需父基线与变更请求
 * - 非首个基线（baselines.length > 0）：必须选择同模型父基线及尚未绑定目标基线的非历史变更请求
 */
export const CreateBaselineDialog: React.FC<CreateBaselineDialogProps> = ({
  isOpen,
  onClose,
  modelId,
  isEligible,
  ineligibilityReason,
  baselines = [],
  changeRequests = [],
  changeRequestsError = null,
  onOpenCreateChangeRequest,
  onSuccess,
}) => {
  const isSubsequentBaseline = baselines.length > 0;

  const [baselineId, setBaselineId] = useState<string>("TL-B1");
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

  // 过滤可用于新建非首个基线的变更请求：非历史占位、尚未绑定目标基线、源基线与父基线一致
  const availableChangeRequests = useMemo(() => {
    if (!isSubsequentBaseline) return [];
    return changeRequests.filter(
      (cr) =>
        !cr.legacy &&
        cr.to_baseline === null &&
        (!parent || cr.from_baseline === parent)
    );
  }, [isSubsequentBaseline, changeRequests, parent]);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      setBaselineId(suggestNextBaselineId(baselines));
      if (baselines.length > 0) {
        const latestParent = baselines[baselines.length - 1]?.id || "";
        setParent(latestParent);
        const matchedCr = changeRequests.find(
          (cr) =>
            !cr.legacy &&
            cr.to_baseline === null &&
            cr.from_baseline === latestParent
        );
        setChangeRequest(matchedCr?.id || "");
      } else {
        setParent("");
        setChangeRequest("");
      }
    }
  }, [isOpen, baselines, changeRequests]);

  // 切换父基线时自动重新匹配第一个开放的变更请求
  const handleParentChange = (nextParent: string) => {
    setParent(nextParent);
    const matched = changeRequests.find(
      (cr) =>
        !cr.legacy &&
        cr.to_baseline === null &&
        cr.from_baseline === nextParent
    );
    setChangeRequest(matched?.id || "");
  };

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

    if (isSubsequentBaseline) {
      if (!parent.trim()) {
        setError("非首个基线必须指定父基线");
        return;
      }
      if (!changeRequest.trim()) {
        setError("非首个基线必须选择一个源基线一致且尚未绑定目标基线的变更请求");
        return;
      }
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
              {isSubsequentBaseline ? "建立迭代需求基线 (Baseline)" : "建立首个受控需求基线 (Baseline)"}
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
          <div
            role="alert"
            className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300"
          >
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
              placeholder="填写基线批准人姓名"
              className="w-full h-9 px-3 rounded-md border border-hairline bg-canvas text-xs text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring"
            />
          </div>

          {isSubsequentBaseline ? (
            <div className="space-y-3 pt-2 border-t border-hairline">
              <div className="space-y-1.5">
                <label htmlFor="parent-baseline-select" className="text-xs font-medium text-ink block">
                  父基线 (Parent Baseline) <span className="text-primary">*</span>
                </label>
                <select
                  id="parent-baseline-select"
                  value={parent}
                  onChange={(e) => handleParentChange(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-md border border-hairline bg-canvas text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring"
                >
                  {baselines.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.id} (批准人: {b.approved_by})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="change-request-select" className="text-xs font-medium text-ink block">
                    关联变更请求 (Change Request) <span className="text-primary">*</span>
                  </label>
                  {onOpenCreateChangeRequest && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenCreateChangeRequest();
                      }}
                      className="text-[11px] font-medium text-primary hover:underline inline-flex items-center gap-1"
                    >
                      <GitPullRequest className="w-3 h-3" aria-hidden="true" />
                      <span>提交新变更请求</span>
                    </button>
                  )}
                </div>

                {changeRequestsError ? (
                  <div
                    role="alert"
                    className="p-2.5 rounded-md border border-[#a1202d]/40 bg-[#f7dcdc]/50 text-[11px] text-[#a1202d] dark:text-[#ff9b9b]"
                  >
                    变更请求列表加载失败（{changeRequestsError}），暂无法选择变更请求。
                  </div>
                ) : availableChangeRequests.length > 0 ? (
                  <select
                    id="change-request-select"
                    value={changeRequest}
                    onChange={(e) => setChangeRequest(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-md border border-hairline bg-canvas text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring"
                  >
                    <option value="">请选择一个变更请求...</option>
                    {availableChangeRequests.map((cr) => (
                      <option key={cr.id} value={cr.id}>
                        {cr.id} · {(cr.problem || "").slice(0, 32)} (涉及 {cr.affected.length} 条需求)
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="p-3 rounded-lg border border-dashed border-hairline bg-surface text-xs text-muted space-y-2">
                    <p>
                      当前没有基于父基线 <code className="font-mono text-ink">{parent}</code> 且未绑定目标基线的可用变更请求。非首个基线必须关联有效变更请求。
                    </p>
                    {onOpenCreateChangeRequest && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenCreateChangeRequest();
                        }}
                        className="h-7 px-3 rounded border border-hairline bg-canvas text-[11px] font-medium text-ink hover:bg-surface-strong inline-flex items-center gap-1"
                      >
                        <GitPullRequest className="w-3 h-3" aria-hidden="true" />
                        <span>立即登记变更请求</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="pt-2 border-t border-hairline text-[11px] text-muted">
              当前模型尚无历史基线，本次将创建首个基线（无需指定父基线与变更请求）。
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
