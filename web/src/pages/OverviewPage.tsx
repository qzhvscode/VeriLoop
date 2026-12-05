import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  LayoutDashboard,
  CheckCircle,
  AlertOctagon,
  FileSpreadsheet,
  ArrowRight,
  Loader2,
  RefreshCw,
  AlertCircle,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { VerdictLegend } from "@/components/common/VerdictLegend";
import { listModels, type ModelSummary } from "@/api/models";
import { getBaselineMetrics, type MetricsResponse } from "@/api/metrics";
import { listBaselineRuns, type TestRun } from "@/api/runs";
import { modelLabel, runLabel } from "@/utils/labels";

/**
 * 项目概览页面（对齐 web/DESIGN.md 规范）
 * 数据取自最近导入且已建基线的模型：最新基线的度量（GET /api/baselines/{id}/metrics）
 * 与该基线的运行历史。打开页面只发 GET；没有数据时显示 “--” 并说明原因，不显示示例数字。
 */

function percent(covered: number, total: number): string {
  return total > 0 ? `${((covered / total) * 100).toFixed(1)}%` : "--%";
}

export const OverviewPage: React.FC = () => {
  const [model, setModel] = useState<ModelSummary | null>(null);
  const [metrics, setMetrics] = useState<MetricsResponse | null>(null);
  const [runs, setRuns] = useState<TestRun[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const models = await listModels();
      const withBaseline = models
        .filter((m) => m.latest_baseline_id)
        .sort((a, b) => (b.imported_at ?? "").localeCompare(a.imported_at ?? ""));
      const chosen = withBaseline[0] ?? null;
      setModel(chosen);
      if (chosen?.latest_baseline_id) {
        const [m, r] = await Promise.all([
          getBaselineMetrics(chosen.latest_baseline_id),
          listBaselineRuns(chosen.latest_baseline_id),
        ]);
        setMetrics(m);
        setRuns(r);
      } else {
        setMetrics(null);
        setRuns([]);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "加载概览数据失败");
      setMetrics(null);
      setRuns([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const verdicts = metrics?.verdicts ?? null;
  const executed = verdicts
    ? verdicts.PASS + verdicts.FAIL + verdicts.ERROR + verdicts.BLOCKED + verdicts.INCONCLUSIVE
    : 0;
  const coverage = metrics
    ? (metrics.requirement_coverage.execution ?? metrics.requirement_coverage.design)
    : null;
  const coverageKind = metrics?.requirement_coverage.execution ? "执行覆盖" : "设计覆盖";
  const valueClass = (has: boolean) =>
    `text-2xl font-bold font-mono tabular-nums ${has ? "text-ink" : "text-muted/60"}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="项目概览"
        description="集中展现需求覆盖率、六类判定结论汇总以及最近一次自动化执行概览，掌控整体质量闭环。"
        tag="Dashboard"
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>
          {isLoading
            ? "正在加载..."
            : model
              ? `数据来源：${modelLabel(model)} · 基线 ${model.latest_baseline_id}`
              : "尚无已建基线的模型"}
        </span>
        <button
          type="button"
          onClick={() => void load()}
          disabled={isLoading}
          className="h-7 px-2 rounded-md border border-hairline bg-canvas text-ink inline-flex items-center gap-1 disabled:opacity-50"
        >
          {isLoading ? (
            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="w-3 h-3" aria-hidden="true" />
          )}
          刷新
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-lg border border-hairline bg-surface text-xs flex items-center gap-2 text-[#a1202d] dark:text-[#ff9b9b]"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          加载概览数据失败：{error}。指标暂不显示，请点击「刷新」重试。
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* 1. 缺陷检出统计卡片（DESIGN.md: 统计卡片中 FAIL 排在第一位） */}
        <div className="p-5 rounded-xl border border-hairline bg-surface-card border-l-[4px] border-l-[#a1202d] dark:border-l-[#ff9b9b]">
          <div className="flex items-center justify-between text-muted text-xs mb-2">
            <span className="font-serif font-semibold text-ink">业务缺陷 (FAIL)</span>
            <AlertOctagon className="w-4 h-4 text-[#a1202d] dark:text-[#ff9b9b]" aria-hidden="true" />
          </div>
          <div className={valueClass(verdicts !== null)} data-testid="overview-fail">
            {verdicts ? verdicts.FAIL : "--"}
          </div>
          <p className="text-[11px] text-muted mt-1">
            {verdicts
              ? `最近一次运行的 FAIL 数；未关闭缺陷 ${metrics?.defects.open ?? 0} 条。仅 FAIL 计为真实缺陷（ADR-005）`
              : "尚无运行记录。仅 FAIL 计为真实缺陷（ADR-005）"}
          </p>
        </div>

        {/* 2. 需求覆盖率 */}
        <div className="p-5 rounded-xl border border-hairline bg-surface-card">
          <div className="flex items-center justify-between text-muted text-xs mb-2">
            <span className="font-serif font-semibold text-ink">需求覆盖率</span>
            <FileSpreadsheet className="w-4 h-4 text-primary" aria-hidden="true" />
          </div>
          <div className={valueClass(coverage !== null)} data-testid="overview-coverage">
            {coverage ? percent(coverage.covered, coverage.total) : "--%"}
          </div>
          <p className="text-[11px] text-muted mt-1">
            {coverage
              ? `${coverageKind} ${coverage.covered}/${coverage.total} 条需求`
              : "尚无基线，无法计算"}
          </p>
        </div>

        {/* 3. 执行通过率 */}
        <div className="p-5 rounded-xl border border-hairline bg-surface-card">
          <div className="flex items-center justify-between text-muted text-xs mb-2">
            <span className="font-serif font-semibold text-ink">执行通过率 (PASS)</span>
            <CheckCircle className="w-4 h-4 text-[#2e7346] dark:text-[#86d19f]" aria-hidden="true" />
          </div>
          <div className={valueClass(verdicts !== null)} data-testid="overview-pass">
            {verdicts ? percent(verdicts.PASS, executed) : "--%"}
          </div>
          <p className="text-[11px] text-muted mt-1">
            {verdicts
              ? `最近一次运行 PASS ${verdicts.PASS} ÷ 已执行 ${executed} 条（不含 SKIPPED）`
              : "尚无运行记录"}
          </p>
        </div>
      </div>

      {/* 判定图例卡片（六类判定标准，完全对齐 DESIGN.md 第 4 节） */}
      <VerdictLegend variant="card" />

      <div className="rounded-xl border border-hairline bg-surface-card p-5 sm:p-6">
        <div className="flex items-center justify-between pb-4 border-b border-hairline mb-5">
          <h2 className="font-serif font-semibold text-sm text-ink">最近的自动化执行</h2>
          <span className="text-xs text-muted font-mono">按开始时间倒序</span>
        </div>

        {runs.length === 0 ? (
          <EmptyState
            icon={LayoutDashboard}
            title="暂无执行流水记录"
            description="当前基线尚未执行测试任务。请在「测试设计」推导用例并在「执行与判定」中启动自动化运行后查看结果。"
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
        ) : (
          <ul className="divide-y divide-hairline text-xs" aria-label="最近的运行">
            {runs.slice(0, 5).map((run) => (
              <li key={run.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-ink">{runLabel(run)}</span>
                <span className="font-mono text-muted">
                  PASS {run.counts.PASS} · FAIL {run.counts.FAIL} · ERROR {run.counts.ERROR} ·
                  BLOCKED {run.counts.BLOCKED} · SKIPPED {run.counts.SKIPPED}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
