// Motion Infrastructure & Animation Variants
// Strictly adhering to web/DESIGN.md Section 11

import type { Transition, Variants } from "motion/react";
import { DESIGN_TOKENS } from "@/design-tokens/tokens";

export const EASE_STANDARD = [0.2, 0, 0, 1] as const;

export const TRANSITION_FAST: Transition = {
  duration: DESIGN_TOKENS.animation.durationFastSec,
  ease: EASE_STANDARD,
};

export const TRANSITION_BASE: Transition = {
  duration: DESIGN_TOKENS.animation.durationBaseSec,
  ease: EASE_STANDARD,
};

export const TRANSITION_SLOW: Transition = {
  duration: DESIGN_TOKENS.animation.durationSlowSec,
  ease: EASE_STANDARD,
};

/**
 * 页面切换、卡片与列表进入动效（DESIGN.md 11.4 节）：
 * 淡入 + 上移 6px，平稳先快后慢减速曲线，不回弹、不过冲
 */
export const fadeInUpVariants: Variants = {
  hidden: { opacity: 0, y: 6 },
  visible: {
    opacity: 1,
    y: 0,
    transition: TRANSITION_SLOW,
  },
  exit: {
    opacity: 0,
    y: -4,
    transition: TRANSITION_BASE,
  },
};

/**
 * 列表逐项进入交错容器（DESIGN.md 11.2 & 11.4 节）：
 * 40ms stagger 间隔，平滑依次展现
 */
export const staggerListVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: DESIGN_TOKENS.animation.staggerSec,
      delayChildren: 0.02,
    },
  },
};

/**
 * 判定结论徽章出现动效（DESIGN.md 11.4 节）：
 * 徽章从 96% 缩放至 100% 并淡入
 */
export const verdictBadgeEnterVariants: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: TRANSITION_BASE,
  },
};

/**
 * 业务缺陷 (FAIL) 左侧竖条自顶向下展开动效（DESIGN.md 11.4 节）
 */
export const failBarVariants: Variants = {
  hidden: { scaleY: 0, originY: 0 },
  visible: {
    scaleY: 1,
    originY: 0,
    transition: TRANSITION_BASE,
  },
};
