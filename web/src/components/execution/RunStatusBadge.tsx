import React from "react";
import { Loader2, Flag, OctagonAlert } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { type RunStatus } from "@/api/runs";
import { cn } from "@/lib/utils";

export interface RunStatusBadgeProps {
  status: RunStatus;
  className?: string;
}

const RUN_STATUS_META: Record<
  RunStatus,
  {
    label: string;
    code: string;
    icon: typeof Loader2;
    classes: string;
  }
> = {
  running: {
    label: "运行中",
    code: "RUNNING",
    icon: Loader2,
    classes:
      "bg-surface-strong text-ink border-hairline dark:bg-surface-strong dark:text-ink dark:border-hairline",
  },
  finished: {
    label: "已完成",
    code: "FINISHED",
    icon: Flag,
    classes:
      "bg-ink text-canvas border-ink dark:bg-surface-card dark:text-ink dark:border-hairline",
  },
  aborted: {
    label: "已中止",
    code: "ABORTED",
    icon: OctagonAlert,
    classes:
      "bg-canvas text-body border-body/40 dark:bg-canvas dark:text-body dark:border-body/40",
  },
};

/**
 * 测试运行进度状态徽章（running / finished / aborted）
 * 严格遵循 W13 任务卡约束：运行进度状态与六类判定结论分开显示，绝不复用任何判定结论色
 */
export const RunStatusBadge: React.FC<RunStatusBadgeProps> = ({
  status,
  className,
}) => {
  const prefersReduced = useReducedMotion();
  const meta = RUN_STATUS_META[status];
  const Icon = meta.icon;
  const shouldSpin = status === "running" && !prefersReduced;

  return (
    <span
      role="status"
      aria-label={`运行进度: ${meta.label} (${meta.code})`}
      className={cn(
        "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-mono font-medium select-none leading-tight tracking-tight",
        meta.classes,
        className
      )}
    >
      <Icon
        className={cn("w-3 h-3 shrink-0", shouldSpin && "animate-spin")}
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span className="font-sans">{meta.label}</span>
    </span>
  );
};
