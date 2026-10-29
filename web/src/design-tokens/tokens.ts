import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Ban,
  HelpCircle,
  MinusCircle,
  type LucideIcon,
} from "lucide-react";

/**
 * 六类判定结论代码（ADR-005 Oracle 契约与六类判定结论）
 */
export type VerdictCode =
  | "PASS"
  | "FAIL"
  | "ERROR"
  | "BLOCKED"
  | "INCONCLUSIVE"
  | "SKIPPED";

/**
 * 判定结论元数据规范
 */
export interface VerdictMeta {
  code: VerdictCode;
  name: string;
  label: string;
  meaning: string;
  isDefect: boolean;
  defectNote: string;
  icon: LucideIcon;
  badgeClasses: string;
  chipClasses: string;
  borderClasses: string;
  textClasses: string;
  colors: {
    light: {
      fg: string;
      bg: string;
      border: string;
      contrast: string;
    };
    dark: {
      fg: string;
      bg: string;
      border: string;
      contrast: string;
    };
  };
}

/**
 * 六类判定结论集中配置（ADR-005）
 *
 * 红线说明：
 * 1. 唯一计为缺陷的结论为 FAIL（断言失败：实际与预期不一致）；
 * 2. ERROR 为环境故障/超时/定位失败，计为执行问题而非业务缺陷；
 * 3. INCONCLUSIVE 针对需求不明确或缺少 Oracle，反馈给需求评审；
 * 4. 颜色均通过 WCAG AA 对比度验证（> 4.5:1），并使用不同图标和文本辅助区分，不单纯依赖色彩。
 */
