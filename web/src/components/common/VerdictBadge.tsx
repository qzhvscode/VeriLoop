import React from "react";
import { VERDICT_CONFIG, type VerdictCode } from "@/design-tokens/tokens";
import { useTheme } from "@/design-tokens/theme-context";
import { cn } from "@/lib/utils";

export interface VerdictBadgeProps {
  code: VerdictCode;
  emphasis?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}

/**
 * 判定结论徽章组件（对齐 web/DESIGN.md 第 4 节）
 * 规则：
 * 1. 结论永远以「图标 + 中文标签 + 英文代码」三者同时呈现；
 * 2. FAIL 支持 emphasis 强化：列表行左侧添加 4px 实色竖条（#a1202d / #ff9b9b）；
 * 3. 颜色、图标严格来自 DESIGN.md，不依赖单纯色彩传递信息。
 */
export const VerdictBadge: React.FC<VerdictBadgeProps> = ({
  code,
  emphasis = false,
  size = "md",
  className,
}) => {
  const meta = VERDICT_CONFIG[code];
  const Icon = meta.icon;
  const { resolvedTheme } = useTheme();

  const themeStyle =
    resolvedTheme === "dark" ? meta.badgeStyle.dark : meta.badgeStyle.light;

  const sizeClasses = {
    sm: "px-2 py-0.5 text-xs gap-1.5",
    md: "px-2.5 py-1 text-xs gap-2",
    lg: "px-3 py-1.5 text-sm gap-2.5",
  }[size];

  const iconSizes = {
    sm: "w-3.5 h-3.5",
    md: "w-4 h-4",
    lg: "w-4.5 h-4.5",
  }[size];

  const isFail = code === "FAIL";
  const showLeftBorder = emphasis && isFail;

  return (
    <span
      role="status"
      aria-label={`判定结论: ${meta.name}（${meta.label}）- ${meta.meaning}${
        meta.isDefect ? "，计为业务缺陷" : ""
      }`}
      style={{
        color: themeStyle.color,
        backgroundColor: themeStyle.backgroundColor,
        borderColor: themeStyle.borderColor,
      }}
      className={cn(
        "inline-flex items-center rounded-md border font-medium select-none tabular-nums transition-colors",
        sizeClasses,
        showLeftBorder &&
          "border-l-[4px] border-l-[#a1202d] dark:border-l-[#ff9b9b]",
        className
      )}
    >
      <Icon
        className={cn(iconSizes, "shrink-0")}
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span className="font-sans font-medium">{meta.label}</span>
      <span className="font-mono font-bold tracking-wider opacity-90">
        {meta.name}
      </span>
      {meta.isDefect && (
        <span
          className="ml-0.5 px-1 py-0.2 rounded text-[10px] bg-[#a1202d] text-white dark:bg-[#ff9b9b] dark:text-[#1a1917] font-bold leading-none uppercase tracking-wider"
          title="根据 ADR-005 与 DESIGN.md，FAIL 是唯一计为缺陷的判定结论"
        >
          缺陷
        </span>
      )}
    </span>
  );
};
