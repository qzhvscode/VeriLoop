// Derived from Anthropic Claude Thinking UI, motion-primitives TextShimmer (MIT),
// and Vercel AI Elements shimmer (Apache-2.0)
// Source: https://github.com/ibelick/motion-primitives / https://github.com/vercel/ai-elements

import React from "react";
import { useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export interface ThinkingTextProps {
  children?: React.ReactNode;
  variant?: "default" | "accent";
  className?: string;
  duration?: number;
  reducedMotion?: boolean;
  ariaLabel?: string;
}

export const ThinkingText: React.FC<ThinkingTextProps> = ({
  children = "正在从需求文本中抽取约束",
  variant = "default",
  className,
  duration = 2,
  reducedMotion: propReducedMotion,
  ariaLabel,
}) => {
  const systemReducedMotion = useReducedMotion();
  const isReduced = propReducedMotion ?? systemReducedMotion ?? false;

  const accessibleName =
    ariaLabel || (typeof children === "string" ? children : "正在思考中");

  if (isReduced) {
    return (
      <span
        role="status"
        aria-live="polite"
        aria-label={accessibleName}
        data-reduced-motion="true"
        className={cn(
          "inline-block font-sans text-sm text-muted font-normal select-none",
          className
        )}
      >
        {children}
      </span>
    );
  }

  const shimmerClass =
    variant === "accent"
      ? "claude-shimmer-accent"
      : "claude-shimmer-neutral";

  return (
    <span
      role="status"
      aria-live="polite"
      aria-label={accessibleName}
      data-reduced-motion="false"
      className={cn("inline-block select-none", className)}
    >
      <span
        className={cn(
          "font-sans text-sm font-medium tracking-normal select-none",
          shimmerClass
        )}
        style={{
          animationDuration: `${duration}s`,
        }}
      >
        {children}
      </span>
    </span>
  );
};
