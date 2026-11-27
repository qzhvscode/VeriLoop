import React, { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Clock } from "lucide-react";
import { useTheme } from "@/design-tokens/theme-context";
import { VERDICT_CONFIG, type VerdictCode } from "@/design-tokens/tokens";
import { type RunCounts } from "@/api/runs";
import { NumberTicker } from "@/components/status/NumberTicker";
import { cn } from "@/lib/utils";

export type VerdictFilterKey = VerdictCode | "PENDING" | null;

export interface RunVerdictSummaryProps {
  counts: RunCounts;
  activeFilter: VerdictFilterKey;
  onSelectFilter: (filter: VerdictFilterKey) => void;
  className?: string;
}

/**
 * 统计排列顺序（依据 web/DESIGN.md 第 4.2 节：FAIL 必须排在统计首位以突出缺陷）
 */
const SUMMARY_ORDER: VerdictCode[] = [
  "FAIL",
  "PASS",
  "ERROR",
  "BLOCKED",
  "INCONCLUSIVE",
  "SKIPPED",
];

/**
 * 单次测试运行的六类结论与待判定汇总条
 * - 六类结论颜色与图标严格取自 web/DESIGN.md / VERDICT_CONFIG
 * - 待判定 (pending) 使用独立中性样式呈现，绝不与六类结论混色
 */
