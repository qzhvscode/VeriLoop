// Derived from Anthropic Claude Thinking Block UI & Vercel AI Elements (Apache-2.0)
// Source: https://github.com/vercel/ai-elements

import React, { useState, useId } from "react";
import { ChevronDown, Brain, CheckCircle2 } from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { ThinkingText } from "./ThinkingText";
import { cn } from "@/lib/utils";

export interface ThinkingBlockProps {
  status?: "thinking" | "completed";
  durationSeconds?: number;
  title?: string;
  summary?: string;
  defaultExpanded?: boolean;
  children?: React.ReactNode;
  reducedMotion?: boolean;
  className?: string;
  ariaLabel?: string;
  variant?: "default" | "accent";
  showShimmer?: boolean;
}

export const ThinkingBlock: React.FC<ThinkingBlockProps> = ({
  status = "thinking",
  durationSeconds = 3,
  title = "深度思考中",
  summary,
  defaultExpanded = true,
  children,
  reducedMotion: propReducedMotion,
  className,
  ariaLabel,
  variant = "accent",
  showShimmer,
}) => {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const contentId = useId();
  const systemReducedMotion = useReducedMotion();
  const isReduced = propReducedMotion ?? systemReducedMotion ?? false;

  const isThinking = status === "thinking";
  const defaultSummary = isThinking
    ? `正在深度思考 (${durationSeconds}s)...`
    : `已深度思考 ${durationSeconds} 秒`;

  const shouldShimmer = isThinking || Boolean(showShimmer);

  const buttonAriaLabel =
    ariaLabel ||
    (isExpanded ? `收起${title}过程详情` : `展开${title}过程详情`);

  return (
    <div
      className={cn(
        "rounded-lg border border-hairline bg-surface/40 dark:bg-surface-card/40 overflow-hidden transition-colors",
        className
      )}
    >
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        aria-expanded={isExpanded}
        aria-controls={contentId}
        aria-label={buttonAriaLabel}
        className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-surface-strong/30 dark:hover:bg-surface-strong/20 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {/* Claude 思考呼吸状态指示灯 */}
          {isThinking ? (
            <span
              className={cn(
                "w-2 h-2 rounded-full bg-amber-600 dark:bg-amber-400 shrink-0",
                !isReduced && "claude-thinking-dot"
              )}
              aria-hidden="true"
            />
          ) : (
            <CheckCircle2
              className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
              strokeWidth={2}
              aria-hidden="true"
            />
          )}

          <div className="flex items-center gap-2 min-w-0">
            {shouldShimmer ? (
              <ThinkingText
                variant={variant}
                reducedMotion={isReduced}
                className="truncate font-medium text-xs sm:text-sm"
              >
                {summary || defaultSummary}
              </ThinkingText>
            ) : (
              <span className="font-sans text-xs sm:text-sm font-medium text-ink truncate">
                {summary || defaultSummary}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-muted shrink-0">
          <span className="hidden sm:inline-block font-sans text-[11px]">
            {isExpanded ? "收起思考链" : "展开思考链"}
          </span>
          <ChevronDown
            className={cn(
              "w-4 h-4 text-muted transition-transform",
              isExpanded && "rotate-180"
            )}
            style={{
              transitionDuration: isReduced ? "0ms" : "200ms",
              transitionTimingFunction: "cubic-bezier(0.2, 0, 0, 1)",
            }}
            aria-hidden="true"
          />
        </div>
      </button>

      <AnimatePresence initial={false}>
        {isExpanded && (
          <motion.div
            id={contentId}
            role="region"
            aria-label={`${title}过程详细记录`}
            initial={
              isReduced
                ? { opacity: 1, height: "auto" }
                : { opacity: 0, height: 0 }
            }
            animate={{ opacity: 1, height: "auto" }}
            exit={
              isReduced
                ? { opacity: 0, height: 0 }
                : { opacity: 0, height: 0 }
            }
            transition={{
              duration: isReduced ? 0 : 0.2,
              ease: [0.2, 0, 0, 1],
            }}
            className="overflow-hidden border-t border-hairline"
          >
            <div className="p-4 bg-canvas/70 dark:bg-[#151413]/70 font-mono text-xs text-body leading-relaxed space-y-2">
              <div className="border-l-2 border-hairline/90 pl-3 space-y-1.5 text-muted">
                {children}
              </div>

              {isThinking && !isReduced && (
                <div className="flex items-center gap-1.5 text-primary text-[11px] pt-1">
                  <Brain className="w-3 h-3 animate-pulse" aria-hidden="true" />
                  <span className="font-sans">大模型正在实时流式生成推理链...</span>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
