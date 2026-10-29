import React from "react";
import { Link } from "react-router-dom";
import {
  LayoutDashboard,
  CheckCircle,
  AlertOctagon,
  FileSpreadsheet,
  ArrowRight,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { VerdictLegend } from "@/components/common/VerdictLegend";

/**
 * 项目概览页面（对齐 web/DESIGN.md 规范）
 * 用途：统一展示需求覆盖率、判定结论汇总以及最近一次执行概况，提供全流程快速导航。
 */
export const OverviewPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <PageHeader
        title="项目概览"
        description="集中展现需求覆盖率、六类判定结论汇总以及最近一次自动化执行概览，掌控整体质量闭环。"
        tag="Dashboard"
      />

      {/* 核心指标卡槽预留区（无假数据，结构与空状态标识，无阴影） */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* 1. 缺陷检出统计卡片（DESIGN.md: 统计卡片中 FAIL 排在第一位） */}
        <div className="p-5 rounded-xl border border-hairline bg-surface-card border-l-[4px] border-l-[#a1202d] dark:border-l-[#ff9b9b]">
          <div className="flex items-center justify-between text-muted text-xs mb-2">
            <span className="font-serif font-semibold text-ink">业务缺陷 (FAIL)</span>
            <AlertOctagon className="w-4 h-4 text-[#a1202d] dark:text-[#ff9b9b]" aria-hidden="true" />
          </div>
          <div className="text-2xl font-bold font-mono text-muted/60 tabular-nums">
            --
          </div>
          <p className="text-[11px] text-muted mt-1">
            仅 FAIL 计为真实缺陷（ADR-005）
          </p>
        </div>

        {/* 2. 需求覆盖率 */}
        <div className="p-5 rounded-xl border border-hairline bg-surface-card">
          <div className="flex items-center justify-between text-muted text-xs mb-2">
            <span className="font-serif font-semibold text-ink">需求覆盖率</span>
            <FileSpreadsheet className="w-4 h-4 text-primary" aria-hidden="true" />
          </div>
          <div className="text-2xl font-bold font-mono text-muted/60 tabular-nums">
            --%
          </div>
          <p className="text-[11px] text-muted mt-1">
            等待导入需求基线与用例映射
          </p>
        </div>

        {/* 3. 执行通过率 */}
        <div className="p-5 rounded-xl border border-hairline bg-surface-card">
          <div className="flex items-center justify-between text-muted text-xs mb-2">
            <span className="font-serif font-semibold text-ink">执行通过率 (PASS)</span>
            <CheckCircle className="w-4 h-4 text-[#2e7346] dark:text-[#86d19f]" aria-hidden="true" />
          </div>
          <div className="text-2xl font-bold font-mono text-muted/60 tabular-nums">
            --%
          </div>
          <p className="text-[11px] text-muted mt-1">
            最近一次运行执行统计
          </p>
        </div>
      </div>

      {/* 判定图例卡片（六类判定标准，完全对齐 DESIGN.md 第 4 节） */}
      <VerdictLegend variant="card" />

      {/* 主工作区最近执行空状态占位 */}
      <div className="rounded-xl border border-hairline bg-surface-card p-5 sm:p-6">
        <div className="flex items-center justify-between pb-4 border-b border-hairline mb-5">
          <h2 className="font-serif font-semibold text-sm text-ink">
            最近一次自动化执行流水
          </h2>
          <span className="text-xs text-muted font-mono">
            按执行时间倒序
          </span>
        </div>

        <EmptyState
          icon={LayoutDashboard}
          title="暂无执行流水记录"
          description="当前系统尚未执行测试任务。请在「测试设计」推导用例并在「执行与判定」中启动自动化运行后查看结果。"
          hint="推导用例 → 确定性执行 → 收集证据与判定"
          action={
            <Link
              to="/execution"
              aria-label="前往执行与判定页面"
              className="inline-flex items-center gap-2 h-9 px-4 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold transition-colors"
            >
              <span>前往执行与判定</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          }
        />
      </div>
    </div>
  );
};