export const RunVerdictSummary: React.FC<RunVerdictSummaryProps> = ({
  counts,
  activeFilter,
  onSelectFilter,
  className,
}) => {
  const { resolvedTheme } = useTheme();
  const prefersReduced = useReducedMotion();
  const isDark = resolvedTheme === "dark";
  const [hovered, setHovered] = useState<VerdictFilterKey>(null);

  const totalVerdicted =
    counts.PASS +
    counts.FAIL +
    counts.ERROR +
    counts.BLOCKED +
    counts.INCONCLUSIVE +
    counts.SKIPPED;
  const total = totalVerdicted + counts.pending;

  const toggleFilter = (key: Exclude<VerdictFilterKey, null>) => {
    onSelectFilter(activeFilter === key ? null : key);
  };

  return (
    <div className={cn("w-full flex flex-col gap-3", className)}>
      {/* 顶部总计与待判定提示 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-baseline gap-1 font-serif whitespace-nowrap">
            <span className="text-xs text-muted">本次涉及</span>
            <span className="font-mono text-sm font-bold text-ink tabular-nums">
              <NumberTicker value={total} />
            </span>
            <span className="text-xs text-muted">条用例</span>
          </div>

          {counts.pending > 0 && (
            <button
              type="button"
              onClick={() => toggleFilter("PENDING")}
              onMouseEnter={() => setHovered("PENDING")}
              onMouseLeave={() => setHovered(null)}
              aria-pressed={activeFilter === "PENDING"}
              aria-label={`按待判定筛选：当前 ${counts.pending} 条`}
              className={cn(
                "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-mono border border-dashed transition-all select-none",
                activeFilter === "PENDING"
                  ? "bg-surface-strong border-ink text-ink ring-2 ring-focus-ring"
                  : "bg-surface border-hairline text-muted hover:text-ink"
              )}
            >
              <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span className="font-sans">待判定</span>
              <span className="font-bold tabular-nums">{counts.pending}</span>
            </button>
          )}
        </div>

        {activeFilter !== null && (
          <button
            type="button"
            onClick={() => onSelectFilter(null)}
            className="text-[11px] font-sans text-muted hover:text-ink underline"
          >
            清除筛选
          </button>
        )}
      </div>

      {/* 六类结论胶囊集群（FAIL 排在第一位） */}
      <div
        role="list"
        aria-label="六类判定结论统计"
        className="flex flex-wrap items-center gap-1.5"
      >
        {SUMMARY_ORDER.map((code) => {
          const meta = VERDICT_CONFIG[code];
          const count = counts[code];
          const Icon = meta.icon;
          const isSelected = activeFilter === code;
          const isHovered = hovered === code;
          const styleColors = isDark ? meta.badgeStyle.dark : meta.badgeStyle.light;

          return (
            <button
              key={code}
              type="button"
              role="listitem"
              onClick={() => toggleFilter(code)}
              onMouseEnter={() => setHovered(code)}
              onMouseLeave={() => setHovered(null)}
              aria-pressed={isSelected}
              aria-label={`按${meta.label} (${meta.name}) 筛选：${count} 条`}
              style={
                isSelected || (code === "FAIL" && count > 0)
                  ? {
                      color: styleColors.color,
                      backgroundColor: styleColors.backgroundColor,
                      borderColor: styleColors.borderColor,
                    }
                  : undefined
              }
              className={cn(
                "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono border transition-all select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                isSelected && "ring-2 ring-focus-ring font-semibold",
                !isSelected &&
                  !(code === "FAIL" && count > 0) &&
                  "bg-surface border-hairline text-ink hover:bg-surface-strong/50",
                isHovered && "scale-[1.02]",
                count === 0 && !isSelected && "opacity-60"
              )}
              title={`${meta.label} (${meta.name}): ${count} 条`}
            >
              <Icon
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: styleColors.color }}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span className="font-sans text-[11px]">{meta.label}</span>
              <span className="text-[10px] opacity-80">{meta.name}</span>
              <span
                className="font-bold tabular-nums ml-0.5"
                style={{ color: styleColors.color }}
              >
                <NumberTicker value={count} />
              </span>
            </button>
          );
        })}
      </div>

      {/* 分段进度轨 */}
      <div
        role="progressbar"
        aria-label="运行结论分布进度条"
        aria-valuenow={counts.PASS}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuetext={`总计 ${total} 条：失败 ${counts.FAIL}，通过 ${counts.PASS}，环境错误 ${counts.ERROR}，前置未满足 ${counts.BLOCKED}，需求不明确 ${counts.INCONCLUSIVE}，未执行 ${counts.SKIPPED}，待判定 ${counts.pending}`}
        className="w-full h-2.5 rounded-full bg-surface border border-hairline p-[1.5px] overflow-hidden flex gap-[2px]"
      >
        {total === 0 ? (
          <div className="w-full h-full bg-surface-strong/40 rounded-full" />
        ) : (
          <>
            {SUMMARY_ORDER.map((code) => {
              const count = counts[code];
              if (count === 0) return null;
              const pct = (count / total) * 100;
              const meta = VERDICT_CONFIG[code];
              const bg = isDark ? meta.colors.dark.fg : meta.colors.light.fg;
              const isDimmed =
                (activeFilter !== null && activeFilter !== code) ||
                (hovered !== null && hovered !== code);

              return (
                <motion.div
                  key={code}
                  style={{ backgroundColor: bg, width: `${pct}%` }}
                  className={cn(
                    "h-full relative first:rounded-l-full last:rounded-r-full transition-opacity duration-200 cursor-pointer",
                    isDimmed && "opacity-35"
                  )}
                  onClick={() => toggleFilter(code)}
                  initial={prefersReduced ? { width: `${pct}%` } : { width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={{
                    duration: prefersReduced ? 0 : 0.35,
                    ease: [0.2, 0, 0, 1],
                  }}
                  title={`${meta.label} (${meta.name}): ${count} 条 (${pct.toFixed(1)}%)`}
                />
              );
            })}
            {counts.pending > 0 && (
              <motion.div
                style={{ width: `${(counts.pending / total) * 100}%` }}
                className={cn(
                  "h-full relative first:rounded-l-full last:rounded-r-full bg-surface-strong border border-dashed border-hairline transition-opacity duration-200 cursor-pointer",
                  ((activeFilter !== null && activeFilter !== "PENDING") ||
                    (hovered !== null && hovered !== "PENDING")) &&
                    "opacity-35"
                )}
                onClick={() => toggleFilter("PENDING")}
                initial={
                  prefersReduced
                    ? { width: `${(counts.pending / total) * 100}%` }
                    : { width: 0 }
                }
                animate={{ width: `${(counts.pending / total) * 100}%` }}
                transition={{
                  duration: prefersReduced ? 0 : 0.35,
                  ease: [0.2, 0, 0, 1],
                }}
                title={`待判定: ${counts.pending} 条 (${((counts.pending / total) * 100).toFixed(1)}%)`}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
};
