// Overview Page (项目概览)
// Refactored to Claude / Anthropic Executive Quality Bento Standard

import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertOctagon,
  FileSpreadsheet,
  CheckCircle2,
  Layers,
  ArrowRight,
  Terminal,
  Play,
  Activity,
  ShieldCheck,
} from "lucide-react";
import { motion } from "motion/react";
import { PageHeader } from "@/components/common/PageHeader";
import { VerdictLegend } from "@/components/common/VerdictLegend";
import {
  ThinkingBlock,
  ProcessBlock,
  SummaryBar,
  NumberTicker,
  ThinkingText,
} from "@/components/status";
import { type VerdictCode } from "@/design-tokens/tokens";
import { fadeInUpVariants, staggerListVariants } from "@/lib/motion";

export const OverviewPage: React.FC = () => {
  const [counts] = useState<Record<VerdictCode, number>>({
    PASS: 20,
    FAIL: 2,
    ERROR: 1,
    BLOCKED: 1,
    INCONCLUSIVE: 0,
    SKIPPED: 0,
  });

  const [isSimulating, setIsSimulating] = useState(false);

  const handleStartSimulate = () => {
    setIsSimulating(true);
    setTimeout(() => {
      setIsSimulating(false);
    }, 3500);
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="项目概览"
        description="VeriLoop 需求驱动与全程可追溯自动化测试平台。监控需求覆盖、Oracle 六类判定结果与靶场回归流水。"
        tag="Dashboard · v0.1.0"
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleStartSimulate}
              disabled={isSimulating}
              aria-label="启动自动化测试执行"
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-primary hover:bg-primary-hover text-white text-xs font-medium shadow-sm transition-all active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring disabled:opacity-60"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isSimulating ? "回归执行中..." : "启动自动化执行"}</span>
            </button>
            <Link
              to="/execution"
              aria-label="前往靶场执行台"
              className="inline-flex items-center gap-1 h-9 px-3 rounded-md border border-hairline bg-surface text-ink text-xs font-medium hover:bg-surface-strong transition-all"
            >
              <span>靶场执行台</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        }
      />

      {/* 陶土色品牌微光常驻看板 (Terracotta Accent Shimmer) */}
      <div className="p-3.5 px-4 rounded-xl border border-hairline bg-surface-card flex flex-wrap items-center justify-between gap-3 text-xs shadow-2xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-primary shrink-0 claude-thinking-dot" aria-hidden="true" />
          <ThinkingText variant="accent" className="font-serif text-xs sm:text-sm">
            {isSimulating
              ? "正在向 TrainLab 靶场下发实时回归测试指令并依据 ADR-005 契约判定中..."
              : "VeriLoop 闭环引擎常驻运行中 · 陶土色品牌微光实时守护 14 条核心规则与 ADR-005 契约"}
          </ThinkingText>
        </div>
        <div className="flex items-center gap-2 text-muted font-mono text-[11px] shrink-0">
          <span className="hidden sm:inline">被测靶场: TrainLab (:8100)</span>
          <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-semibold">
            时钟受控
          </span>
        </div>
      </div>

      {/* 高阶质量决策中枢 (Executive Bento Grid：告别单调数字平铺) */}
      <motion.div
        variants={staggerListVariants}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-1 lg:grid-cols-12 gap-5"
      >
        {/* 左侧主面板 (占 7 列)：测试执行总览与质量判定全景卡 */}
        <motion.div
          variants={fadeInUpVariants}
          className="lg:col-span-7 p-6 rounded-xl border border-hairline bg-surface-card flex flex-col justify-between space-y-6 shadow-xs"
        >
          {/* 头部：标题与状态 */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-hairline">
            <div>
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-primary" aria-hidden="true" />
                <h2 className="font-serif font-semibold text-base text-ink">
                  测试执行总览与质量判定全景
                </h2>
              </div>
              <p className="text-xs text-muted mt-1 leading-relaxed">
                严格依据 ADR-005 契约判定 · 隔离环境异常，仅断言失败计为业务缺陷
              </p>
            </div>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface border border-hairline text-muted">
              回归流水 #20261029-03
            </span>
          </div>

          {/* 核心双指标视窗：大号纵向滚动数字 + 状态指示 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* 通过率主控指标 */}
            <div className="p-4 rounded-lg bg-surface border border-hairline flex flex-col justify-between">
              <span className="text-xs text-muted font-sans">
                用例执行通过率 (PASS)
              </span>
              <div className="flex items-baseline gap-1 my-2">
                <span className="text-4xl font-serif font-bold text-emerald-700 dark:text-emerald-400">
                  <NumberTicker value={83} suffix="%" />
                </span>
                <span className="text-xs font-mono text-muted">
                  (20 / 24 达成)
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-[#2e7346] dark:text-[#86d19f]">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>核心业务链路均在基线约束内正常运转</span>
              </div>
            </div>

            {/* 业务缺陷拦截看板 */}
            <div className="p-4 rounded-lg bg-rose-500/5 border border-rose-500/20 border-l-[4px] border-l-[#a1202d] dark:border-l-[#ff9b9b] flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs">
                <span className="text-rose-700 dark:text-rose-400 font-semibold font-sans">
                  业务缺陷拦截 (FAIL)
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-rose-500/10 text-rose-700 dark:text-rose-400 font-semibold">
                  命中靶场预埋
                </span>
              </div>
              <div className="flex items-baseline gap-1 my-2">
                <span className="text-4xl font-serif font-bold text-rose-700 dark:text-rose-400">
                  <NumberTicker value={counts.FAIL} />
                </span>
                <span className="text-xs font-sans text-muted">处缺陷被捕获</span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-rose-700 dark:text-rose-400">
                <AlertOctagon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>命中 F-01 与 F-02，已隔离 1 处环境故障</span>
              </div>
            </div>
          </div>

          {/* 高阶分段判定汇总条与胶囊集群 */}
          <div className="pt-2">
            <SummaryBar results={counts} total={24} />
          </div>

          {/* 底部跳转操作 */}
          <div className="pt-2 border-t border-hairline flex items-center justify-between text-xs">
            <span className="text-muted font-mono text-[11px]">
              被测靶场: TrainLab (:8100) · 时钟受控
            </span>
            <Link
              to="/execution"
              className="text-primary hover:text-primary-hover font-medium inline-flex items-center gap-1 transition-colors"
            >
              <span>进入靶场同屏联动执行与故障注入</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </motion.div>

        {/* 右侧两块专项度量卡片 (占 5 列)：需求规则矩阵 + 黑盒方法效能 */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {/* 卡片 1：需求规则锁定基线 */}
          <motion.div
            variants={fadeInUpVariants}
            className="p-5 rounded-xl border border-hairline bg-surface-card flex flex-col justify-between flex-1 shadow-xs"
          >
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-hairline">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-primary" aria-hidden="true" />
                  <h3 className="font-serif font-semibold text-sm text-ink">
                    需求规则锁定基线 (100% 覆盖)
                  </h3>
                </div>
                <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400">
                  14 / 14 闭环
                </span>
              </div>

              <div className="mt-3.5 space-y-2.5">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-muted">客票预订规则 (REQ-ORD-01~08)</span>
                    <span className="font-mono text-ink">8 / 8 (100%)</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-surface-strong overflow-hidden">
                    <div className="w-full h-full bg-primary rounded-full" />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-muted">退票核收规则 (REQ-RFD-01~06)</span>
                    <span className="font-mono text-ink">6 / 6 (100%)</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-surface-strong overflow-hidden">
                    <div className="w-full h-full bg-primary rounded-full" />
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-hairline flex items-center justify-between text-[11px] text-muted">
              <span>基线版本: v1.3 (已人工锁定)</span>
              <Link
                to="/requirements"
                className="text-primary hover:underline flex items-center gap-0.5"
              >
                <span>基线评审</span>
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </Link>
            </div>
          </motion.div>

          {/* 卡片 2：四大黑盒方法学确定性推导套件 */}
          <motion.div
            variants={fadeInUpVariants}
            className="p-5 rounded-xl border border-hairline bg-surface-card flex flex-col justify-between flex-1 shadow-xs"
          >
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-hairline">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-primary" aria-hidden="true" />
                  <h3 className="font-serif font-semibold text-sm text-ink">
                    确定性黑盒推导用例套件
                  </h3>
                </div>
                <span className="text-xs font-mono font-bold text-ink">
                  24 条用例
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 mt-3 text-xs font-mono">
                <div className="p-2 rounded bg-surface border border-hairline">
                  <div className="text-[11px] text-muted font-sans">等价类划分 (EP)</div>
                  <div className="text-ink font-semibold mt-0.5">8 条 (33%)</div>
                </div>
                <div className="p-2 rounded bg-surface border border-hairline">
                  <div className="text-[11px] text-muted font-sans">边界值分析 (BVA)</div>
                  <div className="text-ink font-semibold mt-0.5">10 条 (42%)</div>
                </div>
                <div className="p-2 rounded bg-surface border border-hairline">
                  <div className="text-[11px] text-muted font-sans">判定表驱动 (DT)</div>
                  <div className="text-ink font-semibold mt-0.5">4 条 (17%)</div>
                </div>
                <div className="p-2 rounded bg-surface border border-hairline">
                  <div className="text-[11px] text-muted font-sans">状态转换测试 (ST)</div>
                  <div className="text-ink font-semibold mt-0.5">2 条 (8%)</div>
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-hairline flex items-center justify-between text-[11px] text-muted">
              <span>杜绝大模型随机猜想 · 形式化推导</span>
              <Link
                to="/test-design"
                className="text-primary hover:underline flex items-center gap-0.5"
              >
                <span>推导链图谱</span>
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </Link>
            </div>
          </motion.div>
        </div>
      </motion.div>

      {/* Claude 风格大模型思考与推导链状态卡 */}
      <section aria-labelledby="overview-ai-status">
        <div className="flex items-center justify-between mb-3">
          <h2 id="overview-ai-status" className="font-serif font-medium text-base text-ink">
            大模型协作与需求闭环状态
          </h2>
          <span className="text-xs text-muted font-mono">
            基线模型: Claude-3.5-Sonnet (v1.3)
          </span>
        </div>

        <ThinkingBlock
          status={isSimulating ? "thinking" : "completed"}
          durationSeconds={isSimulating ? 2 : 5}
          title="VeriLoop 自动化闭环引擎"
          summary={
            isSimulating
              ? "正在实时遍历追溯拓扑并向 TrainLab 发送回归断言..."
              : "已深度思考 5 秒 · 需求基线锁定与四种黑盒推导链已就绪"
          }
          variant="accent"
          showShimmer={true}
          defaultExpanded={true}
        >
          <div className="space-y-1 font-mono text-xs">
            <div>[需求抽取] 已结构化抽取 14 条核心规则 (REQ-ORD-01~08, REQ-RFD-01~06)</div>
            <div>[人工基线] 约束模型已通过人工评审锁定，作为后续用例推导的唯一 Oracle 依据</div>
            <div>[用例推导] 等价类 (8) · 边界值 (10) · 判定表 (4) · 状态转换 (2) 均已建立精确推导链</div>
            <div className="text-emerald-700 dark:text-emerald-400 font-semibold">
              [靶场回归] TrainLab 靶场对接就绪 (:8100)，时钟与已知故障开关状态受控。
            </div>
          </div>
        </ThinkingBlock>
      </section>

      {/* 最近执行步骤与判定证据 */}
      <section aria-labelledby="overview-recent-heading" className="space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-hairline">
          <h2 id="overview-recent-heading" className="font-serif font-medium text-base text-ink">
            最近执行步骤与判定证据
          </h2>
          <span className="text-xs text-muted font-mono">按时间倒序</span>
        </div>

        <div className="space-y-2.5">
          {/* 重点展示断言失败项 */}
          <ProcessBlock
            title="用例 TC-RFD-003 · 发车前不足24小时退票手续费率核验"
            icon={Terminal}
            status="FAIL"
            defaultExpanded={true}
          >
            <div className="space-y-2 font-mono text-xs">
              <div className="text-muted leading-relaxed">
                // 断言失败详情：
              </div>
              <div className="text-rose-700 dark:text-rose-400 font-semibold leading-relaxed">
                AssertionError: 预期退票手续费率 20% (¥37.30)，被测系统 TrainLab 实际返回 0% (¥0.00)
              </div>
              <div className="text-muted text-[11px] pt-1">
                推导源: REQ-RFD-03 → 约束 CN-014 → 边界值分析 (DeltaTime = 23h59m)
              </div>
            </div>
          </ProcessBlock>

          <ProcessBlock
            title="用例 TC-ORD-001 · 有效二代身份证正常购票流程"
            icon={Terminal}
            status="PASS"
            defaultExpanded={false}
          >
            <div className="font-mono text-xs text-muted">
              HTTP POST /api/tickets/book 返回 200 OK · 余票扣减符合预期，断言通过。
            </div>
          </ProcessBlock>
        </div>
      </section>

      {/* 底部六类判定图例速查卡 */}
      <section aria-labelledby="verdict-legend-heading" className="p-5 rounded-xl border border-hairline bg-surface-card space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-primary" aria-hidden="true" />
          <h2 id="verdict-legend-heading" className="font-serif font-medium text-sm text-ink">
            ADR-005 六类判定标准速查
          </h2>
        </div>
        <VerdictLegend />
      </section>
    </div>
  );
};
