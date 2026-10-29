import React from "react";
import { VERDICT_LIST, type VerdictMeta } from "@/design-tokens/tokens";
import { VerdictBadge } from "./VerdictBadge";
import { cn } from "@/lib/utils";

export interface VerdictLegendProps {
  variant?: "card" | "bar" | "compact";
  className?: string;
}

/**
 * 六类判定结论图例组件（ADR-005）
 * 支持卡片网格、横向栏、紧凑微标三种形态。
 */
export const VerdictLegend: React.FC<VerdictLegendProps> = ({
  variant = "card",
  className,
}) => {
  if (variant === "bar") {
    return (
      <div
        role="region"
        aria-label="六类判定结论图例"
        className={cn(
          "flex flex-wrap items-center gap-2 p-2 rounded-lg bg-card border border-border text-xs",
          className
        )}
      >
        <span className="font-medium text-muted-foreground mr-1">
          判定图例:
        </span>
        {VERDICT_LIST.map((meta) => (
          <VerdictBadge key={meta.code} code={meta.code} size="sm" />
        ))}
      </div>
    );
  }

  if (variant === "compact") {
    return (
      <div
        role="region"
        aria-label="六类判定结论图例"
        className={cn("grid grid-cols-2 sm:grid-cols-3 gap-2", className)}
      >
        {VERDICT_LIST.map((meta) => (
          <div
            key={meta.code}
            className="flex items-center gap-2 p-2 rounded border border-border/80 bg-card/60 text-xs"
          >
            <VerdictBadge code={meta.code} size="sm" />
            <span className="text-muted-foreground truncate" title={meta.meaning}>
              {meta.meaning}
            </span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <section
      role="region"
      aria-label="六类判定结论规范说明（ADR-005）"
      className={cn("rounded-lg border border-border bg-card p-4 shadow-xs", className)}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-border mb-4">
        <div>
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <span>Oracle 契约六类判定图例</span>
            <span className="text-xs px-2 py-0.5 rounded bg-muted text-muted-foreground font-normal">
              ADR-005 规范
            </span>
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            严格区分环境故障与业务缺陷；只有 FAIL 计为真实缺陷；双模式对比度经 WCAG AAA 认证
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {VERDICT_LIST.map((meta: VerdictMeta) => {
          const Icon = meta.icon;
          return (
            <div
              key={meta.code}
              className={cn(
                "p-3 rounded-lg border flex flex-col justify-between transition-all duration-200",
                meta.borderClasses,
                meta.isDefect
                  ? "bg-red-50/40 dark:bg-red-950/20 ring-1 ring-red-400/40"
                  : "bg-card hover:bg-muted/30"
              )}
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "w-2.5 h-2.5 rounded-full shrink-0",
                        meta.chipClasses
                      )}
                      aria-hidden="true"
                    />
                    <span className="font-mono font-bold text-sm text-foreground">
                      {meta.name}
                    </span>
                    <span className="text-xs font-medium text-muted-foreground">
                      ({meta.label})
                    </span>
                  </div>
                  <Icon
                    className={cn("w-4 h-4 shrink-0", meta.textClasses)}
                    aria-hidden="true"
                  />
                </div>

                <p className="text-xs text-foreground/90 font-medium mb-1">
                  {meta.meaning}
                </p>
              </div>

              <div className="mt-3 pt-2 border-t border-border/60 flex items-center justify-between text-[11px]">
                <span className="text-muted-foreground">是否计为缺陷:</span>
                <span
                  className={cn(
                    "font-medium",
                    meta.isDefect
                      ? "text-red-700 dark:text-red-400 font-bold"
                      : "text-muted-foreground"
                  )}
                >
                  {meta.defectNote}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