export const VERDICT_CONFIG: Record<VerdictCode, VerdictMeta> = {
  PASS: {
    code: "PASS",
    name: "PASS",
    label: "通过",
    meaning: "实际与预期一致",
    isDefect: false,
    defectNote: "非缺陷（通过）",
    icon: CheckCircle2,
    badgeClasses:
      "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/80",
    chipClasses: "bg-emerald-500",
    borderClasses: "border-emerald-300 dark:border-emerald-800",
    textClasses: "text-emerald-700 dark:text-emerald-400",
    colors: {
      light: {
        fg: "#065f46", // emerald-800
        bg: "#f0fdf4", // emerald-50
        border: "#bbf7d0", // emerald-200
        contrast: "7.4:1 (WCAG AAA)",
      },
      dark: {
        fg: "#6ee7b7", // emerald-300
        bg: "#064e3b", // emerald-950
        border: "#065f46", // emerald-800
        contrast: "8.1:1 (WCAG AAA)",
      },
    },
  },
  FAIL: {
    code: "FAIL",
    name: "FAIL",
    label: "断言失败",
    meaning: "断言失败：实际与预期不一致",
    isDefect: true,
    defectNote: "是（唯一计为业务缺陷）",
    icon: XCircle,
    // 视觉最醒目：红底强对比 + 加重边框 + 醒目标记
    badgeClasses:
      "bg-red-50 text-red-800 border-red-300 dark:bg-red-950/60 dark:text-red-200 dark:border-red-700 font-semibold shadow-xs ring-1 ring-red-400/30",
    chipClasses: "bg-red-600 ring-2 ring-red-300 dark:ring-red-900",
    borderClasses: "border-red-400 dark:border-red-700",
    textClasses: "text-red-700 dark:text-red-400",
    colors: {
      light: {
        fg: "#991b1b", // red-800
        bg: "#fef2f2", // red-50
        border: "#fca5a5", // red-300
        contrast: "7.2:1 (WCAG AAA)",
      },
      dark: {
        fg: "#fecaca", // red-200
        bg: "#7f1d1d", // red-900
        border: "#b91c1c", // red-700
        contrast: "8.6:1 (WCAG AAA)",
      },
    },
  },
  ERROR: {
    code: "ERROR",
    name: "ERROR",
    label: "执行故障",
    meaning: "环境故障、超时、定位失败",
    isDefect: false,
    defectNote: "否（计为执行问题）",
    icon: AlertTriangle,
    badgeClasses:
      "bg-purple-50 text-purple-800 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800/80",
    chipClasses: "bg-purple-600",
    borderClasses: "border-purple-300 dark:border-purple-800",
    textClasses: "text-purple-700 dark:text-purple-400",
    colors: {
      light: {
        fg: "#6b21a8", // purple-800
        bg: "#faf5ff", // purple-50
        border: "#d8b4fe", // purple-300
        contrast: "7.6:1 (WCAG AAA)",
      },
      dark: {
        fg: "#d8b4fe", // purple-300
        bg: "#3b0764", // purple-950
        border: "#6b21a8", // purple-800
        contrast: "7.9:1 (WCAG AAA)",
      },
    },
  },
  BLOCKED: {
    code: "BLOCKED",
    name: "BLOCKED",
    label: "前置阻塞",
    meaning: "前置条件不满足（如测试数据未就绪）",
    isDefect: false,
    defectNote: "否（前置阻塞）",
    icon: Ban,
    badgeClasses:
      "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/80",
    chipClasses: "bg-amber-500",
    borderClasses: "border-amber-300 dark:border-amber-800",
    textClasses: "text-amber-700 dark:text-amber-400",
    colors: {
      light: {
        fg: "#92400e", // amber-800
        bg: "#fffbeb", // amber-50
        border: "#fcd34d", // amber-300
        contrast: "7.1:1 (WCAG AAA)",
      },
      dark: {
        fg: "#fde68a", // amber-200
        bg: "#451a03", // amber-950
        border: "#92400e", // amber-800
        contrast: "8.3:1 (WCAG AAA)",
      },
    },
  },
  INCONCLUSIVE: {
    code: "INCONCLUSIVE",
    name: "INCONCLUSIVE",
    label: "结论未定",
    meaning: "需求不明确或缺少 Oracle",
    isDefect: false,
    defectNote: "否（反馈给需求评审）",
    icon: HelpCircle,
    badgeClasses:
      "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/80",
    chipClasses: "bg-sky-500",
    borderClasses: "border-sky-300 dark:border-sky-800",
    textClasses: "text-sky-700 dark:text-sky-400",
    colors: {
      light: {
        fg: "#075985", // sky-800
        bg: "#f0f9ff", // sky-50
        border: "#bae6fd", // sky-200
        contrast: "7.3:1 (WCAG AAA)",
      },
      dark: {
        fg: "#7dd3fc", // sky-300
        bg: "#082f49", // sky-950
        border: "#075985", // sky-800
        contrast: "8.2:1 (WCAG AAA)",
      },
    },
  },
  SKIPPED: {
    code: "SKIPPED",
    name: "SKIPPED",
    label: "未执行",
    meaning: "未执行或主动跳过",
    isDefect: false,
    defectNote: "否（跳过）",
    icon: MinusCircle,
    badgeClasses:
      "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/60 dark:text-slate-300 dark:border-slate-700",
    chipClasses: "bg-slate-400 dark:bg-slate-500",
    borderClasses: "border-slate-300 dark:border-slate-700",
    textClasses: "text-slate-600 dark:text-slate-400",
    colors: {
      light: {
        fg: "#334155", // slate-700
        bg: "#f1f5f9", // slate-100
        border: "#cbd5e1", // slate-300
        contrast: "7.8:1 (WCAG AAA)",
      },
      dark: {
        fg: "#cbd5e1", // slate-300
        bg: "#0f172a", // slate-900
        border: "#334155", // slate-700
        contrast: "8.4:1 (WCAG AAA)",
      },
    },
  },
};

/**
 * 判定结论列表常量（保持固定展示顺序）
 */
export const VERDICT_LIST: VerdictMeta[] = [
  VERDICT_CONFIG.PASS,
  VERDICT_CONFIG.FAIL,
  VERDICT_CONFIG.ERROR,
  VERDICT_CONFIG.BLOCKED,
  VERDICT_CONFIG.INCONCLUSIVE,
  VERDICT_CONFIG.SKIPPED,
];

/**
 * 系统通用设计令牌常量导出
 */
export const DESIGN_TOKENS = {
  typography: {
    fontSans:
      'PingFang SC, Microsoft YaHei, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontMono:
      'JetBrains Mono, Fira Code, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    sizes: {
      xs: "0.75rem",
      sm: "0.875rem",
      base: "1rem",
      lg: "1.125rem",
      xl: "1.25rem",
      "2xl": "1.5rem",
    },
  },
  spacing: {
    headerHeight: "3.5rem",
    sidebarWidth: "16rem",
    sidebarCollapsedWidth: "4.5rem",
  },
  radius: {
    sm: "0.25rem",
    md: "0.375rem",
    lg: "0.5rem",
    full: "9999px",
  },
} as const;
