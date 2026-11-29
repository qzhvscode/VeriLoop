import React from "react";
import { HelpCircle, CheckCircle, CircleDashed } from "lucide-react";
import { type RequirementStatus } from "@/api/models";
import { cn } from "@/lib/utils";

export interface RequirementStatusBadgeProps {
  status: RequirementStatus;
  className?: string;
}

const REQ_STATUS_META: Record<
  RequirementStatus,
  {
    code: string;
    icon: typeof HelpCircle;
    classes: string;
  }
> = {
  未精化: {
    code: "UNREFINED",
    icon: CircleDashed,
    classes:
      "border-dotted border-hairline bg-canvas text-muted dark:border-hairline dark:bg-canvas dark:text-muted",
  },
  已精化: {
    code: "REFINED",
    icon: CheckCircle,
    classes:
      "border-solid border-hairline bg-surface text-ink dark:border-hairline dark:bg-surface dark:text-ink",
  },
  需澄清: {
    code: "NEEDS_CLARIFICATION",
    icon: HelpCircle,
    classes:
      "border-dashed border-accent bg-surface-strong text-ink font-semibold dark:border-accent dark:bg-surface-strong dark:text-ink",
  },
};

/**
 * 需求条目工作状态徽章（未精化 / 已精化 / 需澄清）
 * 严格遵循设计规范：独立中性样式，不复用六类判定结论的配色
 */
export const RequirementStatusBadge: React.FC<RequirementStatusBadgeProps> = ({
  status,
  className,
}) => {
  const meta = REQ_STATUS_META[status];
  const Icon = meta.icon;

  return (
    <span
      role="status"
      aria-label={`需求状态: ${status}`}
      data-req-status={meta.code}
      className={cn(
        "inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-sans select-none leading-tight whitespace-nowrap",
        meta.classes,
        className
      )}
    >
      <Icon className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
};
