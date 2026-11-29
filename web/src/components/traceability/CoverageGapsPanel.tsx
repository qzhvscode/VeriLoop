import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileWarning,
  SlidersHorizontal,
  FlaskConical,
  Loader2,
  GitBranch,
} from "lucide-react";
import { type CoverageGaps, type TraceDirection } from "@/api/trace";
import { EmptyState } from "@/components/common/EmptyState";

export interface CoverageGapsPanelProps {
  baselineId: string;
  gaps: CoverageGaps | null;
  isLoading?: boolean;
  isNotImplemented?: boolean;
  errorMessage?: string | null;
  onInspectNode: (nodeId: string, direction: TraceDirection) => void;
}

/**
 * 基线三类覆盖缺口展示面板（严格对齐 SPEC-004 §4 与 T14.5 第 2 条）
 * 1. requirements_without_constraints：没有被任何条目精化的需求
 * 2. constraints_without_cases：没有推导出用例的约束条目（dom./dt./sm.，不含 var.*）
 * 3. cases_without_executions：没有被执行过的用例（包含 SKIPPED 用例）
 */
export const CoverageGapsPanel: React.FC<CoverageGapsPanelProps> = ({
  baselineId,
  gaps,
  isLoading = false,
  isNotImplemented = false,
  errorMessage = null,
  onInspectNode,
}) => {
  if (isLoading) {
    return (
      <div className="p-6 rounded-xl border border-hairline bg-surface-card text-xs text-muted font-mono flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
        <span>正在检查基线 {baselineId} 的三类覆盖缺口...</span>
      </div>
    );
  }

  if (isNotImplemented) {
    return (
      <div className="rounded-xl border border-hairline bg-surface-card p-6">
        <EmptyState
          icon={GitBranch}
          title="追溯查询尚未实现"
          description="覆盖缺口检查接口（GET /api/baselines/{id}/coverage-gaps）当前返回 HTTP 501，M3 追溯引擎尚未启用。系统严格遵循真实性约定，不展示示例缺口数据。"
          hint="等待后端完成 M3 追溯查询与覆盖缺口实现后刷新即可获取真实覆盖缺口。"
        />
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div
        role="alert"
        className="p-4 rounded-xl border border-hairline bg-surface-card text-xs text-ink flex items-center gap-2"
      >
        <AlertTriangle className="w-4 h-4 text-body shrink-0" aria-hidden="true" />
        <span>覆盖缺口加载失败：{errorMessage}</span>
      </div>
    );
  }

  if (!gaps) {
    return null;
  }

  const totalGaps =
    gaps.requirements_without_constraints.length +
    gaps.constraints_without_cases.length +
    gaps.cases_without_executions.length;

  const categories = [
    {
      key: "requirements",
      title: "未被精化的需求",
      subtitle: "requirements_without_constraints · 无出边 refines",
      icon: FileWarning,
      items: gaps.requirements_without_constraints,
      defaultDirection: "forward" as TraceDirection,
      emptyText: "所有需求均已被约束条目精化",
    },
    {
      key: "constraints",
      title: "未推导用例的条目",
      subtitle: "constraints_without_cases · dom./dt./sm. 无出边 derives（var.* 不计入）",
      icon: SlidersHorizontal,
      items: gaps.constraints_without_cases,
      defaultDirection: "backward" as TraceDirection,
      emptyText: "所有约束条目均已推导出测试用例",
    },
    {
      key: "cases",
      title: "未执行的测试用例",
      subtitle: "cases_without_executions · 无出边 verifies（含未实现执行器的 SKIPPED 用例）",
      icon: FlaskConical,
      items: gaps.cases_without_executions,
      defaultDirection: "backward" as TraceDirection,
      emptyText: "所有已推导用例均已有执行记录",
    },
  ];

  return (
    <section
      aria-label="基线覆盖缺口清单"
      className="rounded-xl border border-hairline bg-surface-card p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline">
        <div className="flex items-center gap-2">
          {totalGaps > 0 ? (
            <AlertTriangle className="w-4 h-4 text-ink shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2
              className="w-4 h-4 text-[#2e7346] dark:text-[#86d19f] shrink-0"
              aria-hidden="true"
            />
          )}
          <h2 className="font-serif text-base font-semibold text-ink">
            覆盖缺口清单 ({totalGaps})
          </h2>
        </div>
        <span className="text-[11px] font-mono text-muted">
          基线 {baselineId} · 点击任意编号可立即追溯
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {categories.map((cat) => {
          const Icon = cat.icon;
          return (
            <div
              key={cat.key}
              className="rounded-xl border border-hairline bg-canvas p-4 flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-serif font-semibold text-ink">
                    <Icon className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                    <span>{cat.title}</span>
                  </div>
                  <p className="text-[11px] font-mono text-muted break-words">
                    {cat.subtitle}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full border border-hairline bg-surface font-mono text-xs font-bold text-ink shrink-0 tabular-nums">
                  {cat.items.length}
                </span>
              </div>

              {cat.items.length === 0 ? (
                <div className="p-3 rounded-lg border border-dashed border-hairline bg-surface/50 text-xs text-muted text-center">
                  {cat.emptyText}
                </div>
              ) : (
                <ul
                  aria-label={`${cat.title}编号列表`}
                  className="flex flex-wrap gap-1.5 max-h-52 overflow-y-auto pr-1"
                >
                  {cat.items.map((id) => (
                    <li key={id}>
                      <button
                        type="button"
                        onClick={() => onInspectNode(id, cat.defaultDirection)}
                        aria-label={`以缺口节点 ${id} 为起点查询追溯链路`}
                        className="px-2 py-1 rounded-md border border-hairline bg-surface hover:bg-surface-strong font-mono text-[11px] text-ink transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                      >
                        {id}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
