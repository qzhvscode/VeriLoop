// Derived from Vercel AI Elements 'test-results' component (Apache-2.0)
// Enhanced to Claude / Anthropic High-Density Interactive Multi-Segment Rail
// Source: https://github.com/vercel/ai-elements

import React, { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { useTheme } from "@/design-tokens/theme-context";
import {
  VERDICT_LIST,
  type VerdictCode,
} from "@/design-tokens/tokens";
import { NumberTicker } from "./NumberTicker";
import { cn } from "@/lib/utils";

export interface SummaryBarProps {
  results: Partial<Record<VerdictCode, number>>;
  total?: number;
  showLabels?: boolean;
  showTotal?: boolean;
  className?: string;
  ariaLabel?: string;
  onSelectVerdict?: (verdict: VerdictCode | null) => void;
}

export const SummaryBar: React.FC<SummaryBarProps> = ({
  results,
  total: propTotal,
  showLabels = true,
  showTotal = true,
  className,
  ariaLabel = "测试执行判定汇总条",
  onSelectVerdict,
}) => {
  const { resolvedTheme } = useTheme();
  const prefersReduced = useReducedMotion();
  const isDark = resolvedTheme === "dark";
  const [hoveredVerdict, setHoveredVerdict] = useState<VerdictCode | null>(null);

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
  const passRate = total > 0 ? Math.round((passCount / total) * 100) : 0;

  const handleVerdictHover = (code: VerdictCode | null) => {
    setHoveredVerdict(code);
    if (onSelectVerdict) onSelectVerdict(code);
  };

  return (
    <div className={cn("w-full flex flex-col gap-3", className)}>
      {/* 顶部结构化数据面板（告别单调文本并排，采用主次分明的胶囊集群） */}
      {(showTotal || showLabels) && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          {showTotal && (
            <div className="flex items-center gap-2.5 shrink-0 whitespace-nowrap">
              <div className="flex items-baseline gap-1 font-serif whitespace-nowrap">
                <span className="text-xs text-muted">共执行</span>
                <span className="font-mono text-sm font-bold text-ink tabular-nums">
                  <NumberTicker value={total} />
                </span>
                <span className="text-xs text-muted">条用例</span>
              </div>

              {total > 0 && (
                <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-xs font-mono shrink-0 whitespace-nowrap">
                  <span className="text-[11px] font-sans text-muted">通过率</span>
                  <span className="font-semibold tabular-nums">
                    <NumberTicker value={passRate} suffix="%" />
                  </span>
                </div>
              )}
            </div>
          )}

          {showLabels && (
            <div
              role="list"
              aria-label="各判定状态统计"
              className="flex flex-wrap items-center gap-1.5"
            >
              {VERDICT_LIST.map((meta) => {
                const count = counts[meta.code];
                if (count === 0 && total > 0) return null;
                const Icon = meta.icon;
                const isHovered = hoveredVerdict === meta.code;
                const isDimmed = hoveredVerdict !== null && !isHovered;
                const color = isDark
                  ? meta.badgeStyle.dark.color
                  : meta.badgeStyle.light.color;

                const pct = total > 0 ? ((count / total) * 100).toFixed(0) : "0";

                return (
                  <button
                    key={meta.code}
                    type="button"
                    onMouseEnter={() => handleVerdictHover(meta.code)}
                    onMouseLeave={() => handleVerdictHover(null)}
                    onClick={() =>
                      handleVerdictHover(isHovered ? null : meta.code)
                    }
                    className={cn(
                      "inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-mono transition-all border select-none",
                      isHovered
                        ? "ring-2 ring-primary/30 scale-[1.03] shadow-xs"
                        : "hover:border-hairline",
                      isDimmed ? "opacity-40" : "opacity-100",
                      meta.code === "FAIL" && count > 0
                        ? "bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-400 font-semibold"
                        : "bg-surface border-hairline text-ink"
                    )}
                    style={{
                      borderColor: isHovered ? color : undefined,
                    }}
                    title={`${meta.label} (${meta.name}): ${count} 条 (${pct}%)`}
                  >
                    <Icon
                      className="w-3 h-3 shrink-0"
                      style={{ color }}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <span className="text-[11px] text-muted font-sans">
                      {meta.label}
                    </span>
                    <span
                      className="font-bold tabular-nums"
                      style={{ color }}
                    >
                      <NumberTicker value={count} />
                    </span>
                    {total > 0 && (
                      <span className="text-[10px] text-muted font-normal">
                        ({pct}%)
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 高阶分段进度轨（带微隙微光与段落交互透光） */}
      <div
        role="progressbar"
        aria-label={ariaLabel}
        aria-valuenow={passCount}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuetext={`共执行 ${total} 条用例：通过率 ${passRate}%，通过 ${counts.PASS}，失败 ${counts.FAIL}，环境错误 ${counts.ERROR}，前置未满足 ${counts.BLOCKED}，需求不明确 ${counts.INCONCLUSIVE}，未执行 ${counts.SKIPPED}`}
        className="w-full h-3 rounded-full bg-surface-card dark:bg-[#1f1d1a] border border-hairline p-[1.5px] overflow-hidden flex gap-[2px] shadow-[inset_0_1px_2px_rgba(0,0,0,0.06)]"
      >
        {total === 0 ? (
          <div className="w-full h-full bg-surface-strong/40 rounded-full" />
        ) : (
          VERDICT_LIST.map((meta) => {
            const count = counts[meta.code];
            if (count === 0) return null;
            const pct = (count / total) * 100;
            const isHovered = hoveredVerdict === meta.code;
            const isDimmed = hoveredVerdict !== null && !isHovered;
            const bg = isDark
              ? meta.colors.dark.fg
              : meta.colors.light.fg;

            return (
              <motion.div
                key={meta.code}
                onMouseEnter={() => handleVerdictHover(meta.code)}
                onMouseLeave={() => handleVerdictHover(null)}
                style={{
                  backgroundColor: bg,
                  width: `${pct}%`,
                }}
                className={cn(
                  "h-full relative first:rounded-l-full last:rounded-r-full transition-all duration-200 cursor-pointer",
                  isHovered && "brightness-125 ring-2 ring-primary/50 z-10 scale-y-110",
                  isDimmed && "opacity-35"
                )}
                initial={prefersReduced ? { width: `${pct}%` } : { width: 0 }}
                animate={{ width: `${pct}%` }}
                transition={{
                  duration: prefersReduced ? 0 : 0.35,
                  ease: [0.2, 0, 0, 1],
                }}
                title={`${meta.label} (${meta.name}): ${count} 条 (${pct.toFixed(1)}%)`}
              />
            );
          })
        )}
      </div>
    </div>
  );
};
