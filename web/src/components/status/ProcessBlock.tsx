// Derived from Vercel AI Elements 'tool' component (Apache-2.0)
// Source: https://github.com/vercel/ai-elements

import React, { useState, useId } from "react";
import { Terminal, ChevronDown, type LucideIcon } from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { StatusBadge, type StatusType } from "./StatusBadge";
import { cn } from "@/lib/utils";

export interface ProcessBlockProps {
  title: string;
  icon?: LucideIcon;
  status: StatusType;
  statusLabel?: string;
  defaultExpanded?: boolean;
  children?: React.ReactNode;
  className?: string;
  ariaLabel?: string;
}

export const ProcessBlock: React.FC<ProcessBlockProps> = ({
  title,
  icon: Icon = Terminal,
  status,
  statusLabel,
  defaultExpanded = false,
  children,
  className,
  ariaLabel,
}) => {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const contentId = useId();
  const prefersReduced = useReducedMotion();

  const toggleExpanded = () => {
    setIsExpanded((prev) => !prev);
  };

  const buttonAriaLabel =
    ariaLabel || (isExpanded ? `折叠过程详情: ${title}` : `展开过程详情: ${title}`);

  return (
    <div
      className={cn(
        "rounded-lg border border-hairline bg-surface/50 dark:bg-surface-card/60 overflow-hidden transition-colors",
        className
      )}
    >
      <button
        type="button"
        onClick={toggleExpanded}
        aria-expanded={isExpanded}
        aria-controls={contentId}
        aria-label={buttonAriaLabel}
        className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-surface-strong/40 dark:hover:bg-surface-strong/20 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Icon
            className="w-4 h-4 text-muted shrink-0"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span className="font-sans font-medium text-xs sm:text-sm text-ink truncate">
            {title}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <StatusBadge status={status} label={statusLabel} size="sm" />
          <ChevronDown
            className={cn(
              "w-4 h-4 text-muted transition-transform",
              isExpanded && "rotate-180"
            )}
            style={{
              transitionDuration: prefersReduced ? "0ms" : "200ms",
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
            aria-label={`${title} 执行证据与详细过程`}
            initial={
              prefersReduced
                ? { opacity: 1, height: "auto" }
                : { opacity: 0, height: 0 }
            }
            animate={{ opacity: 1, height: "auto" }}
            exit={
              prefersReduced
                ? { opacity: 0, height: 0 }
                : { opacity: 0, height: 0 }
            }
            transition={{
              duration: prefersReduced ? 0 : 0.2,
              ease: [0.2, 0, 0, 1],
            }}
            className="overflow-hidden border-t border-hairline"
          >
            <div className="p-3.5 bg-canvas dark:bg-[#151413] font-mono text-xs text-body leading-relaxed">
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
