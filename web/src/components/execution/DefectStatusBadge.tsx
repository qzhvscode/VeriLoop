import React from "react";
import {
  FileClock,
  BookmarkCheck,
  RotateCcw,
  Archive,
} from "lucide-react";
import { type DefectStatus } from "@/api/runs";
import { cn } from "@/lib/utils";

export interface DefectStatusBadgeProps {
  status: DefectStatus;
  className?: string;
}

const DEFECT_STATUS_META: Record<
  DefectStatus,
  {
    code: string;
    icon: typeof FileClock;
    classes: string;
  }
> = {
  待确认: {
    code: "PENDING_CONFIRM",
    icon: FileClock,
    classes:
      "border-dashed border-ink/45 bg-surface text-ink dark:border-ink/40 dark:bg-surface dark:text-ink",
  },
  已确认: {
    code: "CONFIRMED",
    icon: BookmarkCheck,
    classes:
      "border-solid border-ink/60 bg-surface-strong text-ink font-semibold dark:border-ink/50 dark:bg-surface-strong dark:text-ink",
  },
  已撤销: {
    code: "WITHDRAWN",
    icon: RotateCcw,
    classes:
      "border-dotted border-hairline bg-canvas text-muted line-through dark:border-hairline dark:bg-canvas dark:text-muted",
  },
  已关闭: {
    code: "CLOSED",
    icon: Archive,
    classes:
      "border-solid border-hairline bg-surface-card text-body dark:border-hairline dark:bg-surface-card dark:text-body",
  },
};

/**
 * 缺陷生命周期状态徽章（待确认 / 已确认 / 已撤销 / 已关闭）
 * 严格遵循 T14.5 约束：缺陷状态独立标识，绝不复用六类判定结论（PASS/FAIL/ERROR/BLOCKED/INCONCLUSIVE/SKIPPED）的配色
 */
export const DefectStatusBadge: React.FC<DefectStatusBadgeProps> = ({
  status,
  className,
}) => {
  const meta = DEFECT_STATUS_META[status];
  const Icon = meta.icon;

  return (
    <span
      role="status"
      aria-label={`缺陷状态: ${status}`}
      data-defect-status={meta.code}
      className={cn(
        "inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-sans select-none leading-tight whitespace-nowrap",
        meta.classes,
        className
      )}
    >
      <Icon className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
};
