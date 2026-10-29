import {
  CircleCheck,
  OctagonX,
  PlugZap,
  Lock,
  CircleHelp,
  CircleMinus,
  type LucideIcon,
} from "lucide-react";

/**
 * 六类判定结论代码（ADR-005 Oracle 契约与六类判定结论，web/DESIGN.md 第 4 节）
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
  badgeStyle: {
    light: {
      color: string;
      backgroundColor: string;
      borderColor: string;
    };
    dark: {
      color: string;
      backgroundColor: string;
      borderColor: string;
    };
  };
  colors: {
    light: {
      fg: string;
      bg: string;
      contrast: string;
    };
    dark: {
      fg: string;
      bg: string;
      contrast: string;
    };
  };
}

/**
 * 六类判定结论集中定义（完全对齐 web/DESIGN.md 第 4 节）
 *
 * 审查红线与视觉规则：
 * 1. 唯一计为业务缺陷的结论为 FAIL；
 * 2. 结论永远以「图标 + 中文标签 + 英文代码」三者同时呈现（例如：octagon-x 失败 FAIL），不单纯依赖色彩；
 * 3. FAIL 具备强化表现：在列表行可启用左侧 4px 实色竖条；
 * 4. 主色 primary 不用于任何判定结论，红色仅归属于 FAIL；
 * 5. 对比度数据由脚本按 WCAG 2.1 相对亮度严格计算得出，浅色均达 AA（4.80~5.88:1），深色达 6.65~8.08:1。
 */
