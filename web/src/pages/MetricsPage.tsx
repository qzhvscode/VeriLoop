import React from "react";
import { BarChart3, PieChart, Activity, Download } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";

/**
 * 度量报告页面（对齐 web/DESIGN.md 规范）
 * 用途：使用 ECharts 绘制需求覆盖率、方法覆盖率（等价类/边界值/状态机/判定表）以及缺陷检出与实验度量报告。
 */
export const MetricsPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <PageHeader
        title="度量报告"
        description="多维度评估需求覆盖率、测试方法学覆盖度与缺陷检出效率，提供符合课程答辩规范的可视化质量报告。"
        tag="度量与评估"
        actions={
          <button
            type="button"
            disabled
            aria-label="导出质量度量报告（待后续任务卡接入）"
            className="h-9 px-3.5 rounded-md border border-hairline bg-canvas text-ink text-xs font-medium opacity-60 cursor-not-allowed flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
            <span>导出质量度量报告</span>
          </button>
        }
      />

      {/* 三大核心图表预留区（无假图表，空状态占位，无阴影） */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 1. 需求覆盖率分析 */}
        <div className="rounded-xl border border-hairline bg-surface-card p-5 sm:p-6 flex flex-col justify-between min-h-[360px]">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-hairline mb-4">
              <div className="flex items-center gap-2">
                <PieChart className="w-4 h-4 text-primary" aria-hidden="true" />
                <h2 className="font-serif font-semibold text-sm text-ink">
                  需求与规则覆盖率
                </h2>
              </div>
              <span className="text-[11px] font-mono text-muted">
                ECharts 环形图
              </span>
            </div>
            <p className="text-xs text-muted mb-4 leading-relaxed">
              统计 REQ-QRY / REQ-ORD / REQ-PAY / REQ-RFD 各规则维度的测试覆盖情况。
            </p>
          </div>

          <EmptyState
            icon={PieChart}
            title="暂无需求覆盖率数据"
            description="执行用例并对齐基线后生成覆盖率环形分布。"
          />
        </div>

        {/* 2. 四种方法学覆盖度 */}
        <div className="rounded-xl border border-hairline bg-surface-card p-5 sm:p-6 flex flex-col justify-between min-h-[360px]">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-hairline mb-4">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#2e7346] dark:text-[#86d19f]" aria-hidden="true" />
                <h2 className="font-serif font-semibold text-sm text-ink">
                  测试方法学覆盖度
                </h2>
              </div>
              <span className="text-[11px] font-mono text-muted">
                ECharts 雷达图
              </span>
            </div>
            <p className="text-xs text-muted mb-4 leading-relaxed">
              度量等价类、边界值、判定表规则与状态转换的独立覆盖达成率。
            </p>
          </div>

          <EmptyState
            icon={BarChart3}
            title="暂无方法学覆盖度数据"
            description="完成黑盒推导与测试执行后生成方法学雷达图。"
          />
        </div>

        {/* 3. 缺陷检出与故障开关触发率 */}
        <div className="rounded-xl border border-hairline bg-surface-card p-5 sm:p-6 flex flex-col justify-between min-h-[360px]">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-hairline mb-4">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#a1202d] dark:text-[#ff9b9b]" aria-hidden="true" />
                <h2 className="font-serif font-semibold text-sm text-ink">
                  缺陷检出与实验评估
                </h2>
              </div>
              <span className="text-[11px] font-mono text-muted">
                ECharts 趋势散点图
              </span>
            </div>
            <p className="text-xs text-muted mb-4 leading-relaxed">
              展示 TrainLab 预埋故障（F-01～F-06）的真实检出率与判定分类准确率。
            </p>
          </div>

          <EmptyState
            icon={Activity}
            title="暂无缺陷检出实验数据"
            description="在被测靶场开启故障开关运行回归测试后生成实验度量。"
          />
        </div>
      </div>
    </div>
  );
};
