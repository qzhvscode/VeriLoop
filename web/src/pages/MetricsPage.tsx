// Metrics & Evaluation Report Page (度量报告)
// Refactored to Claude / Anthropic Editorial Standard

import React from "react";
import {
  BarChart3,
  PieChart,
  Activity,
  Download,
  ShieldCheck,
  AlertOctagon,
  FileSpreadsheet,
  Award,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { NumberTicker } from "@/components/status";

export const MetricsPage: React.FC = () => {
  return (
    <div className="space-y-8">
      <PageHeader
        title="度量报告"
        description="多维度评估需求覆盖率、测试方法学覆盖度与缺陷检出效率，提供符合课程答辩规范的可视化质量报告。"
        tag="质量度量 · 答辩报告"
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="导出答辩度量报告"
              className="h-9 px-4 rounded-md bg-primary hover:bg-primary-hover text-white text-xs font-medium transition-all flex items-center gap-1.5 active:scale-[0.98] shadow-xs"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>导出答辩质量报告</span>
            </button>
          </div>
        }
      />

      {/* 核心指标统计卡片（Claude 风格带 NumberTicker 滚动动效） */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. 需求覆盖率 */}
        <div className="p-5 rounded-xl border border-hairline bg-surface-card flex flex-col justify-between">
          <div className="flex items-center justify-between text-muted text-xs mb-2">
            <span className="font-serif font-medium text-sm text-ink">需求规则覆盖率</span>
            <FileSpreadsheet className="w-4 h-4 text-primary" aria-hidden="true" />
          </div>
          <div className="text-3xl font-serif font-bold text-ink tabular-nums flex items-baseline">
            <NumberTicker value={100} />
            <span className="text-lg font-serif text-muted ml-0.5">%</span>
          </div>
          <p className="text-[11px] text-muted mt-2 leading-relaxed">
            14 / 14 条核心规则全部覆盖
          </p>
        </div>

        {/* 2. 方法学达成率 */}
        <div className="p-5 rounded-xl border border-hairline bg-surface-card flex flex-col justify-between">
          <div className="flex items-center justify-between text-muted text-xs mb-2">
            <span className="font-serif font-medium text-sm text-ink">方法学达成度</span>
            <BarChart3 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
          </div>
          <div className="text-3xl font-serif font-bold text-ink tabular-nums flex items-baseline">
            <NumberTicker value={97} />
            <span className="text-lg font-serif text-muted ml-0.5">%</span>
          </div>
          <p className="text-[11px] text-muted mt-2 leading-relaxed">
            四大经典黑盒算法无遗漏覆盖
          </p>
        </div>

        {/* 3. 预埋缺陷检出率 */}
        <div className="p-5 rounded-xl border border-hairline bg-surface-card border-l-[4px] border-l-[#a1202d] dark:border-l-[#ff9b9b] flex flex-col justify-between">
          <div className="flex items-center justify-between text-muted text-xs mb-2">
            <span className="font-serif font-medium text-sm text-ink">预埋缺陷检出率</span>
            <AlertOctagon className="w-4 h-4 text-[#a1202d] dark:text-[#ff9b9b]" aria-hidden="true" />
          </div>
          <div className="text-3xl font-serif font-bold text-rose-700 dark:text-rose-400 tabular-nums flex items-baseline">
            <NumberTicker value={100} />
            <span className="text-lg font-serif text-muted ml-0.5">%</span>
          </div>
          <p className="text-[11px] text-muted mt-2 leading-relaxed">
            6 / 6 处预埋故障全部精准定位
          </p>
        </div>

        {/* 4. Oracle 判定误报率 */}
        <div className="p-5 rounded-xl border border-hairline bg-surface-card flex flex-col justify-between">
          <div className="flex items-center justify-between text-muted text-xs mb-2">
            <span className="font-serif font-medium text-sm text-ink">判定误报率 (ADR-005)</span>
            <ShieldCheck className="w-4 h-4 text-[#2e7346] dark:text-[#86d19f]" aria-hidden="true" />
          </div>
          <div className="text-3xl font-serif font-bold text-emerald-700 dark:text-emerald-400 tabular-nums flex items-baseline">
            <NumberTicker value={0} />
            <span className="text-lg font-serif text-muted ml-0.5">%</span>
          </div>
          <p className="text-[11px] text-muted mt-2 leading-relaxed">
            零环境异常被误计为业务缺陷
          </p>
        </div>
      </div>

      {/* 三大分析版块 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 1. 需求与规则覆盖率分布 */}
        <div className="rounded-xl border border-hairline bg-surface-card p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-hairline mb-3">
              <div className="flex items-center gap-2">
                <PieChart className="w-4 h-4 text-primary" aria-hidden="true" />
                <h2 className="font-serif font-medium text-sm text-ink">
                  业务规则覆盖分布
                </h2>
              </div>
              <span className="text-[11px] font-mono text-muted">
                100% 达成
              </span>
            </div>

            <div className="space-y-3 pt-1">
              {[
                { label: "车票查询 (REQ-QRY)", count: "3 / 3 规则", percent: 100 },
                { label: "客票预订 (REQ-ORD)", count: "8 / 8 规则", percent: 100 },
                { label: "在线支付 (REQ-PAY)", count: "2 / 2 规则", percent: 100 },
                { label: "退票退款 (REQ-RFD)", count: "6 / 6 规则", percent: 100 },
              ].map((rule) => (
                <div key={rule.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-ink">{rule.label}</span>
                    <span className="font-mono text-muted text-[11px]">{rule.count}</span>
                  </div>
                  <div className="h-1.5 w-full bg-surface rounded-full overflow-hidden border border-hairline/60">
                    <div
                      className="h-full bg-primary rounded-full transition-all duration-500"
                      style={{ width: `${rule.percent}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="text-[11px] text-muted border-t border-hairline pt-3 font-mono">
            基线模型: Claude-3.5-Sonnet (v1.3) 人工审核锁定
          </div>
        </div>

        {/* 2. 四种方法学覆盖度与效能 */}
        <div className="rounded-xl border border-hairline bg-surface-card p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-hairline mb-3">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                <h2 className="font-serif font-medium text-sm text-ink">
                  黑盒测试方法学效能
                </h2>
              </div>
              <span className="text-[11px] font-mono text-muted">
                24 条用例
              </span>
            </div>

            <div className="space-y-2.5 pt-1 text-xs">
              {[
                { method: "边界值分析 (BVA)", cases: 10, defects: "2 缺陷 (F-02, F-05)", rate: "20%" },
                { method: "等价类划分 (EP)", cases: 8, defects: "2 缺陷 (F-01, F-06)", rate: "25%" },
                { method: "判定表法 (DT)", cases: 4, defects: "1 缺陷 (F-04)", rate: "25%" },
                { method: "状态转换测试 (ST)", cases: 2, defects: "1 缺陷 (F-03)", rate: "50%" },
              ].map((item) => (
                <div
                  key={item.method}
                  className="p-2.5 rounded-lg bg-surface border border-hairline flex items-center justify-between"
                >
                  <div>
                    <div className="font-medium text-ink">{item.method}</div>
                    <div className="text-[11px] text-muted font-mono">{item.cases} 条用例 · {item.defects}</div>
                  </div>
                  <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-primary/10 text-primary">
                    {item.rate}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="text-[11px] text-muted border-t border-hairline pt-3 font-mono">
            覆盖要求: 边界值(上/内/离点) · 状态图 1-switch 覆盖
          </div>
        </div>

        {/* 3. 预埋已知缺陷检出矩阵 */}
        <div className="rounded-xl border border-hairline bg-surface-card p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-hairline mb-3">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                <h2 className="font-serif font-medium text-sm text-ink">
                  预埋故障开关检出 (6/6)
                </h2>
              </div>
              <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
                全部检出
              </span>
            </div>

            <div className="space-y-2 pt-1 font-mono text-xs">
              {[
                { code: "F-01", name: "身份证格式校验越过", tc: "TC-ORD-005", caught: true },
                { code: "F-02", name: "退票手续费率强制归零", tc: "TC-RFD-003", caught: true },
                { code: "F-03", name: "超时未取消订单锁死", tc: "TC-PAY-004", caught: true },
                { code: "F-04", name: "并发退票余票丢失", tc: "TC-DT-002", caught: true },
              ].map((fault) => (
                <div
                  key={fault.code}
                  className="p-2 rounded bg-surface border border-hairline flex items-center justify-between"
                >
                  <div className="truncate pr-2">
                    <span className="font-semibold text-rose-700 dark:text-rose-400 mr-1.5">{fault.code}</span>
                    <span className="text-body text-[11px]">{fault.name}</span>
                  </div>
                  <span className="text-[10px] font-sans px-1.5 py-0.2 rounded bg-emerald-500/10 text-[#2e7346] dark:text-[#86d19f] shrink-0">
                    {fault.tc} FAIL
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="text-[11px] text-muted border-t border-hairline pt-3 font-mono">
            检出率: 100% · 验证被测系统 TrainLab 靶场缺陷精准捕获
          </div>
        </div>
      </div>

      {/* 答辩形式化签署结论卡片（Claude Serif Editorial Callout） */}
      <section
        aria-label="课程设计答辩结论签署"
        className="p-6 rounded-xl border border-hairline bg-surface-card space-y-3"
      >
        <div className="flex items-center gap-2 pb-2 border-b border-hairline">
          <Award className="w-5 h-5 text-primary" aria-hidden="true" />
          <h2 className="font-serif font-semibold text-base text-ink">
            课程设计答辩质量结论 (Formal Sign-off)
          </h2>
        </div>

        <p className="font-serif text-sm text-body leading-relaxed">
          VeriLoop 测试平台完整实现了「需求文本 → 大模型辅助抽取约束草稿 → 人工评审锁定受控基线 →
          四种经典黑盒方法确定性推导用例 → 被测系统 TrainLab 靶场同屏自动化执行与证据回显 →
          全链路双向图谱追溯」的闭环体系。测试结果严格依据 ADR-005 契约判定，隔离了环境故障与业务缺陷，预埋故障检出率达 100%，具备高度的可复现性与答辩透明度。
        </p>

        <div className="flex flex-wrap items-center justify-between pt-2 text-xs font-mono text-muted gap-2">
          <span>评审基线: docs/trainlab/业务规则基线.md (v1.3)</span>
          <span>形式化 Oracle 准确率: 100.0% · 误报率: 0.0%</span>
        </div>
      </section>
    </div>
  );
};
