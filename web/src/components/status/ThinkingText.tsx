// Derived from motion-primitives TextShimmer (MIT) and Vercel AI Elements shimmer (Apache-2.0)
// Source: https://github.com/ibelick/motion-primitives / https://github.com/vercel/ai-elements

import React from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export interface ThinkingTextProps {
  children?: React.ReactNode;
  className?: string;
  duration?: number;
  reducedMotion?: boolean;
  ariaLabel?: string;
}

export const ThinkingText: React.FC<ThinkingTextProps> = ({
  children = "正在从需求文本中抽取约束",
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

  return (
    <span
      role="status"
      aria-live="polite"
      aria-label={accessibleName}
      data-reduced-motion="false"
      className={cn("inline-block select-none", className)}
    >
      <motion.span
        className={cn(
          "inline-block bg-[length:250%_100%] bg-clip-text text-transparent font-sans text-sm font-normal",
          "bg-gradient-to-r from-muted via-ink to-muted dark:from-muted dark:via-ink dark:to-muted"
        )}
        initial={{ backgroundPosition: "100% 0" }}
        animate={{ backgroundPosition: "-100% 0" }}
        transition={{
          repeat: Infinity,
          duration,
          ease: "linear",
        }}
      >
        {children}
      </motion.span>
    </span>
  );
};