export const VERDICT_CONFIG: Record<VerdictCode, VerdictMeta> = {
  PASS: {
    code: "PASS",
    name: "PASS",
    label: "通过",
    meaning: "实际与预期一致",
    isDefect: false,
    defectNote: "非缺陷（通过）",
    icon: CircleCheck,
    badgeStyle: {
      light: {
        color: "#2e7346",
        backgroundColor: "#e1eee3",
        borderColor: "#b8d7be",
      },
      dark: {
        color: "#86d19f",
        backgroundColor: "#1f3326",
        borderColor: "#2d4d38",
      },
    },
    colors: {
      light: {
        fg: "#2e7346",
        bg: "#e1eee3",
        contrast: "4.80:1 (WCAG AA)",
      },
      dark: {
        fg: "#86d19f",
        bg: "#1f3326",
        contrast: "7.46:1 (WCAG AAA)",
      },
    },
  },
  FAIL: {
    code: "FAIL",
    name: "FAIL",
    label: "失败",
    meaning: "断言失败：实际与预期不一致",
    isDefect: true,
    defectNote: "是（唯一计为业务缺陷）",
    icon: OctagonX,
    badgeStyle: {
      light: {
        color: "#a1202d",
        backgroundColor: "#f7dcdc",
        borderColor: "#e8b0b5",
      },
      dark: {
        color: "#ff9b9b",
        backgroundColor: "#45191d",
        borderColor: "#66282e",
      },
    },
    colors: {
      light: {
        fg: "#a1202d",
        bg: "#f7dcdc",
        contrast: "5.88:1 (WCAG AA)",
      },
      dark: {
        fg: "#ff9b9b",
        bg: "#45191d",
        contrast: "7.39:1 (WCAG AAA)",
      },
    },
  },
  ERROR: {
    code: "ERROR",
    name: "ERROR",
    label: "环境错误",
    meaning: "环境故障、超时、定位失败",
    isDefect: false,
    defectNote: "否（计为执行问题）",
    icon: PlugZap,
    badgeStyle: {
      light: {
        color: "#62479a",
        backgroundColor: "#ebe4f6",
        borderColor: "#cbbeea",
      },
      dark: {
        color: "#c3aef0",
        backgroundColor: "#2d2540",
        borderColor: "#443960",
      },
    },
    colors: {
      light: {
        fg: "#62479a",
        bg: "#ebe4f6",
        contrast: "5.87:1 (WCAG AA)",
      },
      dark: {
        fg: "#c3aef0",
        bg: "#2d2540",
        contrast: "7.33:1 (WCAG AAA)",
      },
    },
  },
  BLOCKED: {
    code: "BLOCKED",
    name: "BLOCKED",
    label: "前置未满足",
    meaning: "前置条件不满足（如测试数据未就绪）",
    isDefect: false,
    defectNote: "否（前置阻塞）",
    icon: Lock,
    badgeStyle: {
      light: {
        color: "#835600",
        backgroundColor: "#f5e9cc",
        borderColor: "#dec797",
      },
      dark: {
        color: "#efc46b",
        backgroundColor: "#3a2e14",
        borderColor: "#57451f",
      },
    },
    colors: {
      light: {
        fg: "#835600",
        bg: "#f5e9cc",
        contrast: "5.28:1 (WCAG AA)",
      },
      dark: {
        fg: "#efc46b",
        bg: "#3a2e14",
        contrast: "8.08:1 (WCAG AAA)",
      },
    },
  },
  INCONCLUSIVE: {
    code: "INCONCLUSIVE",
    name: "INCONCLUSIVE",
    label: "需求不明确",
    meaning: "需求不明确或缺少 Oracle",
    isDefect: false,
    defectNote: "否（闭环反馈需求评审）",
    icon: CircleHelp,
    badgeStyle: {
      light: {
        color: "#1d6683",
        backgroundColor: "#dbebf2",
        borderColor: "#adcddc",
      },
      dark: {
        color: "#86c6e0",
        backgroundColor: "#18303b",
        borderColor: "#284b5c",
      },
    },
    colors: {
      light: {
        fg: "#1d6683",
        bg: "#dbebf2",
        contrast: "5.24:1 (WCAG AA)",
      },
      dark: {
        fg: "#86c6e0",
        bg: "#18303b",
        contrast: "7.32:1 (WCAG AAA)",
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
    icon: CircleMinus,
    badgeStyle: {
      light: {
        color: "#5f5d57",
        backgroundColor: "#ebe7e0",
        borderColor: "#cfcbc2",
      },
      dark: {
        color: "#b3afa6",
        backgroundColor: "#2a2926",
        borderColor: "#403e3a",
      },
    },
    colors: {
      light: {
        fg: "#5f5d57",
        bg: "#ebe7e0",
        contrast: "5.34:1 (WCAG AA)",
      },
      dark: {
        fg: "#b3afa6",
        bg: "#2a2926",
        contrast: "6.65:1 (WCAG AA)",
      },
    },
  },
};

/**
 * 判定结论固定展示列表（保持规范统一顺序）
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
 * 视觉令牌常量（web/DESIGN.md）
 */
export const DESIGN_TOKENS = {
  typography: {
    display: "'EB Garamond VL', 'Noto Serif SC', 'Songti SC', 'SimSun', serif",
    heading: "'EB Garamond VL', 'Noto Serif SC', 'Songti SC', 'SimSun', serif",
    sans: "Inter, 'PingFang SC', 'Microsoft YaHei', sans-serif",
    mono: "'JetBrains Mono', ui-monospace, 'Cascadia Mono', monospace",
  },
  spacing: {
    sidebarWidth: 232,
    sidebarCollapsedWidth: 64,
    topbarHeight: 56,
    contentMax: 1440,
    pagePadding: 24,
  },
  rounded: {
    sm: 6,
    md: 8,
    lg: 12,
    pill: 9999,
  },
  animation: {
    easeStandard: "cubic-bezier(0.2, 0, 0, 1)",
    easeStandardArray: [0.2, 0, 0, 1] as const,
    durationFast: 150,
    durationBase: 200,
    durationSlow: 320,
    durationFastSec: 0.15,
    durationBaseSec: 0.2,
    durationSlowSec: 0.32,
    stagger: 40,
    staggerSec: 0.04,
    shimmerDuration: 2000,
    shimmerDurationSec: 2,
  },
} as const;

