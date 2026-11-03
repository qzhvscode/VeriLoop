import React from "react";
import { TestMethod } from "@/api/cases";

interface MethodBadgeProps {
  method: TestMethod | string;
  showLabel?: boolean;
  className?: string;
}

/**
 * 黑盒测试设计方法学徽章 (SPEC-002 §6)
 * - ECP: 等价类划分 (Equivalence Class Partitioning)
 * - BVA: 边界值分析 (Boundary Value Analysis)
 * - DT: 判定表法 (Decision Table)
 * - ST: 状态转换测试 (State Transition Testing)
 * 严格区别于 ADR-005 的六类判定结论色，杜绝复用 PASS/FAIL 颜色
 */
export const MethodBadge: React.FC<MethodBadgeProps> = ({
  method,
  showLabel = true,
  className = "",
}) => {
  const m = (method || "").toUpperCase();
  let colorStyles = "bg-surface text-ink border-hairline";
  let label = m;

  if (m === "ECP") {
    colorStyles = "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800";
    label = showLabel ? "等价类 ECP" : "ECP";
  } else if (m === "BVA") {
    colorStyles = "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800";
    label = showLabel ? "边界值 BVA" : "BVA";
  } else if (m === "DT") {
    colorStyles = "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
    label = showLabel ? "判定表 DT" : "DT";
  } else if (m === "ST") {
    colorStyles = "bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800";
    label = showLabel ? "状态机 ST" : "ST";
  }

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-sm border text-[11px] font-mono font-medium leading-normal tracking-tight select-none ${colorStyles} ${className}`}
      title={`黑盒设计方法: ${label}`}
    >
      {label}
    </span>
  );
};
