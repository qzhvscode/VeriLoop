import React from "react";
import { Link } from "react-router-dom";
import {
  LayoutDashboard,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
  ArrowRight,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { VerdictLegend } from "@/components/common/VerdictLegend";

/**
 * 项目概览页面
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

      {/* 核心指标卡槽预留区（无假数据，仅结构与空状态标识） */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl border border-border bg-card shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs mb-2">
            <span className="font-medium">需求覆盖率</span>
            <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="text-2xl font-bold font-mono text-muted-foreground/60">
            --%
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            等待导入需求基线与用例映射
          </p>
        </div>

        <div className="p-4 rounded-xl border border-border bg-card shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs mb-2">
            <span className="font-medium">缺陷检出总数 (FAIL)</span>
            <AlertCircle className="w-4 h-4 text-red-500" aria-hidden="true" />
          </div>
          <div className="text-2xl font-bold font-mono text-muted-foreground/60">
            --
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            仅 FAIL 计为真实缺陷（ADR-005）
          </p>
        </div>

        <div className="p-4 rounded-xl border border-border bg-card shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs mb-2">
            <span className="font-medium">执行通过率 (PASS)</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" aria-hidden="true" />
          </div>
          <div className="text-2xl font-bold font-mono text-muted-foreground/60">
            --%
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            最近一次运行执行统计
          </p>
        </div>
      </div>

      {/* 判定图例卡片（答辩重点：六类判定标准） */}
      <VerdictLegend variant="card" />

      {/* 主工作区空状态占位 */}
      <div className="rounded-xl border border-border bg-card p-6">
        <div className="flex items-center justify-between pb-4 border-b border-border mb-6">
          <h2 className="text-base font-semibold text-foreground">
            最近一次自动化执行流水
          </h2>
          <span className="text-xs text-muted-foreground">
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
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors shadow-xs"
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
