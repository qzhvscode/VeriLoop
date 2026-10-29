// Overview Page (项目概览)
// Refactored to Claude / Anthropic Editorial Standard

import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertOctagon,
  FileSpreadsheet,
  CheckCircle2,
  Layers,
  ArrowRight,
  Terminal,
  Cpu,
  Play,
} from "lucide-react";
import { motion } from "motion/react";
import { PageHeader } from "@/components/common/PageHeader";
import { VerdictLegend } from "@/components/common/VerdictLegend";
import {
  ThinkingBlock,
  ProcessBlock,
  SummaryBar,
  NumberTicker,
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

  return (
    <div className="space-y-8">
      <PageHeader
        title="项目概览"
        description="VeriLoop 需求驱动与全程可追溯自动化测试平台。监控需求覆盖、Oracle 六类判定结果与靶场回归流水。"
        tag="Dashboard · v0.1.0"
        actions={
          <div className="flex items-center gap-2">
            <Link
              to="/execution"
              aria-label="启动自动化测试执行"
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-primary hover:bg-primary-hover text-white text-xs font-medium shadow-sm transition-all active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>启动自动化执行</span>
            </Link>
          </div>
        }
      />

      {/* 核心指标卡片（Claude 编辑风卡片，带 NumberTicker 滚动动效） */}
      <motion.div
        variants={staggerListVariants}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        {/* 1. 业务缺陷 (FAIL) - 永远排在首位，带 4px 强化竖条 */}
        <motion.div
          variants={fadeInUpVariants}
          className="p-5 rounded-xl border border-hairline bg-surface-card border-l-[4px] border-l-[#a1202d] dark:border-l-[#ff9b9b] flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-muted text-xs mb-2">
            <span className="font-serif font-medium text-sm text-ink">业务缺陷 (FAIL)</span>
            <AlertOctagon className="w-4 h-4 text-[#a1202d] dark:text-[#ff9b9b]" aria-hidden="true" />
          </div>
          <div className="text-3xl font-serif font-bold text-rose-700 dark:text-rose-400 tabular-nums">
            <NumberTicker value={counts.FAIL} />
          </div>
          <p className="text-[11px] text-muted mt-2 leading-relaxed">
            仅断言失败计为业务缺陷（ADR-005）
          </p>
        </motion.div>

        {/* 2. 需求覆盖率 */}
        <motion.div
          variants={fadeInUpVariants}
          className="p-5 rounded-xl border border-hairline bg-surface-card flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-muted text-xs mb-2">
            <span className="font-serif font-medium text-sm text-ink">需求覆盖率</span>
            <FileSpreadsheet className="w-4 h-4 text-primary" aria-hidden="true" />
          </div>
          <div className="text-3xl font-serif font-bold text-ink tabular-nums flex items-baseline">
            <NumberTicker value={100} />
            <span className="text-lg font-serif text-muted ml-0.5">%</span>
          </div>
          <p className="text-[11px] text-muted mt-2 leading-relaxed">
            覆盖 14 条核心规则（基线 v1.3）
          </p>
        </motion.div>

        {/* 3. 执行通过率 */}
        <motion.div
          variants={fadeInUpVariants}
          className="p-5 rounded-xl border border-hairline bg-surface-card flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-muted text-xs mb-2">
            <span className="font-serif font-medium text-sm text-ink">执行通过率 (PASS)</span>
            <CheckCircle2 className="w-4 h-4 text-[#2e7346] dark:text-[#86d19f]" aria-hidden="true" />
          </div>
          <div className="text-3xl font-serif font-bold text-emerald-700 dark:text-emerald-400 tabular-nums flex items-baseline">
            <NumberTicker value={83} />
            <span className="text-lg font-serif text-muted ml-0.5">%</span>
          </div>
          <p className="text-[11px] text-muted mt-2 leading-relaxed">
            最近一次回归测试运行统计
          </p>
        </motion.div>

        {/* 4. 推导用例总数 */}
        <motion.div
          variants={fadeInUpVariants}
          className="p-5 rounded-xl border border-hairline bg-surface-card flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-muted text-xs mb-2">
            <span className="font-serif font-medium text-sm text-ink">黑盒推导用例</span>
            <Layers className="w-4 h-4 text-muted" aria-hidden="true" />
          </div>
          <div className="text-3xl font-serif font-bold text-ink tabular-nums">
            <NumberTicker value={24} />
          </div>
          <p className="text-[11px] text-muted mt-2 leading-relaxed">
            四种经典算法闭环生成
          </p>
        </motion.div>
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
          status="completed"
          durationSeconds={5}
          title="VeriLoop 自动化闭环引擎"
          summary="已深度思考 5 秒 · 需求基线锁定与四种黑盒推导链已就绪"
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

      {/* Oracle 判定汇总条 */}
      <section aria-labelledby="overview-summary-heading" className="p-5 rounded-xl border border-hairline bg-surface-card space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-hairline">
          <div>
            <h2 id="overview-summary-heading" className="font-serif font-medium text-base text-ink">
              最新测试运行判定分布
            </h2>
            <p className="text-xs text-muted mt-0.5">
              严格区分业务缺陷与环境故障；仅断言失败计入 FAIL
            </p>
          </div>
          <Link
            to="/execution"
            className="text-xs text-primary hover:underline font-medium inline-flex items-center gap-1"
          >
            <span>查看完整执行详情</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>

        <SummaryBar results={counts} />
      </section>

      {/* 最近执行过程列表（ProcessBlock 结构展示） */}
      <section aria-labelledby="overview-recent-runs" className="space-y-4">
        <div className="flex items-center justify-between pb-2">
          <h2 id="overview-recent-runs" className="font-serif font-medium text-base text-ink">
            最近执行步骤与判定证据
          </h2>
          <span className="text-xs text-muted font-mono">按时间倒序</span>
        </div>

        <div className="space-y-3">
          <ProcessBlock
            title="用例 TC-RFD-003 · 发车前不足24小时退票手续费率核验"
            icon={Terminal}
            status="FAIL"
            defaultExpanded={true}
          >
            <div className="space-y-1.5 font-mono text-xs">
              <div className="text-muted">// 断言失败详情：</div>
              <div className="text-rose-700 dark:text-rose-400 font-semibold">
                AssertionError: 预期退款手续费率 20% (¥37.30)，被测系统 TrainLab 实际返回 0% (¥0.00)
              </div>
              <div className="text-muted">
                推导源: REQ-RFD-03 -&gt; 约束 CN-014 -&gt; 边界值分析 (DeltaTime = 23h59m)
              </div>
            </div>
          </ProcessBlock>

          <ProcessBlock
            title="用例 TC-ORD-001 · 有效二代身份证正常购票流程"
            icon={Terminal}
            status="PASS"
          >
            <div className="space-y-1.5 font-mono text-xs text-muted">
              <div>HTTP 200 OK: 订票成功，生成客票号 TK-20261029-001</div>
              <div className="text-emerald-700 dark:text-emerald-400">
                断言通过: 乘车人身份核验通过，余票扣减 1 张。
              </div>
            </div>
          </ProcessBlock>

          <ProcessBlock
            title="用例 TC-PAY-002 · 支付超时订单自动取消状态机流转"
            icon={Cpu}
            status="PASS"
          >
            <div className="space-y-1.5 font-mono text-xs text-muted">
              <div>时钟步进: 推进可控时钟 +15 分钟</div>
              <div className="text-emerald-700 dark:text-emerald-400">
                断言通过: 订单状态由 TO_PAY 自动转移为 CANCELLED，锁定席位归还票池。
              </div>
            </div>
          </ProcessBlock>
        </div>
      </section>

      {/* 六类判定结论图例卡片 */}
      <VerdictLegend variant="card" />
    </div>
  );
};
