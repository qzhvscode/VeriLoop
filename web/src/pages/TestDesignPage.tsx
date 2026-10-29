import React from "react";
import { FlaskConical, GitFork, SlidersHorizontal, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";

/**
 * 测试设计页面
 * 用途：显示用例列表，每条用例展开后是推导链（需求编号 → 约束 → 方法 → 边界或等价类 → 输入 → 预期）。
 */
export const TestDesignPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <PageHeader
        title="测试设计"
        description="基于等价类、边界值、判定表与状态转换四种经典黑盒方法确定性推导测试用例，完整记录透明推导依据与 Oracle 预期。"
        tag="M1 测试设计引擎"
        actions={
          <button
            type="button"
            disabled
            aria-label="执行算法推导（待接入）"
            className="px-3 py-1.5 rounded-lg bg-primary/40 text-primary-foreground text-xs font-medium cursor-not-allowed flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>执行黑盒推导</span>
          </button>
        }
      />

      {/* 测试方法学筛选栏预留区 */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-border bg-card">
        <div className="flex items-center gap-2 text-xs">
          <SlidersHorizontal className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
          <span className="font-medium text-foreground">黑盒设计方法:</span>
          {["全部", "等价类划分", "边界值分析", "判定表法", "状态转换测试"].map(
            (method, idx) => (
              <span
                key={method}
                className={`px-2.5 py-1 rounded-md text-xs font-medium select-none ${
                  idx === 0
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {method}
              </span>
            )
          )}
        </div>

        <div className="text-xs text-muted-foreground font-mono">
          推导依据: 需求编号 → 约束 → 方法 → 边界/类 → 输入 → 预期
        </div>
      </div>

      {/* 用例列表与推导链展示区（预留空状态） */}
      <div className="rounded-xl border border-border bg-card p-6">
        <div className="flex items-center justify-between pb-4 border-b border-border mb-6">
          <div className="flex items-center gap-2">
            <GitFork className="w-4 h-4 text-primary" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-foreground">
              测试用例与推导依据链列表
            </h2>
          </div>
          <span className="text-xs text-muted-foreground font-mono">
            0 条用例已生成
          </span>
        </div>

        <EmptyState
          icon={FlaskConical}
          title="暂无生成的测试用例"
          description="完成需求评审并确认需求基线后，可在此运行四大黑盒推导算法生成测试用例。每条用例均包含可追溯的推导依据链条与预期判定标准。"
          hint="推导透明度：清晰解答用例由哪条约束、哪个边界、哪种方法计算得出"
        />
      </div>
    </div>
  );
};
