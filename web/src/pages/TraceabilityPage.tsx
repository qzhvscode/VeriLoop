import React from "react";
import { Network, Search, ArrowRightLeft, ZoomIn, ZoomOut } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";

/**
 * 追溯图谱页面（对齐 web/DESIGN.md 规范）
 * 用途：使用 React Flow 绘制「需求—约束—用例—执行—缺陷」五层全链路图谱，支持正向覆盖跟踪与反向缺陷追溯。
 */
export const TraceabilityPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <PageHeader
        title="追溯图谱"
        description="构建「需求—约束—用例—执行—缺陷」全链路双向追溯图谱，直观高亮正向验证链条与反向缺陷溯源路径。"
        tag="M3 追溯引擎"
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled
              aria-label="正向追踪高亮（待后续任务卡接入）"
              className="h-9 px-3.5 rounded-md border border-hairline bg-canvas text-ink text-xs font-medium opacity-60 cursor-not-allowed flex items-center gap-1.5"
            >
              <Search className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
              <span>正向追踪</span>
            </button>
            <button
              type="button"
              disabled
              aria-label="反向溯源高亮（待后续任务卡接入）"
              className="h-9 px-3.5 rounded-md border border-hairline bg-canvas text-ink text-xs font-medium opacity-60 cursor-not-allowed flex items-center gap-1.5"
            >
              <ArrowRightLeft className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
              <span>反向溯源</span>
            </button>
          </div>
        }
      />

      {/* 图谱链路层级说明条 */}
      <div className="flex items-center gap-2 overflow-x-auto p-3.5 rounded-xl border border-hairline bg-surface-card text-xs">
        <span className="font-serif font-semibold text-ink shrink-0">
          全链路节点层级:
        </span>
        {[
          "需求 (REQ)",
          "约束模型 (CON)",
          "测试用例 (TC)",
          "执行记录 (EXE)",
          "缺陷报告 (BUG)",
        ].map((node, index, arr) => (
          <React.Fragment key={node}>
            <span className="px-2 py-0.5 rounded-sm font-mono font-medium bg-surface text-ink border border-hairline shrink-0">
              {node}
            </span>
            {index < arr.length - 1 && (
              <span className="text-muted shrink-0">→</span>
            )}
          </React.Fragment>
        ))}
      </div>

      {/* React Flow 画布预留容器 */}
      <div className="rounded-xl border border-hairline bg-surface-card p-5 sm:p-6 min-h-[500px] flex flex-col justify-between relative overflow-hidden">
        {/* 顶部模拟控制栏 */}
        <div className="flex items-center justify-between pb-4 border-b border-hairline mb-5">
          <div className="flex items-center gap-2">
            <Network className="w-4 h-4 text-primary" aria-hidden="true" />
            <h2 className="font-serif font-semibold text-sm text-ink">
              React Flow 图谱交互视口
            </h2>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled
              aria-label="放大画布"
              className="p-1.5 rounded-md border border-hairline text-muted opacity-50 cursor-not-allowed"
            >
              <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled
              aria-label="缩小画布"
              className="p-1.5 rounded-md border border-hairline text-muted opacity-50 cursor-not-allowed"
            >
              <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <EmptyState
          icon={Network}
          title="追溯图谱尚未加载数据"
          description="当需求模型、用例推导与测试执行数据沉淀至数据库后，React Flow 将在此渲染完整的图谱节点与有向边，支持点击节点高亮上下游影响链路。"
          hint="核心算法：应用层双向遍历 + 需求变更影响 BFS"
        />
      </div>
    </div>
  );
};
