// Derived from Vercel AI Elements badge and task patterns (Apache-2.0)
// Source: https://github.com/vercel/ai-elements

import React from "react";
import {
  Clock,
  CircleDot,
  CircleCheck,
  type LucideIcon,
} from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useTheme } from "@/design-tokens/theme-context";
import {
  VERDICT_CONFIG,
  type VerdictCode,
} from "@/design-tokens/tokens";
import { cn } from "@/lib/utils";

export type LifecycleStatus = "pending" | "running" | "completed";
export type StatusType = LifecycleStatus | VerdictCode;

export interface StatusBadgeProps {
  status: StatusType;
  label?: string;
  size?: "sm" | "md";
  pulse?: boolean;
  className?: string;
  ariaLabel?: string;
}

interface LifecycleMeta {
  label: string;
  icon: LucideIcon;
  colors: {
    light: { fg: string; bg: string; border: string };
    dark: { fg: string; bg: string; border: string };
  };
}

const LIFECYCLE_CONFIG: Record<LifecycleStatus, LifecycleMeta> = {
  pending: {
    label: "待执行",
    icon: Clock,
    colors: {
      light: { fg: "#6c6a64", bg: "#efe9de", border: "#e0d8cc" },
      dark: { fg: "#a09d96", bg: "#252320", border: "#3a3733" },
    },
  },
  running: {
    label: "执行中",
    icon: CircleDot,
    colors: {
      light: { fg: "#ad5a3c", bg: "#fdf1ec", border: "#f3dcd3" },
      dark: { fg: "#e08a6c", bg: "#2a221e", border: "#46342c" },
    },
  },
  completed: {
    label: "已完成",
    icon: CircleCheck,
    colors: {
      light: { fg: "#2e7346", bg: "#e1eee3", border: "#b8d9be" },
      dark: { fg: "#86d19f", bg: "#1f3326", border: "#2f523c" },
    },
  },
};

const isLifecycleStatus = (status: StatusType): status is LifecycleStatus => {
  return status === "pending" || status === "running" || status === "completed";
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  label,
  size = "md",
  pulse = true,
  className,
  ariaLabel,
}) => {
  const { resolvedTheme } = useTheme();
  const prefersReduced = useReducedMotion();
  const isDark = resolvedTheme === "dark";

  let Icon: LucideIcon;
  let defaultLabel: string;
  let fgColor: string;
  let bgColor: string;
  let borderColor: string;
  let isRunning = false;

  if (isLifecycleStatus(status)) {
    const meta = LIFECYCLE_CONFIG[status];
    Icon = meta.icon;
    defaultLabel = meta.label;
    const style = isDark ? meta.colors.dark : meta.colors.light;
    fgColor = style.fg;
    bgColor = style.bg;
    borderColor = style.border;
    isRunning = status === "running";
  } else {
    const meta = VERDICT_CONFIG[status];
    Icon = meta.icon;
    defaultLabel = `${meta.label} ${meta.name}`;
    const style = isDark ? meta.badgeStyle.dark : meta.badgeStyle.light;
    fgColor = style.color;
    bgColor = style.backgroundColor;
    borderColor = style.borderColor;
  }

  const displayText = label || defaultLabel;
  const accessibleName = ariaLabel || displayText;
  const shouldPulse = isRunning && pulse && !prefersReduced;

  return (
    <span
      role="status"
      aria-label={accessibleName}
      {...(isRunning ? { "aria-live": "polite" } : {})}
      style={{
        color: fgColor,
        backgroundColor: bgColor,
        borderColor: borderColor,
      }}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-medium select-none tracking-normal transition-colors duration-fast",
        size === "sm" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs",
        className
      )}
    >
      <Icon
        className={cn(
          size === "sm" ? "w-3 h-3" : "w-3.5 h-3.5",
          "shrink-0",
          shouldPulse && "animate-pulse"
        )}
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span className="font-sans leading-none">{displayText}</span>
    </span>
  );
};
