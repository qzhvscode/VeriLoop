// Design System & Motion Preview Page
// Strictly DEV-only route (/__design). Excluded from production builds.

import React, { useState, useEffect } from "react";
import {
  Terminal,
  Cpu,
  Plus,
  Play,
  RotateCcw,
  Sliders,
  Gauge,
  Brain,
  ShieldCheck,
  Wrench,
  RefreshCw,
} from "lucide-react";
import { motion } from "motion/react";
import {
  StatusBadge,
  ThinkingText,
  ThinkingBlock,
  ProcessBlock,
  SummaryBar,
  NumberTicker,
} from "@/components/status";
import { VerdictBadge } from "@/components/common/VerdictBadge";
import { VerdictLegend } from "@/components/common/VerdictLegend";
import { EmptyState } from "@/components/common/EmptyState";
import { MethodBadge } from "@/components/test-design/MethodBadge";
import { TestCaseDetail } from "@/components/test-design/TestCaseDetail";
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

  // 动效演示与慢放控制
  const [animateKey, setAnimateKey] = useState(0);
  const [forceReducedMotion, setForceReducedMotion] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<1 | 0.5 | 0.25>(1);
  const [verdictAnimateKey, setVerdictAnimateKey] = useState(0);

  // 思考动效模拟器状态
  const [isSimulatingThinking, setIsSimulatingThinking] = useState(true);
  const [thinkingSeconds, setThinkingSeconds] = useState(3);
  const [thinkingStep, setThinkingStep] = useState(3);

  // 实时执行流程模拟器
  const [simulatedExecutionState, setSimulatedExecutionState] = useState<
    "idle" | "running" | "completed"
  >("idle");

  // 汇总条交互状态
  const [counts, setCounts] = useState<Record<VerdictCode, number>>({
    PASS: 18,
    FAIL: 3,
    ERROR: 1,
    BLOCKED: 1,
    INCONCLUSIVE: 0,
    SKIPPED: 2,
  });

  // 模拟思考计时器
  useEffect(() => {
    if (!isSimulatingThinking) return;

    const timer = setInterval(() => {
      setThinkingSeconds((prev) => {
        const next = prev + 1;
        if (next === 2) setThinkingStep(2);
        if (next === 4) setThinkingStep(3);
        if (next === 5) setThinkingStep(4);
        if (next >= 6) {
          setIsSimulatingThinking(false);
          return 6;
        }
        return next;
      });
    }, 1000 / speedMultiplier);

    return () => clearInterval(timer);
  }, [isSimulatingThinking, speedMultiplier]);

  const restartThinkingSimulation = () => {
    setThinkingSeconds(1);
    setThinkingStep(1);
    setIsSimulatingThinking(true);
  };

  const runExecutionSimulation = () => {
    setSimulatedExecutionState("running");
    setTimeout(() => {
      setSimulatedExecutionState("completed");
      addResult("FAIL");
    }, 1200 / speedMultiplier);
  };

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

  // 慢放时间缩放
  const baseDuration = (0.2 / speedMultiplier).toFixed(2);
  const slowDuration = (0.32 / speedMultiplier).toFixed(2);

  return (
    <div className="min-h-screen bg-canvas text-body font-sans pb-24">
      {/* 顶部专属控制条（开发预览、动效速度控制、减少动效、主题） */}
      <header className="sticky top-0 z-50 bg-amber-500/10 dark:bg-amber-500/15 border-b border-amber-500/30 backdrop-blur-md px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-amber-600 text-white">
            DEV ONLY
          </span>
          <span className="text-xs sm:text-sm font-medium text-amber-950 dark:text-amber-200">
            开发预览 · 示例数据 (DESIGN.md v1.4 古典衬线与暖色编辑风动效系统)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* 动效慢放控制 */}
          <div className="flex items-center gap-1 bg-surface-card border border-hairline rounded-md px-1.5 py-0.5">
            <Gauge className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
            <span className="text-muted text-[11px]">倍速:</span>
            {([
              { val: 1 as const, label: "1.0x" },
              { val: 0.5 as const, label: "0.5x 慢放" },
              { val: 0.25 as const, label: "0.25x 超慢" },
            ]).map((spd) => (
              <button
                key={spd.val}
                type="button"
                onClick={() => setSpeedMultiplier(spd.val)}
                className={`px-1.5 py-0.5 rounded text-[11px] font-mono transition-colors ${
                  speedMultiplier === spd.val
                    ? "bg-primary text-white font-semibold"
                    : "text-muted hover:text-ink"
                }`}
              >
                {spd.label}
              </button>
            ))}
          </div>

          {/* 强制减少动效切换 */}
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
            <span>减少动态效果: {forceReducedMotion ? "开启 (静态)" : "关闭 (流畅)"}</span>
          </button>

          {/* 主题切换 */}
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
        {/* ================= 0. 暖色编辑风大模型思考动效特写 ================= */}
        <section
          aria-labelledby="vl-thinking-heading"
          className="p-6 rounded-xl bg-surface border border-hairline shadow-sm space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
            <div>
              <div className="flex items-center gap-2">
                <Brain className="w-5 h-5 text-primary" aria-hidden="true" />
                <h2
                  id="vl-thinking-heading"
                  className="font-serif font-semibold text-lg text-ink"
                >
                  大模型推理思考动效 · Thinking Process
                </h2>
              </div>
              <p className="text-xs text-muted mt-1">
                高对比度光斑（Specular Text Shimmer）自左向右以 2s 周期扫过文字，配合呼吸微光指示灯与秒数递增；支持展开实时推理链。
              </p>
            </div>

            <button
              type="button"
              onClick={restartThinkingSimulation}
              className="px-3.5 py-1.5 rounded-md bg-primary hover:bg-primary-hover text-white text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>重新模拟 6 秒完整思考过程</span>
            </button>
          </div>

          {/* 实时交互的思考块 */}
          <div className="space-y-3">
            <div className="text-xs font-mono text-muted flex items-center justify-between">
              <span>实时交互组件实例（ThinkingBlock · 模拟状态：{isSimulatingThinking ? "思考中 (Thinking)" : "思考完成 (Completed)"}）：</span>
              <span className="font-semibold text-ink">
                已持续耗时: {thinkingSeconds}s
              </span>
            </div>

            <ThinkingBlock
              status={isSimulatingThinking ? "thinking" : "completed"}
              durationSeconds={thinkingSeconds}
              summary={
                isSimulatingThinking
                  ? `正在从需求文本中抽取业务约束 (${thinkingSeconds}s)...`
                  : `已深度思考 6 秒 · 识别出 3 条约束模型与 8 个等价类`
              }
              reducedMotion={forceReducedMotion}
              defaultExpanded={true}
            >
              <div className="space-y-1.5 font-mono text-xs text-muted">
                <div>[00:01] 接收需求文档: REQ-RFD-02 (开车前退票手续费梯次核算规则)...</div>
                {thinkingStep >= 2 && (
                  <div className="text-ink dark:text-gray-200">
                    [00:02] 解析前置约束: 开车前 48h 费率 5%，24h~48h 费率 10%，不足 24h 费率 20%。
                  </div>
                )}
                {thinkingStep >= 3 && (
                  <div className="text-ink dark:text-gray-200">
                    [00:04] 边界值推导: 锁定 DeltaTime = 48h00m / 47h59m / 24h00m / 23h59m 四处断言边界。
                  </div>
                )}
                {thinkingStep >= 4 && (
                  <div className="text-emerald-700 dark:text-emerald-400 font-semibold">
                    [00:05] 生成约束模型 JSON 与测试推导链闭环 (REQ-RFD-02 -&gt; dom.rfd.fee -&gt; TC-dom.rfd.fee-BVA-01)。
                  </div>
                )}
              </div>
            </ThinkingBlock>
          </div>

          {/* 两种微光模式对比（中性极简 vs 陶土色品牌强调） */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div className="p-4 rounded-lg bg-canvas border border-hairline space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink font-serif">
                  1. 经典极简微光（Monochrome Neutral）
                </span>
                <span className="text-[10px] font-mono text-muted">2s 循环</span>
              </div>
              <p className="text-xs text-muted">
                中性浅灰到高对比度高亮光斑自左向右平滑流动：
              </p>
              <div className="pt-1">
                <ThinkingText variant="default" reducedMotion={forceReducedMotion}>
                  正在生成四种经典黑盒测试用例矩阵...
                </ThinkingText>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-canvas border border-hairline space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink font-serif">
                  2. 陶土色品牌微光（Terracotta Accent）
                </span>
                <span className="text-[10px] font-mono text-muted">VeriLoop 专属</span>
              </div>
              <p className="text-xs text-muted">
                在文字中划过温暖的陶土暖色光带，突显 VeriLoop 编辑风基调：
              </p>
              <div className="pt-1">
                <ThinkingText variant="accent" reducedMotion={forceReducedMotion}>
                  正在向 TrainLab 靶场下发实时测试指令与断言...
                </ThinkingText>
              </div>
            </div>
          </div>
        </section>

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
                    <span>TC-dom.ord.id-ECP-01 (有效中国身份证)</span>
                    <span className="tabular-nums font-semibold">¥186.50</span>
                  </div>
                  <div className="flex justify-between">
                    <span>TC-dom.rfd.fee-BVA-01 (发车前 48h 退票费 5%)</span>
                    <span className="tabular-nums font-semibold">¥9.50</span>
                  </div>
                  <div className="flex justify-between">
                    <span>TC-dom.rfd.fee-BVA-02 (发车前 24h 退票费 10%)</span>
                    <span className="tabular-nums font-semibold">¥18.70</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================= 2. 状态表示组件展示 ================= */}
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
                  覆盖待执行、执行中（慢速脉动圆点）、已完成以及六类 Oracle 判定结论。
                </p>

                <div className="space-y-3">
                  <div>
                    <div className="text-[11px] font-mono text-muted mb-1.5">生命周期状态：</div>
                    <div className="flex flex-wrap gap-2">
                      <StatusBadge status="pending" />
                      <StatusBadge
                        status="running"
                        label="执行中 · TC-dom.rfd.fee-BVA-01"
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
                  title="大模型抽取约束 · 结构化推理引擎"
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
                  title="执行靶场测试用例 · TC-dom.rfd.fee-BVA-01"
                  icon={Terminal}
                  status="FAIL"
                >
                  <div className="space-y-1.5">
                    <div className="text-muted">// 断言失败证据：</div>
                    <div className="text-rose-700 dark:text-rose-400 font-semibold">
                      AssertionError: 预期退票手续费为 20% (¥37.30)，靶场实际返回 0% (¥0.00)
                    </div>
                    <div className="text-muted">REQ: REQ-RFD-02 (开车前不足24小时退款手续费率)</div>
                  </div>
                </ProcessBlock>
              </div>
            </div>

            {/* SummaryBar & NumberTicker */}
            <div className="p-5 rounded-lg bg-surface border border-hairline space-y-4 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-serif font-medium text-base text-ink mb-1">
                    SummaryBar & NumberTicker（动态汇总条与数字滚动）
                  </h3>
                  <p className="text-xs text-muted">
                    执行结果分段汇总条，宽度平滑过渡（{slowDuration}s ease-standard），支持动态增减与计数。
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => addResult("PASS")}
                    className="p-1.5 px-2.5 rounded border border-hairline hover:bg-surface-strong text-xs flex items-center gap-1"
                    title="添加一条 PASS"
                  >
                    <Plus className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    <span>+1 PASS</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => addResult("FAIL")}
                    className="p-1.5 px-2.5 rounded border border-hairline hover:bg-surface-strong text-xs flex items-center gap-1"
                    title="添加一条 FAIL"
                  >
                    <Plus className="w-3.5 h-3.5 text-rose-600" aria-hidden="true" />
                    <span>+1 FAIL</span>
                  </button>
                  <button
                    type="button"
                    onClick={resetCounts}
                    className="p-1.5 px-2.5 rounded border border-hairline hover:bg-surface-strong text-xs flex items-center gap-1"
                    title="重置计数"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
                    <span>重置</span>
                  </button>
                </div>
              </div>

              <div className="p-4 rounded bg-canvas border border-hairline space-y-4">
                <SummaryBar results={counts} />

                {/* 纵向机械数轮 Odometer 交互游乐场 */}
                <div className="pt-3 border-t border-hairline/60 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-serif font-semibold text-ink">
                      纵向机械数轮 · Kinetic Odometer Reel
                    </span>
                    <span className="text-[11px] text-muted font-mono">
                      单个数字独立垂直翻滚 · 缓动弹簧对齐
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3 rounded-lg bg-surface border border-hairline flex flex-col justify-between">
                      <span className="text-[11px] text-muted block mb-1">通过率滚动</span>
                      <div className="text-3xl font-serif font-bold text-emerald-700 dark:text-emerald-400">
                        <NumberTicker
                          value={
                            Object.values(counts).reduce((a, b) => a + b, 0) > 0
                              ? Math.round(
                                  (counts.PASS /
                                    Object.values(counts).reduce((a, b) => a + b, 0)) *
                                    100
                                )
                              : 0
                          }
                          suffix="%"
                        />
                      </div>
                      <span className="text-[10px] text-muted font-mono mt-1">自动计算百分比</span>
                    </div>

                    <div className="p-3 rounded-lg bg-surface border border-hairline flex flex-col justify-between">
                      <span className="text-[11px] text-muted block mb-1">执行总数滚动</span>
                      <div className="text-3xl font-serif font-bold text-ink">
                        <NumberTicker
                          value={Object.values(counts).reduce((a, b) => a + b, 0)}
                          suffix=" 条"
                        />
                      </div>
                      <span className="text-[10px] text-muted font-mono mt-1">点击上方 +1 查看动效</span>
                    </div>

                    <div className="p-3 rounded-lg bg-surface border border-hairline border-l-2 border-l-[#a1202d] dark:border-l-[#ff9b9b] flex flex-col justify-between">
                      <span className="text-[11px] text-muted block mb-1">业务缺陷拦截</span>
                      <div className="text-3xl font-serif font-bold text-rose-700 dark:text-rose-400">
                        <NumberTicker value={counts.FAIL} />
                      </div>
                      <span className="text-[10px] text-rose-600 dark:text-rose-400 font-mono mt-1">
                        仅断言失败 (FAIL)
                      </span>
                    </div>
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
                缓动 cubic-bezier(0.2, 0, 0, 1)，150/200/320ms 令牌；当前慢放倍率：{speedMultiplier}x。
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setAnimateKey((k) => k + 1);
                setVerdictAnimateKey((k) => k + 1);
              }}
              className="px-3.5 py-1.5 rounded-md bg-primary hover:bg-primary-hover text-white text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>重放卡片入场动效</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {/* 场景 1: 卡片与列表交错进入 */}
            <div className="p-5 rounded-lg bg-surface border border-hairline space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-serif font-medium text-sm text-ink">
                  1. 卡片与列表交错进入
                </span>
                <span className="text-[10px] font-mono text-muted">{slowDuration}s + 40ms</span>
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
                  { id: "TC-dom.ord.id-ECP-01", name: "有效身份证订票", status: "PASS" as const },
                  { id: "TC-dom.ord.id-ECP-02", name: "无效校验码拦截", status: "PASS" as const },
                  { id: "TC-dom.rfd.fee-BVA-01", name: "不足 24h 手续费计算", status: "FAIL" as const },
                  { id: "TC-sm.rfd.state-ST-01", name: "重复申请退票 409", status: "PASS" as const },
                ].map((item) => (
                  <motion.div
                    key={item.id}
                    variants={fadeInUpVariants}
                    transition={{
                      duration: Number(slowDuration),
                      ease: [0.2, 0, 0, 1],
                    }}
                    className="p-2.5 rounded bg-canvas border border-hairline flex items-center justify-between text-xs"
                  >
                    <span className="font-mono text-muted">{item.id}</span>
                    <span className="text-ink truncate max-w-[130px]">{item.name}</span>
                    <VerdictBadge code={item.status} size="sm" />
                  </motion.div>
                ))}
              </motion.div>
            </div>

            {/* 场景 2: 判定结论出现与 FAIL 竖条展开（带实时交互） */}
            <div className="p-5 rounded-lg bg-surface border border-hairline space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-serif font-medium text-sm text-ink">
                  2. 判定结论出现与 FAIL 竖条
                </span>
                <span className="text-[10px] font-mono text-muted">{baseDuration}s scale/scaleY</span>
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
                    transition={{
                      duration: Number(baseDuration),
                      ease: [0.2, 0, 0, 1],
                    }}
                    className="absolute left-0 top-0 bottom-0 w-1 bg-[#a1202d] dark:bg-[#ff9b9b]"
                  />
                  <div className="pl-2 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-mono text-[11px] text-muted block">
                        断言失败案例：
                      </span>
                      <span className="font-medium text-ink">TC-dom.rfd.fee-BVA-01 判定结果</span>
                    </div>
                    <motion.div
                      key={`verdict-${verdictAnimateKey}`}
                      variants={verdictBadgeEnterVariants}
                      initial={forceReducedMotion ? false : "hidden"}
                      animate="visible"
                      transition={{
                        duration: Number(baseDuration),
                        ease: [0.2, 0, 0, 1],
                      }}
                    >
                      <VerdictBadge code="FAIL" size="md" emphasis={true} />
                    </motion.div>
                  </div>
                </div>

                {/* 实时执行交互按钮 */}
                <div className="p-3 rounded bg-canvas border border-hairline flex items-center justify-between text-xs">
                  <div>
                    <span className="font-mono text-[11px] text-muted block">
                      实时执行模拟：
                    </span>
                    <span className="font-medium text-ink">
                      {simulatedExecutionState === "idle" && "就绪待触发"}
                      {simulatedExecutionState === "running" && "执行中 · 正在断言"}
                      {simulatedExecutionState === "completed" && "执行完毕 · 捕获缺陷"}
                    </span>
                  </div>
                  <div>
                    {simulatedExecutionState === "idle" && (
                      <button
                        type="button"
                        onClick={runExecutionSimulation}
                        className="px-2.5 py-1 rounded bg-surface hover:bg-surface-strong border border-hairline text-xs font-medium"
                      >
                        触发执行
                      </button>
                    )}
                    {simulatedExecutionState === "running" && (
                      <StatusBadge status="running" label="执行中..." pulse={!forceReducedMotion} />
                    )}
                    {simulatedExecutionState === "completed" && (
                      <motion.div
                        variants={verdictBadgeEnterVariants}
                        initial="hidden"
                        animate="visible"
                      >
                        <VerdictBadge code="FAIL" size="sm" emphasis={true} />
                      </motion.div>
                    )}
                  </div>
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
                  主操作按钮 (点击体验 98% 微按压)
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

        {/* ================= 5. 黑盒推导设计方法与用例透明展示 (T12.3) ================= */}
        <section aria-labelledby="test-design-heading" className="space-y-6">
          <div className="border-b border-hairline pb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                id="test-design-heading"
                className="text-xs uppercase tracking-wider text-muted font-mono font-semibold"
              >
                05. 黑盒推导方法与透明用例设计 · Test Design & Rationale (SPEC-002)
              </h2>
              <p className="text-xs text-muted mt-1">
                黑盒方法徽章（ECP天蓝、BVA靛蓝、DT琥珀、ST青绿）及确定性推导链条与 Oracle 预期断言面板。
              </p>
            </div>
            <span className="px-2.5 py-1 rounded text-xs font-mono bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
              开发预览样例，非 M1 输出
            </span>
          </div>

          <div className="p-4 rounded-xl bg-surface border border-hairline space-y-4">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-xs font-serif font-semibold text-ink">黑盒方法徽标规范:</span>
              <MethodBadge method="ECP" showLabel={true} />
              <MethodBadge method="BVA" showLabel={true} />
              <MethodBadge method="DT" showLabel={true} />
              <MethodBadge method="ST" showLabel={true} />
            </div>

            {/* 501 推导未实现空状态规范预览 */}
            <div className="rounded-lg border border-hairline bg-surface-card p-4 space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-hairline">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-primary" aria-hidden="true" />
                  <span className="text-xs font-mono text-ink">
                    目标受控基线: <strong>TL-B1</strong>
                  </span>
                </div>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface border border-hairline text-muted">
                  契约接口: POST /api/baselines/TL-B1/derivations (HTTP 501)
                </span>
              </div>
              <EmptyState
                icon={Wrench}
                title="推导算法尚未实现"
                description="后端 M1 测试设计引擎（等价类划分与边界值分析推导算法 SPEC-002）尚在实现中（接口返回 HTTP 501）。系统严格遵守工程真实性红线，绝不在页面中造假或展示伪造用例。"
                hint="规格参考: docs/spec/SPEC-002_M1等价类与边界值推导.md。待算法内核就绪后，点击上方「执行黑盒推导」按钮即可自动持久化并呈现全量透明用例。"
                action={
                  <button
                    type="button"
                    disabled
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md border border-hairline bg-surface text-ink text-xs font-semibold opacity-60"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>重试推导接口</span>
                  </button>
                }
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
              <div className="space-y-2">
                <div className="text-xs font-mono font-semibold text-ink flex items-center justify-between">
                  <span>等价类划分 (ECP) 示例用例 · 开发预览样例</span>
                  <span className="text-muted text-[11px]">REQ-RFD-01, REQ-RFD-02 / dom.refund_lead</span>
                </div>
                <TestCaseDetail
                  derivedCase={{
                    test_case: {
                      id: "TC-dom.refund_lead-ECP-02",
                      method: "ECP",
                      constraint: "dom.refund_lead",
                      requirements: ["REQ-RFD-01", "REQ-RFD-02"],
                      derivation: {
                        class: "lt24h",
                        valid: true,
                      },
                      derivation_key: "b907ccf26888",
                      inputs: {
                        "var.refund_lead": "720",
                      },
                      preconditions: [],
                      expected: "out.refund_rate20",
                      baseline: "TL-B1",
                    },
                    outcome: {
                      id: "out.refund_rate20",
                      kind: "accept",
                      http_status: null,
                      error_code: null,
                      assertions: [
                        {
                          target: "refund.fee",
                          op: "eq",
                          expr: "min(var.fare, max(2, round_to(var.fare * 0.20, 0.5, half_up)))",
                        },
                        {
                          target: "refund.amount",
                          op: "eq",
                          expr: "var.fare - min(var.fare, max(2, round_to(var.fare * 0.20, 0.5, half_up)))",
                        },
                        {
                          target: "ticket.status",
                          op: "eq",
                          expr: "'已退票'",
                        },
                        {
                          target: "seat.status",
                          op: "eq",
                          expr: "'可售'",
                        },
                      ],
                    },
                  }}
                />
              </div>

              <div className="space-y-2">
                <div className="text-xs font-mono font-semibold text-ink flex items-center justify-between">
                  <span>边界值分析 (BVA) 示例用例 · 开发预览样例</span>
                  <span className="text-muted text-[11px]">1440 边界点 -1 步长</span>
                </div>
                <TestCaseDetail
                  derivedCase={{
                    test_case: {
                      id: "TC-dom.refund_lead-BVA-04",
                      method: "BVA",
                      constraint: "dom.refund_lead",
                      requirements: ["REQ-RFD-01", "REQ-RFD-02"],
                      derivation: {
                        value: "1439",
                        sources: [
                          {
                            boundary: "1440",
                            offset: -1,
                          },
                        ],
                      },
                      derivation_key: "1088e6ce0b9e",
                      inputs: {
                        "var.refund_lead": "1439",
                      },
                      preconditions: [],
                      expected: "out.refund_rate20",
                      baseline: "TL-B1",
                    },
                    outcome: {
                      id: "out.refund_rate20",
                      kind: "accept",
                      http_status: null,
                      error_code: null,
                      assertions: [
                        {
                          target: "refund.fee",
                          op: "eq",
                          expr: "min(var.fare, max(2, round_to(var.fare * 0.20, 0.5, half_up)))",
                        },
                        {
                          target: "refund.amount",
                          op: "eq",
                          expr: "var.fare - min(var.fare, max(2, round_to(var.fare * 0.20, 0.5, half_up)))",
                        },
                        {
                          target: "ticket.status",
                          op: "eq",
                          expr: "'已退票'",
                        },
                        {
                          target: "seat.status",
                          op: "eq",
                          expr: "'可售'",
                        },
                      ],
                    },
                  }}
                />
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};

export default DesignPreviewPage;
