import React from "react";
import { VERDICT_CONFIG, type VerdictCode } from "@/design-tokens/tokens";
import { cn } from "@/lib/utils";

export interface VerdictBadgeProps {
  code: VerdictCode;
  showIcon?: boolean;
  showCode?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}

/**
 * 判定结论通用徽章（ADR-005）
 * 包含固定图标、固定配色与语义化可访问性标签。
 */
export const VerdictBadge: React.FC<VerdictBadgeProps> = ({
  code,
  showIcon = true,
  showCode = true,
  size = "md",
  className,
}) => {
  const meta = VERDICT_CONFIG[code];
  const Icon = meta.icon;

  const sizeClasses = {
    sm: "px-1.5 py-0.5 text-xs gap-1",
    md: "px-2.5 py-1 text-xs gap-1.5",
    lg: "px-3 py-1.5 text-sm gap-2",
  }[size];

  const iconSizes = {
    sm: "w-3 h-3",
    md: "w-3.5 h-3.5",
    lg: "w-4 h-4",
  }[size];

  return (
    <span
      role="status"
      aria-label={`判定结论: ${meta.name}（${meta.label}）- ${meta.meaning}${
        meta.isDefect ? "，计为业务缺陷" : ""
      }`}
      className={cn(
        "inline-flex items-center rounded-md border font-medium transition-colors select-none font-sans",
        meta.badgeClasses,
        sizeClasses,
        className
      )}
    >
      {showIcon && (
        <Icon
          className={cn(iconSizes, "shrink-0")}
          aria-hidden="true"
        />
      )}
      {showCode && <span className="font-mono font-semibold tracking-wide">{meta.name}</span>}
      <span className="opacity-90">({meta.label})</span>
      {meta.isDefect && (
        <span
          className="ml-0.5 px-1 py-0.2 rounded text-[10px] bg-red-600 text-white font-bold leading-none uppercase tracking-wider"
          title="根据 ADR-005，FAIL 是唯一计为缺陷的判定结论"
        >
          缺陷
        </span>
      )}
    </span>
  );
};
