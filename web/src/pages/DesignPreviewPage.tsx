// Design System & Motion Preview Page
// Strictly DEV-only route (/__design). Excluded from production builds.

import React, { useState } from "react";
import {
  Terminal,
  Cpu,
  Plus,
  Play,
  RotateCcw,
  Sliders,
} from "lucide-react";
import { motion } from "motion/react";
import {
  StatusBadge,
  ThinkingText,
  ProcessBlock,
  SummaryBar,
  NumberTicker,
} from "@/components/status";
import { VerdictBadge } from "@/components/common/VerdictBadge";
import { VerdictLegend } from "@/components/common/VerdictLegend";
import {
  VERDICT_LIST,
  type VerdictCode,
} from "@/design-tokens/tokens";
import {
  fadeInUpVariants,
  staggerListVariants,
  failBarVariants,
  verdictBadgeEnterVariants,
} from "@/lib/motion";
import { useTheme } from "@/design-tokens/theme-context";

export const DesignPreviewPage: React.FC = () => {
  const { theme, setTheme, resolvedTheme } = useTheme();

  // 动效演示状态
  const [animateKey, setAnimateKey] = useState(0);
  const [forceReducedMotion, setForceReducedMotion] = useState(false);
  const [verdictAnimateKey, setVerdictAnimateKey] = useState(0);

  // 汇总条交互状态
  const [counts, setCounts] = useState<Record<VerdictCode, number>>({
    PASS: 18,
    FAIL: 3,
    ERROR: 1,
    BLOCKED: 1,
    INCONCLUSIVE: 0,
    SKIPPED: 2,
  });

  const addResult = (code: VerdictCode) => {
    setCounts((prev) => ({
      ...prev,
      [code]: prev[code] + 1,
    }));
  };

  const resetCounts = () => {
    setCounts({
      PASS: 18,
      FAIL: 3,
      ERROR: 1,
      BLOCKED: 1,
      INCONCLUSIVE: 0,
      SKIPPED: 2,
    });
  };

  return (
    <div className="min-h-screen bg-canvas text-body font-sans pb-20">
      {/* 顶部专属醒目标签（明确标注开发预览、示例数据） */}
      <header className="sticky top-0 z-50 bg-amber-500/10 dark:bg-amber-500/15 border-b border-amber-500/30 backdrop-blur-md px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-amber-600 text-white">
            DEV ONLY
          </span>
          <span className="text-xs sm:text-sm font-medium text-amber-950 dark:text-amber-200">
            开发预览 · 示例数据 (DESIGN.md v1.1 字体、状态表示与动效展示)
          </span>
        </div>
        <div className="flex items-center gap-3 text-xs">
          {/* 模拟减少动态效果开关 */}
          <button
            type="button"
            onClick={() => setForceReducedMotion((prev) => !prev)}
            className={`px-2.5 py-1 rounded-md border text-xs font-medium flex items-center gap-1.5 transition-colors ${
              forceReducedMotion
                ? "bg-primary text-white border-primary"
                : "bg-surface-card hover:bg-surface-strong border-hairline text-ink"
            }`}
            aria-pressed={forceReducedMotion}
            aria-label="强制切换减少动态效果模式"
          >
            <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
            <span>减少动态效果: {forceReducedMotion ? "已开启" : "已关闭"}</span>
          </button>

          <button
            type="button"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            className="px-2.5 py-1 rounded-md border border-hairline bg-surface-card hover:bg-surface-strong text-ink transition-colors"
            aria-label="切换浅色与深色主题"
          >
            主题: {theme === "system" ? `系统 (${resolvedTheme})` : theme}
          </button>
        </div>
      </header>

      <main className="max-w-content mx-auto px-6 pt-8 space-y-12">
        {/* ================= 1. 字体排印特写展示（方案 D 古典衬线与等宽） ================= */}
        <section aria-labelledby="typography-heading" className="space-y-4">
          <div className="border-b border-hairline pb-3">
            <h2
              id="typography-heading"
              className="text-xs uppercase tracking-wider text-muted font-mono font-semibold"
            >
              01. 字体排印规范 · Typography (方案 D 古典衬线混排)
            </h2>
            <p className="text-xs text-muted mt-1">
              标题英文采用 EB Garamond 500 (通过 size-adjust: 112% 放大)，中文采用思源宋体 500；代码与编号采用 JetBrains Mono 等宽。
            </p>
          </div>

          <div className="p-6 rounded-lg bg-surface border border-hairline space-y-6">
            <div>
              <div className="text-[11px] font-mono text-muted mb-1">
                主标题（h1 · 中英混排对比 · EB Garamond VL + 思源宋体 500）
              </div>
              <h1 className="font-serif font-medium text-2xl sm:text-3xl text-ink tracking-tight leading-snug">
                VeriLoop 自动化测试平台 — 需求驱动与全程可追溯 (v0.1.0)
              </h1>
            </div>

            <div>
              <div className="text-[11px] font-mono text-muted mb-1">
                区块标题（h2 · 需求编号与业务名称混排）
              </div>
              <h2 className="font-serif font-medium text-xl text-ink tracking-tight flex items-baseline gap-2 flex-wrap">
                <span className="font-mono text-base font-semibold text-primary">
                  REQ-ORD-01
                </span>
                <span>乘车人身份与手机号有效性约束模型评审</span>
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-hairline/60 text-xs">
              <div>
                <span className="text-muted block mb-1 font-mono">正文排版（Inter + 系统字体）：</span>
                <p className="text-body leading-relaxed">
                  VeriLoop 从需求基线中解析出字段取值范围与状态机转移条件，严格依据黑盒等价类与边界值方法推导测试用例。每条用例皆有确切推导链。
                </p>
              </div>
              <div>
                <span className="text-muted block mb-1 font-mono">编号与金额等宽对齐（JetBrains Mono tabular-nums）：</span>
                <div className="font-mono text-xs text-ink bg-canvas p-3 rounded border border-hairline space-y-1">
                  <div className="flex justify-between">
                    <span>TC-ORD-001 (有效中国身份证)</span>
                    <span className="tabular-nums font-semibold">¥186.50</span>
                  </div>
                  <div className="flex justify-between">
                    <span>TC-ORD-002 (发车前 48h 退票费 5%)</span>
                    <span className="tabular-nums font-semibold">¥9.50</span>
                  </div>
                  <div className="flex justify-between">
                    <span>TC-ORD-003 (发车前 24h 退票费 10%)</span>
                    <span className="tabular-nums font-semibold">¥18.70</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================= 2. 四个状态基础组件展示 ================= */}
        <section aria-labelledby="status-components-heading" className="space-y-4">
          <div className="border-b border-hairline pb-3">
            <h2
              id="status-components-heading"
              className="text-xs uppercase tracking-wider text-muted font-mono font-semibold"
            >
              02. 状态表示组件 · Status Components (DESIGN.md 第 10 节)
            </h2>
            <p className="text-xs text-muted mt-1">
              禁止 emoji 与 Unicode 符号图标；一律使用 lucide 线性图标加胶囊徽章；文案平实克制。
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* StatusBadge */}
            <div className="p-5 rounded-lg bg-surface border border-hairline flex flex-col justify-between gap-4">
              <div>
                <h3 className="font-serif font-medium text-base text-ink mb-2">
                  StatusBadge（胶囊徽章）
                </h3>
                <p className="text-xs text-muted mb-4">
                  覆盖待执行、执行中（脉动圆点）、已完成以及六类 Oracle 判定结论。
                </p>

                <div className="space-y-3">
                  <div>
                    <div className="text-[11px] font-mono text-muted mb-1.5">生命周期状态：</div>
                    <div className="flex flex-wrap gap-2">
                      <StatusBadge status="pending" />
                      <StatusBadge
                        status="running"
                        label="执行中 · TC-012"
                        pulse={!forceReducedMotion}
                      />
                      <StatusBadge status="completed" />
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] font-mono text-muted mb-1.5">六类判定结论代码：</div>
                    <div className="flex flex-wrap gap-2">
                      {VERDICT_LIST.map((v) => (
                        <StatusBadge key={v.code} status={v.code} />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* ThinkingText */}
            <div className="p-5 rounded-lg bg-surface border border-hairline flex flex-col justify-between gap-4">
              <div>
                <h3 className="font-serif font-medium text-base text-ink mb-2">
                  ThinkingText（大模型文字微光）
                </h3>
                <p className="text-xs text-muted mb-4">
                  文字微光光带从左至右缓慢扫过（2s 周期）。减少动态效果时停止动画，显示平实静态文本。
                </p>

                <div className="p-4 rounded bg-canvas border border-hairline space-y-3">
                  <div>
                    <span className="text-[11px] font-mono text-muted block mb-1">
                      大模型需求抽取中：
                    </span>
                    <ThinkingText reducedMotion={forceReducedMotion}>
                      正在从需求文本中抽取约束模型 (REQ-ORD-01)...
                    </ThinkingText>
                  </div>
                  <div className="pt-2 border-t border-hairline/60">
                    <span className="text-[11px] font-mono text-muted block mb-1">
                      测试用例推导中：
                    </span>
                    <ThinkingText reducedMotion={forceReducedMotion}>
                      正在依据边界值分析算法推导发车时间差边界用例...
                    </ThinkingText>
                  </div>
                </div>
              </div>

              <div className="text-[11px] text-muted">
                当前微光动画状态:{" "}
                <span className="font-mono font-semibold">
                  {forceReducedMotion ? "静态无动效 (Reduced)" : "2s 无限循环 (Active)"}
                </span>
              </div>
            </div>

            {/* ProcessBlock */}
            <div className="p-5 rounded-lg bg-surface border border-hairline space-y-4">
              <div>
                <h3 className="font-serif font-medium text-base text-ink mb-2">
                  ProcessBlock（可折叠过程块）
                </h3>
                <p className="text-xs text-muted mb-4">
                  用于展示大模型调用输入输出与测试执行步骤；展开区为证据面板样式。
                </p>
              </div>

              <div className="space-y-2.5">
                <ProcessBlock
                  title="大模型抽取约束 · Claude-3.5-Sonnet"
                  icon={Cpu}
                  status="completed"
                  statusLabel="已完成"
                  defaultExpanded={true}
                >
                  <div className="space-y-1.5">
                    <div className="text-muted">// 输入提示词片段与参数：</div>
                    <div className="text-ink">Prompt: REQ-ORD-01 乘车人身份约束</div>
                    <div className="text-emerald-700 dark:text-emerald-400">
                      结构化提取成功: 3 条边界范围、2 处必填约束
                    </div>
                  </div>
                </ProcessBlock>

                <ProcessBlock
                  title="执行靶场测试用例 · TC-ORD-008"
                  icon={Terminal}
                  status="FAIL"
                >
                  <div className="space-y-1.5">
                    <div className="text-muted">// 断言失败证据：</div>
                    <div className="text-rose-700 dark:text-rose-400 font-semibold">
                      AssertionError: 预期退票手续费为 20% (¥37.30)，靶场实际返回 0% (¥0.00)
                    </div>
                    <div className="text-muted">REQ: REQ-RFD-03 (开车前不足24小时退款手续费率)</div>
                  </div>
                </ProcessBlock>
              </div>
            </div>

            {/* SummaryBar & NumberTicker */}
            <div className="p-5 rounded-lg bg-surface border border-hairline space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-serif font-medium text-base text-ink mb-1">
                    SummaryBar & NumberTicker
                  </h3>
                  <p className="text-xs text-muted">
                    执行结果分段汇总条与首次加载计数动效。
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => addResult("PASS")}
                    className="p-1.5 rounded border border-hairline hover:bg-surface-strong text-xs flex items-center gap-1"
                    title="添加一条 PASS"
                  >
                    <Plus className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                    <span>PASS</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => addResult("FAIL")}
                    className="p-1.5 rounded border border-hairline hover:bg-surface-strong text-xs flex items-center gap-1"
                    title="添加一条 FAIL"
                  >
                    <Plus className="w-3 h-3 text-rose-600" aria-hidden="true" />
                    <span>FAIL</span>
                  </button>
                  <button
                    type="button"
                    onClick={resetCounts}
                    className="p-1.5 rounded border border-hairline hover:bg-surface-strong text-xs"
                    title="重置计数"
                  >
                    <RotateCcw className="w-3 h-3 text-muted" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="p-4 rounded bg-canvas border border-hairline space-y-4">
                <SummaryBar results={counts} />

                <div className="pt-3 border-t border-hairline/60 grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded bg-surface border border-hairline">
                    <span className="text-[11px] text-muted block mb-0.5">需求覆盖率</span>
                    <span className="text-lg font-serif font-bold text-ink flex items-center justify-center">
                      <NumberTicker value={100} />
                      <span>%</span>
                    </span>
                  </div>
                  <div className="p-2 rounded bg-surface border border-hairline">
                    <span className="text-[11px] text-muted block mb-0.5">执行用例总数</span>
                    <span className="text-lg font-serif font-bold text-ink flex items-center justify-center">
                      <NumberTicker
                        value={Object.values(counts).reduce((a, b) => a + b, 0)}
                      />
                    </span>
                  </div>
                  <div className="p-2 rounded bg-surface border border-hairline">
                    <span className="text-[11px] text-muted block mb-0.5">检出业务缺陷</span>
                    <span className="text-lg font-serif font-bold text-rose-700 dark:text-rose-400 flex items-center justify-center">
                      <NumberTicker value={counts.FAIL} />
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================= 3. 动效场景演示（DESIGN.md 11.4 节） ================= */}
        <section aria-labelledby="motion-scenarios-heading" className="space-y-4">
          <div className="border-b border-hairline pb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2
                id="motion-scenarios-heading"
                className="text-xs uppercase tracking-wider text-muted font-mono font-semibold"
              >
                03. 动效场景演示 · Motion Scenarios (DESIGN.md 第 11 节)
              </h2>
              <p className="text-xs text-muted mt-1">
                缓动 cubic-bezier(0.2, 0, 0, 1)，150/200/320ms 令牌；减速曲线、不回弹、不闪光。
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setAnimateKey((k) => k + 1);
                setVerdictAnimateKey((k) => k + 1);
              }}
              className="px-3 py-1.5 rounded-md bg-primary hover:bg-primary-hover text-white text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>重放全部演示动效</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {/* 场景 1: 卡片与列表交错进入 */}
            <div className="p-5 rounded-lg bg-surface border border-hairline space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-serif font-medium text-sm text-ink">
                  1. 卡片与列表进入
                </span>
                <span className="text-[10px] font-mono text-muted">320ms + 40ms stagger</span>
              </div>
              <p className="text-xs text-muted">
                淡入并从上方 6px 平缓滑入，前 4 项以 40ms 间隔依次展现。
              </p>

              <motion.div
                key={`stagger-${animateKey}`}
                variants={staggerListVariants}
                initial={forceReducedMotion ? false : "hidden"}
                animate="visible"
                className="space-y-2 pt-2"
              >
                {[
                  { id: "TC-001", name: "有效身份证订票", status: "PASS" as const },
                  { id: "TC-002", name: "无效校验码退票拦截", status: "PASS" as const },
                  { id: "TC-003", name: "发车前不足 24h 手续费计算", status: "FAIL" as const },
                  { id: "TC-004", name: "重复申请退票 409", status: "PASS" as const },
                ].map((item) => (
                  <motion.div
                    key={item.id}
                    variants={fadeInUpVariants}
                    className="p-2.5 rounded bg-canvas border border-hairline flex items-center justify-between text-xs"
                  >
                    <span className="font-mono text-muted">{item.id}</span>
                    <span className="text-ink truncate max-w-[130px]">{item.name}</span>
                    <VerdictBadge code={item.status} size="sm" />
                  </motion.div>
                ))}
              </motion.div>
            </div>

            {/* 场景 2: 判定结论出现与 FAIL 竖条展开 */}
            <div className="p-5 rounded-lg bg-surface border border-hairline space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-serif font-medium text-sm text-ink">
                  2. 判定结论出现与 FAIL 竖条
                </span>
                <span className="text-[10px] font-mono text-muted">200ms scale/scaleY</span>
              </div>
              <p className="text-xs text-muted">
                徽章 96% 缩放到 100% 淡入；业务缺陷 FAIL 行左侧 4px 实色竖条自上向下展开。
              </p>

              <div className="space-y-3 pt-2">
                <div
                  key={`fail-card-${animateKey}`}
                  className="relative p-3 rounded bg-canvas border border-hairline overflow-hidden"
                >
                  {/* FAIL 4px 实色竖条动效 */}
                  <motion.div
                    variants={failBarVariants}
                    initial={forceReducedMotion ? false : "hidden"}
                    animate="visible"
                    className="absolute left-0 top-0 bottom-0 w-1 bg-[#a1202d] dark:bg-[#ff9b9b]"
                  />
                  <div className="pl-2 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-mono text-[11px] text-muted block">
                        用例断言结论：
                      </span>
                      <span className="font-medium text-ink">TC-RFD-003 判定结果</span>
                    </div>
                    <motion.div
                      key={`verdict-${verdictAnimateKey}`}
                      variants={verdictBadgeEnterVariants}
                      initial={forceReducedMotion ? false : "hidden"}
                      animate="visible"
                    >
                      <VerdictBadge code="FAIL" size="md" emphasis={true} />
                    </motion.div>
                  </div>
                </div>

                <div className="p-3 rounded bg-canvas border border-hairline flex items-center justify-between text-xs">
                  <div>
                    <span className="font-mono text-[11px] text-muted block">
                      通过用例示例：
                    </span>
                    <span className="font-medium text-ink">TC-ORD-001 判定结果</span>
                  </div>
                  <motion.div
                    key={`pass-${verdictAnimateKey}`}
                    variants={verdictBadgeEnterVariants}
                    initial={forceReducedMotion ? false : "hidden"}
                    animate="visible"
                  >
                    <VerdictBadge code="PASS" size="md" />
                  </motion.div>
                </div>
              </div>
            </div>

            {/* 场景 3: 按钮按下缩放与悬停反馈 */}
            <div className="p-5 rounded-lg bg-surface border border-hairline space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-serif font-medium text-sm text-ink">
                  3. 按钮交互反馈
                </span>
                <span className="text-[10px] font-mono text-muted">150ms 缩放 98%</span>
              </div>
              <p className="text-xs text-muted">
                主按钮按下时微缩放到 98%，平稳过渡，不回弹，焦点环规范。
              </p>

              <div className="space-y-3 pt-2">
                <motion.button
                  whileTap={forceReducedMotion ? undefined : { scale: 0.98 }}
                  transition={{ duration: 0.15, ease: [0.2, 0, 0, 1] }}
                  className="w-full py-2 px-4 rounded-md bg-primary hover:bg-primary-hover text-white text-xs font-medium shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                >
                  主操作按钮 (Primary Button)
                </motion.button>

                <motion.button
                  whileTap={forceReducedMotion ? undefined : { scale: 0.98 }}
                  transition={{ duration: 0.15, ease: [0.2, 0, 0, 1] }}
                  className="w-full py-2 px-4 rounded-md bg-surface-card hover:bg-surface-strong border border-hairline text-ink text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                >
                  次要操作按钮 (Secondary Button)
                </motion.button>
              </div>
            </div>
          </div>
        </section>

        {/* ================= 4. 六类判定结论图例（产品级） ================= */}
        <section aria-labelledby="verdict-legend-heading" className="space-y-4">
          <div className="border-b border-hairline pb-3">
            <h2
              id="verdict-legend-heading"
              className="text-xs uppercase tracking-wider text-muted font-mono font-semibold"
            >
              04. Oracle 判定系统基线 · Verdict System (ADR-005)
            </h2>
            <p className="text-xs text-muted mt-1">
              按复审意见已从产品界面移除对比度数值，保持整洁专业。
            </p>
          </div>
          <VerdictLegend variant="card" />
        </section>
      </main>
    </div>
  );
};

export default DesignPreviewPage;
