import React from "react";
import { Clock, CheckCircle2, XCircle, AlertCircle } from "lucide-react";
import { ReviewStatus } from "@/api/models";

interface ReviewStatusBadgeProps {
  status: ReviewStatus | string;
  reviewer?: string | null;
  className?: string;
  showReviewer?: boolean;
}

/**
 * 需求模型约束条目的评审状态徽章
 * 严格红线（ADR-005 / web/DESIGN.md §10）：
 * 评审状态语义（草稿/通过/驳回/需修改）严禁复用六类测试判定结论的颜色（PASS/FAIL/INCONCLUSIVE等）！
 */
export const ReviewStatusBadge: React.FC<ReviewStatusBadgeProps> = ({
  status,
  reviewer,
  className = "",
  showReviewer = false,
}) => {
  switch (status) {
    case "approved":
      return (
        <span
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800 ${className}`}
          title={reviewer ? `已通过 · 评审人: ${reviewer}` : "评审已通过"}
        >
          <CheckCircle2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          <span>已通过</span>
          {showReviewer && reviewer && (
            <span className="text-[11px] opacity-75 font-mono">({reviewer})</span>
          )}
        </span>
      );

    case "needs_change":
      return (
        <span
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800 ${className}`}
          title={reviewer ? `需修改 · 评审人: ${reviewer}` : "需修改"}
        >
          <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <span>需修改</span>
          {showReviewer && reviewer && (
            <span className="text-[11px] opacity-75 font-mono">({reviewer})</span>
          )}
        </span>
      );

    case "rejected":
      return (
        <span
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border bg-zinc-100 text-zinc-700 border-zinc-300 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700 ${className}`}
          title={reviewer ? `已驳回 · 评审人: ${reviewer}` : "已驳回"}
        >
          <XCircle className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
          <span>已驳回</span>
          {showReviewer && reviewer && (
            <span className="text-[11px] opacity-75 font-mono">({reviewer})</span>
          )}
        </span>
      );

    case "draft":
    default:
      return (
        <span
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border bg-surface text-muted border-hairline ${className}`}
          title="草稿（待人工评审确认）"
        >
          <Clock className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
          <span>草稿</span>
        </span>
      );
  }
};
