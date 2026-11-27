import React from "react";
import { Clock } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PendingVerdictBadgeProps {
  size?: "sm" | "md";
  className?: string;
}

/**
 * 待判定状态徽章
 * 当后端 Execution.verdict 为 null（例如判定函数未实现或尚未产出结论）时渲染，绝不在前端推算结论
 */
export const PendingVerdictBadge: React.FC<PendingVerdictBadgeProps> = ({
  size = "md",
  className,
}) => {
  return (
    <span
      role="status"
      aria-label="判定结论: 待判定（等待判定函数产出结论）"
      className={cn(
        "inline-flex items-center rounded-md border border-dashed border-hairline bg-surface text-muted font-medium select-none tabular-nums",
        size === "sm" ? "px-2 py-0.5 text-xs gap-1.5" : "px-2.5 py-1 text-xs gap-2",
        className
      )}
    >
      <Clock
        className={cn(size === "sm" ? "w-3.5 h-3.5" : "w-4 h-4", "shrink-0")}
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span className="font-sans font-medium">待判定</span>
      <span className="font-mono text-[11px] tracking-wider opacity-75">
        PENDING
      </span>
    </span>
  );
};
