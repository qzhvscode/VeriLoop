import React from "react";
import { type LucideIcon, Inbox } from "lucide-react";
import { cn } from "@/lib/utils";

export interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description: string;
  hint?: string;
  action?: React.ReactNode;
  className?: string;
}

/**
 * 通用空状态组件（对齐 web/DESIGN.md 第 7 节：线条图标、说明、引导操作，不放假数据）
 */
export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon = Inbox,
  title,
  description,
  hint,
  action,
  className,
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex flex-col items-center justify-center text-center p-8 sm:p-10 rounded-xl border border-dashed border-hairline bg-surface/40",
        className
      )}
    >
      <div className="w-11 h-11 rounded-lg bg-surface-card border border-hairline flex items-center justify-center text-muted mb-3.5 shadow-2xs">
        <Icon className="w-5 h-5 text-muted" strokeWidth={1.75} aria-hidden="true" />
      </div>
      <h3 className="font-serif font-semibold text-sm text-ink mb-1.5">{title}</h3>
      <p className="text-xs text-muted max-w-md leading-relaxed mb-3">
        {description}
      </p>
      {hint && (
        <p className="text-[11px] text-muted font-mono bg-surface-card px-2.5 py-1 rounded-sm border border-hairline mb-3.5">
          {hint}
        </p>
      )}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
};
