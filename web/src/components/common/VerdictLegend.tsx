import React from "react";
import { VERDICT_LIST, type VerdictMeta } from "@/design-tokens/tokens";
import { useTheme } from "@/design-tokens/theme-context";
import { VerdictBadge } from "./VerdictBadge";
import { cn } from "@/lib/utils";

export interface VerdictLegendProps {
  variant?: "card" | "bar" | "compact";
  className?: string;
}

/**
 * 六类判定结论图例组件（完全对齐 ADR-005 与 web/DESIGN.md 第 4 节）
 */
export const VerdictLegend: React.FC<VerdictLegendProps> = ({
  variant = "card",
  className,
}) => {
  const { resolvedTheme } = useTheme();

  if (variant === "bar") {
    return (
      <div
        role="region"
        aria-label="六类判定结论图例"
        className={cn(
          "flex flex-wrap items-center gap-2 p-2.5 rounded-lg bg-surface-card border border-hairline text-xs",
          className
        )}
      >
        <span className="font-medium text-muted mr-1">
          判定图例:
        </span>
        {VERDICT_LIST.map((meta) => (
          <VerdictBadge
            key={meta.code}
            code={meta.code}
            emphasis={meta.code === "FAIL"}
            size="sm"
          />
        ))}
      </div>
    );
  }

  if (variant === "compact") {
    return (
      <div
        role="region"
        aria-label="六类判定结论图例"
        className={cn("grid grid-cols-2 sm:grid-cols-3 gap-2.5", className)}
      >
        {VERDICT_LIST.map((meta) => (
          <div
            key={meta.code}
            className="flex items-center gap-2 p-2 rounded-lg border border-hairline bg-surface-card text-xs"
          >
            <VerdictBadge
              code={meta.code}
              emphasis={meta.code === "FAIL"}
              size="sm"
            />
            <span className="text-muted truncate" title={meta.meaning}>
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
      className={cn(
        "rounded-xl border border-hairline bg-surface-card p-5 sm:p-6 transition-colors",
        className
      )}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-hairline mb-5">
        <div>
          <h3 className="font-serif font-semibold text-base text-ink flex items-center gap-2">
            <span>Oracle 契约六类判定图例</span>
            <span className="text-xs px-2 py-0.5 rounded-sm bg-surface text-muted font-sans font-normal border border-hairline">
              ADR-005 · DESIGN.md 规范
            </span>
          </h3>
          <p className="text-xs text-muted mt-1 leading-relaxed">
            严格区分环境故障与业务缺陷；只有 FAIL 计为真实缺陷；对比度经 WCAG 2.1 脚本计算验证（浅色 4.80–5.88:1 达 AA 级，深色 6.65–8.08:1 达 AAA 级）
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {VERDICT_LIST.map((meta: VerdictMeta) => {
          const Icon = meta.icon;
          const style =
            resolvedTheme === "dark"
              ? meta.badgeStyle.dark
              : meta.badgeStyle.light;

          return (
            <div
              key={meta.code}
              style={{
                backgroundColor: resolvedTheme === "dark" ? "#1f1e1b" : "#faf9f5",
                borderColor: style.borderColor,
              }}
              className={cn(
                "p-3.5 rounded-lg border flex flex-col justify-between transition-colors",
                meta.isDefect &&
                  "border-l-[4px] border-l-[#a1202d] dark:border-l-[#ff9b9b]"
              )}
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: style.color }}
                      aria-hidden="true"
                    />
                    <span className="font-serif font-bold text-sm text-ink">
                      {meta.label}
                    </span>
                    <span className="font-mono font-semibold text-xs text-muted">
                      {meta.name}
                    </span>
                  </div>
                  <Icon
                    className="w-4 h-4 shrink-0"
                    strokeWidth={1.75}
                    style={{ color: style.color }}
                    aria-hidden="true"
                  />
                </div>

                <p className="text-xs text-body font-normal mb-2 leading-relaxed">
                  {meta.meaning}
                </p>
              </div>

              <div className="mt-3 pt-2.5 border-t border-hairline/80 flex flex-col gap-1 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="text-muted">计入缺陷:</span>
                  <span
                    className={cn(
                      "font-semibold",
                      meta.isDefect
                        ? "text-[#a1202d] dark:text-[#ff9b9b]"
                        : "text-muted"
                    )}
                  >
                    {meta.defectNote}
                  </span>
                </div>
                <div className="flex items-center justify-between font-mono text-[10px] text-muted">
                  <span>对比度(浅/深):</span>
                  <span>
                    {meta.colors.light.contrast.split(" ")[0]} /{" "}
                    {meta.colors.dark.contrast.split(" ")[0]}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
