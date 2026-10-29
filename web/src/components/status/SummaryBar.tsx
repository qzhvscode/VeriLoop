// Derived from Vercel AI Elements 'test-results' component (Apache-2.0)
// Source: https://github.com/vercel/ai-elements

import React from "react";
import { motion, useReducedMotion } from "motion/react";
import { useTheme } from "@/design-tokens/theme-context";
import {
  VERDICT_LIST,
  type VerdictCode,
} from "@/design-tokens/tokens";
import { cn } from "@/lib/utils";

export interface SummaryBarProps {
  results: Partial<Record<VerdictCode, number>>;
  total?: number;
  showLabels?: boolean;
  showTotal?: boolean;
  className?: string;
  ariaLabel?: string;
}

export const SummaryBar: React.FC<SummaryBarProps> = ({
  results,
  total: propTotal,
  showLabels = true,
  showTotal = true,
  className,
  ariaLabel = "测试执行判定汇总条",
}) => {
  const { resolvedTheme } = useTheme();
  const prefersReduced = useReducedMotion();
  const isDark = resolvedTheme === "dark";

  const counts: Record<VerdictCode, number> = {
    PASS: results.PASS ?? 0,
    FAIL: results.FAIL ?? 0,
    ERROR: results.ERROR ?? 0,
    BLOCKED: results.BLOCKED ?? 0,
    INCONCLUSIVE: results.INCONCLUSIVE ?? 0,
    SKIPPED: results.SKIPPED ?? 0,
  };

  const calculatedTotal =
    propTotal ?? Object.values(counts).reduce((acc, c) => acc + c, 0);
  const total = Math.max(calculatedTotal, 0);
  const passCount = counts.PASS;

  return (
    <div className={cn("w-full flex flex-col gap-2.5", className)}>
      {/* 顶部统计文案 */}
      {(showTotal || showLabels) && (
        <div className="flex flex-wrap items-center justify-between text-xs text-muted gap-2">
          {showTotal && (
            <span className="font-sans font-medium text-ink">
              共执行{" "}
              <span className="font-mono font-semibold text-ink tabular-nums">
                {total}
              </span>{" "}
              条用例
              {total > 0 && (
                <span className="text-muted ml-1.5">
                  (通过率{" "}
                  <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                    {`${Math.round((passCount / total) * 100)}%`}
                  </span>
                  )
                </span>
              )}
            </span>
          )}

          {showLabels && (
            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              {VERDICT_LIST.map((meta) => {
                const count = counts[meta.code];
                if (count === 0 && total > 0) return null;
                const Icon = meta.icon;
                const color = isDark
                  ? meta.badgeStyle.dark.color
                  : meta.badgeStyle.light.color;

                return (
                  <span
                    key={meta.code}
                    className="inline-flex items-center gap-1"
                  >
                    <Icon
                      className="w-3 h-3"
                      style={{ color }}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <span className="text-muted">{meta.label}:</span>
                    <span
                      className="font-mono font-semibold tabular-nums"
                      style={{ color }}
                    >
                      {count}
                    </span>
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 分段进度条 */}
      <div
        role="progressbar"
        aria-label={ariaLabel}
        aria-valuenow={passCount}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuetext={`共 ${total} 条：通过 ${counts.PASS}，失败 ${counts.FAIL}，环境错误 ${counts.ERROR}，前置未满足 ${counts.BLOCKED}，需求不明确 ${counts.INCONCLUSIVE}，未执行 ${counts.SKIPPED}`}
        className="w-full h-2.5 rounded-full bg-surface-card dark:bg-[#252320] border border-hairline overflow-hidden flex"
      >
        {total === 0 ? (
          <div className="w-full h-full bg-surface-strong/50" />
        ) : (
          VERDICT_LIST.map((meta) => {
            const count = counts[meta.code];
            if (count === 0) return null;
            const pct = (count / total) * 100;
            const bg = isDark
              ? meta.colors.dark.fg
              : meta.colors.light.fg;

            return (
              <motion.div
                key={meta.code}
                style={{ backgroundColor: bg }}
                className="h-full relative first:rounded-l-full last:rounded-r-full"
                initial={prefersReduced ? { width: `${pct}%` } : { width: 0 }}
                animate={{ width: `${pct}%` }}
                transition={{
                  duration: prefersReduced ? 0 : 0.32,
                  ease: [0.2, 0, 0, 1],
                }}
                title={`${meta.label} (${meta.name}): ${count} (${pct.toFixed(1)}%)`}
              />
            );
          })
        )}
      </div>
    </div>
  );
};
