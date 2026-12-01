import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useSearchParams, Link } from "react-router-dom";
import {
  BarChart3,
  Database,
  ShieldCheck,
  RefreshCw,
  Loader2,
  AlertCircle,
  Info,
  Bug,
  Layers,
  History,
  ChevronRight,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  PlayCircle,
  Clock,
} from "lucide-react";
import {
  listModels,
  listBaselines,
  type ModelSummary,
  type BaselineSummary,
} from "@/api/models";
import { listBaselineRuns, type TestRun } from "@/api/runs";
import {
  getBaselineMetrics,
  type MetricsResponse,
  type MetricsRatio,
} from "@/api/metrics";
import { ApiError } from "@/api/client";
import { useTheme } from "@/design-tokens/theme-context";
import { VERDICT_CONFIG, type VerdictCode } from "@/design-tokens/tokens";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { VerdictBadge } from "@/components/common/VerdictBadge";
import { MethodBadge } from "@/components/test-design/MethodBadge";
import { DefectStatusBadge } from "@/components/execution/DefectStatusBadge";
import { cn } from "@/lib/utils";

const VERDICT_ORDER: VerdictCode[] = [
  "FAIL",
  "PASS",
  "ERROR",
  "BLOCKED",
  "INCONCLUSIVE",
  "SKIPPED",
];

const DEFECT_STATUS_ORDER = ["待确认", "已确认", "已撤销", "已关闭"] as const;

function formatRatioPercent(ratioStr: string | null): string {
  if (ratioStr === null) return "—";
  const pct = Number(ratioStr) * 100;
  if (Number.isNaN(pct)) return "—";
  return `${pct.toFixed(2)}%`;
}

function getRatioWidthPercent(ratio: MetricsRatio | null): number {
  if (!ratio || ratio.ratio === null) return 0;
  const val = Number(ratio.ratio) * 100;
  if (Number.isNaN(val)) return 0;
  return Math.max(0, Math.min(100, val));
}

function computeRatioDelta(
  current: MetricsRatio | null,
  previous: MetricsRatio | null | undefined
): { text: string; trend: "up" | "down" | "flat" } | null {
  if (!current || !previous || current.ratio === null || previous.ratio === null) {
    return null;
  }
  const diffPct = (Number(current.ratio) - Number(previous.ratio)) * 100;
  const coveredDiff = current.covered - previous.covered;
  if (Math.abs(diffPct) < 0.005 && coveredDiff === 0) {
    return { text: "较上次持平 (0.00%)", trend: "flat" };
  }
  const sign = diffPct > 0 ? "+" : "";
  const itemSign = coveredDiff > 0 ? "+" : "";
  return {
    text: `较上次 ${sign}${diffPct.toFixed(2)}% (${itemSign}${coveredDiff} 项)`,
    trend: diffPct > 0 ? "up" : diffPct < 0 ? "down" : "flat",
  };
}

function computeCountDelta(curr: number, prev: number | undefined): string | null {
  if (prev === undefined) return null;
  const diff = curr - prev;
  if (diff === 0) return "±0";
  return diff > 0 ? `+${diff}` : String(diff);
}

/**
 * 质量与覆盖率度量报告页（T15.5 第 4 条，对齐 SPEC-008 v0.2 与 docs/api/openapi.yaml）
 * - 纯只读：打开页仅发送 GET 接口，不触发推导或执行写入
 * - 直接展示后端返回的覆盖率、六类结论、缺陷统计、上一次运行对比及计算口径原文
 * - 没有可用运行时只显示设计层面覆盖率并明确说明原因；加载失败时展示报错与重试，不渲染 0% 或假指标
 */
export const MetricsPage: React.FC = () => {
  const { resolvedTheme } = useTheme();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQueryRef = useRef({
    modelId: searchParams.get("model_id") || searchParams.get("id"),
    baselineId: searchParams.get("baseline"),
    runId: searchParams.get("run_id"),
  });
  const initialQueryAppliedRef = useRef(false);

  // 模型、基线与运行选择器状态
  const [models, setModels] = useState<ModelSummary[]>([]);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(
    initialQueryRef.current.modelId
  );
  const [baselines, setBaselines] = useState<BaselineSummary[]>([]);
  const [activeBaselineId, setActiveBaselineId] = useState<string | null>(
    initialQueryRef.current.baselineId
  );
  const [baselineRuns, setBaselineRuns] = useState<TestRun[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(
    initialQueryRef.current.runId
  );

  // 度量数据与加载报错状态
  const [metrics, setMetrics] = useState<MetricsResponse | null>(null);
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [isLoadingBaselines, setIsLoadingBaselines] = useState(false);
  const [isLoadingMetrics, setIsLoadingMetrics] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [baselinesError, setBaselinesError] = useState<string | null>(null);
  const [runsError, setRunsError] = useState<string | null>(null);
  const [isRetryingRuns, setIsRetryingRuns] = useState(false);
  const [metricsError, setMetricsError] = useState<{ status?: number; message: string } | null>(
    null
  );

  const selectedModelIdRef = useRef(selectedModelId);
  selectedModelIdRef.current = selectedModelId;

  const syncUrlParams = useCallback(
    (modelId: string | null, baselineId: string | null, runId: string | null) => {
      setSearchParams((prev) => {
        const p = new URLSearchParams(prev);
        if (modelId) p.set("model_id", modelId);
        else p.delete("model_id");
        if (baselineId) p.set("baseline", baselineId);
        else p.delete("baseline");
        if (runId) p.set("run_id", runId);
        else p.delete("run_id");
        return p;
      });
    },
    [setSearchParams]
  );

  // 单独加载或重试历史运行列表（失败时显式报错，绝不当成空列表）
  const loadRunsList = useCallback(async (baselineId: string) => {
    try {
      setIsRetryingRuns(true);
      setRunsError(null);
      const runsData = await listBaselineRuns(baselineId);
      setBaselineRuns(runsData);
    } catch (err: unknown) {
      setBaselineRuns([]);
      setRunsError(err instanceof Error ? err.message : "运行列表加载失败");
    } finally {
      setIsRetryingRuns(false);
    }
  }, []);

  // 加载基线度量与历史运行列表（两项独立处理失败状态）
  const loadMetricsData = useCallback(
    async (baselineId: string, runId: string | null) => {
      try {
        setIsLoadingMetrics(true);
        setMetricsError(null);
        setRunsError(null);

        const [metricsRes, runsRes] = await Promise.allSettled([
          getBaselineMetrics(baselineId, runId),
          listBaselineRuns(baselineId),
        ]);

        if (runsRes.status === "fulfilled") {
          setBaselineRuns(runsRes.value);
          setRunsError(null);
        } else {
          setBaselineRuns([]);
          setRunsError(
            runsRes.reason instanceof Error
              ? runsRes.reason.message
              : "运行列表加载失败"
          );
        }

        if (metricsRes.status === "fulfilled") {
          setMetrics(metricsRes.value);
        } else {
          const err = metricsRes.reason;
          setMetrics(null);
          if (err instanceof ApiError) {
            setMetricsError({
              status: err.status,
              message: err.message || "加载度量报告失败",
            });
          } else {
            setMetricsError({
              message: err instanceof Error ? err.message : "加载度量报告失败",
            });
          }
        }
      } finally {
        setIsLoadingMetrics(false);
      }
    },
    []
  );

  // 加载选中模型的基线列表
  const loadModelBaselines = useCallback(
    async (modelId: string, preferredBaselineId?: string | null) => {
      try {
        setIsLoadingBaselines(true);
        setBaselinesError(null);
        const list = await listBaselines(modelId);
        setBaselines(list);
        if (list.length > 0) {
          const matched =
            preferredBaselineId && list.find((b) => b.id === preferredBaselineId);
          const last = list[list.length - 1];
          const chosen = matched ? matched.id : last?.id ?? null;
          setActiveBaselineId(chosen);
          return chosen;
        }
        setActiveBaselineId(null);
        return null;
      } catch (err: unknown) {
        setBaselines([]);
        setActiveBaselineId(null);
        setBaselinesError(err instanceof Error ? err.message : "加载基线列表失败");
        return null;
      } finally {
        setIsLoadingBaselines(false);
      }
    },
    []
  );

  // 初始化模型列表
  const loadModels = useCallback(async () => {
    try {
      setIsLoadingModels(true);
      setPageError(null);
      const data = await listModels();
      setModels(data);

      if (data.length > 0) {
        const useInitial = !initialQueryAppliedRef.current;
        initialQueryAppliedRef.current = true;
        const init = initialQueryRef.current;
        const target =
          (useInitial && init.modelId && data.find((m) => m.id === init.modelId)) ||
          (selectedModelIdRef.current &&
            data.find((m) => m.id === selectedModelIdRef.current)) ||
          data[0];

        if (target) {
          setSelectedModelId(target.id);
          await loadModelBaselines(
            target.id,
            useInitial ? init.baselineId || target.latest_baseline_id : target.latest_baseline_id
          );
        }
      } else {
        setSelectedModelId(null);
        setBaselines([]);
        setActiveBaselineId(null);
      }
    } catch (err: unknown) {
      setPageError(err instanceof Error ? err.message : "加载模型列表失败");
    } finally {
      setIsLoadingModels(false);
    }
  }, [loadModelBaselines]);

  useEffect(() => {
    void loadModels();
  }, [loadModels]);

  useEffect(() => {
    if (activeBaselineId) {
      void loadMetricsData(activeBaselineId, selectedRunId);
    } else {
      setMetrics(null);
      setMetricsError(null);
      setBaselineRuns([]);
    }
  }, [activeBaselineId, selectedRunId, loadMetricsData]);

  const handleSelectModel = async (modelId: string) => {
    setSelectedModelId(modelId);
    setSelectedRunId(null);
    setMetrics(null);
    setMetricsError(null);
    const target = models.find((m) => m.id === modelId);
    const chosen = await loadModelBaselines(modelId, target?.latest_baseline_id || null);
    syncUrlParams(modelId, chosen, null);
  };

  const handleSelectBaseline = (baselineId: string) => {
    setActiveBaselineId(baselineId);
    setSelectedRunId(null);
    syncUrlParams(selectedModelId, baselineId, null);
  };

  const handleSelectRun = (runIdVal: string) => {
    const nextRunId = runIdVal === "" ? null : runIdVal;
    setSelectedRunId(nextRunId);
    syncUrlParams(selectedModelId, activeBaselineId, nextRunId);
  };

  const activeBaseline = useMemo(
    () => baselines.find((b) => b.id === activeBaselineId) || null,
    [baselines, activeBaselineId]
  );

  // 将 previous.method_coverage 建为字典方便逐行比对
  const prevMethodMap = useMemo(() => {
    const map = new Map<string, MetricsRatio>();
    if (metrics?.previous) {
      metrics.previous.method_coverage.forEach((m) => {
        map.set(m.key, m.execution);
      });
    }
    return map;
  }, [metrics]);

  const reqExecDelta = useMemo(
    () =>
      metrics
        ? computeRatioDelta(
            metrics.requirement_coverage.execution,
            metrics.previous?.requirement_coverage
          )
        : null,
    [metrics]
  );

  const verdictTotal = useMemo(() => {
    if (!metrics?.verdicts) return 0;
    return (
      metrics.verdicts.PASS +
      metrics.verdicts.FAIL +
      metrics.verdicts.ERROR +
      metrics.verdicts.BLOCKED +
      metrics.verdicts.INCONCLUSIVE +
      metrics.verdicts.SKIPPED +
      metrics.verdicts.pending
    );
  }, [metrics]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="度量报告"
        description="依据 SPEC-008 统计受控基线的需求覆盖率、方法学覆盖度、六类有效判定分布与缺陷状态，并与上一次已完成运行对比变化趋势。"
        tag="M4 质量度量与评估"
        actions={
          <div className="flex items-center xl:justify-end gap-2 flex-wrap w-full xl:w-auto">
            {models.length > 0 && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-hairline bg-surface text-xs min-w-0 max-w-full">
                <Database className="w-3.5 h-3.5 text-muted shrink-0" aria-hidden="true" />
                <label htmlFor="metrics-model-select" className="sr-only">
                  选择约束模型
                </label>
                <select
                  id="metrics-model-select"
                  value={selectedModelId || ""}
                  onChange={(e) => void handleSelectModel(e.target.value)}
                  className="bg-transparent text-ink font-mono text-xs focus:outline-none cursor-pointer min-w-0 max-w-full truncate"
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      模型: {m.id.slice(0, 8)}... (
                      {m.latest_baseline_id ? `最新 ${m.latest_baseline_id}` : "未封版"})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {baselines.length > 0 && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-hairline bg-surface text-xs min-w-0 max-w-full">
                <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                <label htmlFor="metrics-baseline-select" className="sr-only">
                  选择需求基线
                </label>
                <select
                  id="metrics-baseline-select"
                  value={activeBaselineId || ""}
                  onChange={(e) => handleSelectBaseline(e.target.value)}
                  className="bg-transparent text-ink font-mono text-xs focus:outline-none cursor-pointer min-w-0 max-w-full truncate"
                >
                  {baselines.map((b) => (
                    <option key={b.id} value={b.id}>
                      基线: {b.id} {b.derived ? "(已推导)" : "(未推导)"}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {activeBaselineId && runsError ? (
              <div
                role="alert"
                title={runsError}
                className="flex items-center gap-2 px-2.5 py-1 rounded-md border border-[#e2b4b9] dark:border-[#6e2a30] bg-[#f7dcdc]/60 dark:bg-[#45191d]/60 text-xs text-[#a1202d] dark:text-[#ff9b9b] shrink-0"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">运行列表加载失败</span>
                <button
                  type="button"
                  onClick={() => void loadRunsList(activeBaselineId)}
                  disabled={isRetryingRuns}
                  aria-label="重试加载运行列表"
                  className="underline font-semibold text-ink hover:opacity-80 disabled:opacity-50 whitespace-nowrap"
                >
                  {isRetryingRuns ? "重试中..." : "重试"}
                </button>
              </div>
            ) : (
              activeBaselineId &&
              baselineRuns.length > 0 && (
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-hairline bg-surface text-xs min-w-0 max-w-full">
                  <History className="w-3.5 h-3.5 text-muted shrink-0" aria-hidden="true" />
                  <label htmlFor="metrics-run-select" className="sr-only">
                    选择统计运行记录
                  </label>
                  <select
                    id="metrics-run-select"
                    value={selectedRunId || ""}
                    onChange={(e) => handleSelectRun(e.target.value)}
                    className="bg-transparent text-ink font-mono text-xs focus:outline-none cursor-pointer min-w-0 max-w-full truncate"
                  >
                    <option value="">默认最新已完成运行</option>
                    {baselineRuns.map((run) => (
                      <option key={run.id} value={run.id}>
                        运行 #{run.id.slice(0, 8)} (
                        {run.status === "finished"
                          ? "已完成"
                          : run.status === "aborted"
                          ? "已中止"
                          : "运行中"}
                        )
                      </option>
                    ))}
                  </select>
                </div>
              )
            )}

            <button
              type="button"
              onClick={() =>
                activeBaselineId
                  ? void loadMetricsData(activeBaselineId, selectedRunId)
                  : void loadModels()
              }
              disabled={isLoadingModels || isLoadingMetrics}
              aria-label="刷新度量报告"
              className="h-9 px-3 rounded-md border border-hairline bg-canvas text-ink text-xs font-medium hover:bg-surface-card inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              <RefreshCw
                className={cn(
                  "w-3.5 h-3.5 text-muted",
                  (isLoadingModels || isLoadingMetrics) && "animate-spin"
                )}
                aria-hidden="true"
              />
              <span>刷新度量</span>
            </button>
          </div>
        }
      />

      {/* 模型加载失败报错 */}
      {pageError && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-hairline bg-surface-card flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2 text-[#a1202d] dark:text-[#ff9b9b]">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>模型列表加载失败：{pageError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadModels()}
            className="h-8 px-3 rounded border border-hairline bg-canvas text-ink font-medium hover:bg-surface-strong inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>重试加载模型</span>
          </button>
        </div>
      )}

      {/* 基线列表加载失败报错 */}
      {baselinesError && selectedModelId && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-hairline bg-surface-card flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2 text-[#a1202d] dark:text-[#ff9b9b]">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>基线列表加载失败：{baselinesError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadModelBaselines(selectedModelId)}
            className="h-8 px-3 rounded border border-hairline bg-canvas text-ink font-medium hover:bg-surface-strong inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>重试加载基线</span>
          </button>
        </div>
      )}

      {/* 加载模型中 */}
      {isLoadingModels && models.length === 0 && (
        <div className="rounded-xl border border-hairline bg-surface-card p-12 flex items-center justify-center gap-2 text-xs font-mono text-muted">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          <span>正在加载模型与受控基线...</span>
        </div>
      )}

      {/* 空状态 1：暂无模型 */}
      {!isLoadingModels && !pageError && models.length === 0 && (
        <div className="rounded-xl border border-hairline bg-surface-card p-6">
          <EmptyState
            icon={Database}
            title="暂无可用的约束模型"
            description="质量度量依赖受控需求基线及其用例推导与测试执行记录。请先前往「需求评审」工作台导入约束模型。"
            action={
              <Link
                to="/requirements"
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary-hover"
              >
                <span>前往需求评审工作台</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            }
          />
        </div>
      )}

      {/* 空状态 2：模型下尚无基线 */}
      {!isLoadingModels &&
        !isLoadingBaselines &&
        !baselinesError &&
        selectedModelId &&
        baselines.length === 0 && (
          <div className="rounded-xl border border-hairline bg-surface-card p-6">
            <EmptyState
              icon={ShieldCheck}
              title="当前模型尚未建立需求基线"
              description="度量报告基于已封版的受控基线生成。请先在「需求评审」工作台完成约束审批并建立基线。"
              action={
                <Link
                  to={`/requirements?id=${selectedModelId}`}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary-hover"
                >
                  <span>前往需求评审建立基线</span>
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              }
            />
          </div>
        )}

      {/* 度量接口加载中 */}
      {activeBaselineId && isLoadingMetrics && !metrics && (
        <div className="rounded-xl border border-hairline bg-surface-card p-12 flex items-center justify-center gap-2 text-xs font-mono text-muted">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          <span>正在统计基线 {activeBaselineId} 的质量度量指标...</span>
        </div>
      )}

      {/* 度量接口加载失败报错（绝不渲染为 0%） */}
      {activeBaselineId && metricsError && (
        <div className="rounded-xl border border-hairline bg-surface-card p-6">
          <EmptyState
            icon={AlertCircle}
            title={
              metricsError.status === 404
                ? "未找到指定基线或运行记录（HTTP 404）"
                : "度量报告加载失败"
            }
            description={metricsError.message}
            hint="系统严格遵循真实性准则，接口请求失败时不会展示 0% 或模拟数据。"
            action={
              <div className="flex items-center gap-2 flex-wrap justify-center">
                {selectedRunId && (
                  <button
                    type="button"
                    onClick={() => handleSelectRun("")}
                    className="h-9 px-3.5 rounded-md border border-hairline bg-canvas text-ink text-xs font-semibold hover:bg-surface-strong"
                  >
                    切回默认运行
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void loadMetricsData(activeBaselineId, selectedRunId)}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md border border-hairline bg-canvas text-xs font-semibold text-ink hover:bg-surface-strong"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>重试加载度量</span>
                </button>
              </div>
            }
          />
        </div>
      )}

      {/* 度量报告主体 */}
      {metrics && !metricsError && (
        <div className="space-y-6">
          {/* 1. 运行上下文 / 无运行状态提示条 */}
          {metrics.run_id === null ? (
            <div
              role="status"
              className="p-4 rounded-xl border border-[#d6bc82] dark:border-[#634f25] bg-[#f5e9cc]/60 dark:bg-[#3a2e14]/60 flex flex-wrap items-start justify-between gap-3 text-xs"
            >
              <div className="space-y-1 max-w-3xl">
                <div className="flex items-center gap-2 font-semibold text-[#835600] dark:text-[#efc46b]">
                  <Info className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    当前基线尚无可用的测试运行记录，只显示设计层面的覆盖率与基线缺陷状态（UC14 扩展 1a）
                  </span>
                </div>
                <p className="text-body pl-6 leading-relaxed">
                  基线 <code className="font-mono text-ink">{metrics.baseline_id}</code>{" "}
                  尚未完成至少包含一条执行记录的测试运行，因此执行层面覆盖率、六类判定分布、本次新增缺陷数及上一次运行对比暂为空（接口返回{" "}
                  <code className="font-mono text-ink">null</code>）。
                </p>
              </div>
              <Link
                to={`/execution?model_id=${selectedModelId || ""}&baseline=${encodeURIComponent(
                  metrics.baseline_id
                )}`}
                className="h-9 px-3.5 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>前往执行页发起运行</span>
              </Link>
            </div>
          ) : (
            <div
              role="status"
              className="p-3.5 rounded-xl border border-hairline bg-surface-card flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono font-semibold text-ink">
                  统计基准: 基线 {metrics.baseline_id}
                </span>
                <span className="text-hairline">|</span>
                <span className="font-mono text-ink">
                  当前运行 #{metrics.run_id.slice(0, 8)}
                </span>
                <span className="text-hairline">|</span>
                {metrics.previous ? (
                  <span className="font-mono text-muted">
                    对比基准: 上一次已完成运行{" "}
                    <strong className="text-ink">
                      #{metrics.previous.run_id.slice(0, 8)}
                    </strong>
                  </span>
                ) : (
                  <span className="text-muted">暂无更早的已完成运行可供对比</span>
                )}
              </div>

              <Link
                to={`/execution?model_id=${selectedModelId || ""}&baseline=${encodeURIComponent(
                  metrics.baseline_id
                )}&run_id=${encodeURIComponent(metrics.run_id)}`}
                className="text-xs font-medium text-ink hover:underline inline-flex items-center gap-1 shrink-0"
              >
                <span>在执行页查看该次运行明细</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}

          {activeBaseline && !activeBaseline.derived && (
            <div
              role="status"
              className="p-3.5 rounded-xl border border-hairline bg-surface flex flex-wrap items-center justify-between gap-2 text-xs text-muted"
            >
              <span>
                基线 <code className="font-mono text-ink">{metrics.baseline_id}</code>{" "}
                尚未执行 M1 黑盒推导，因此设计层面已覆盖项数为 0（分母仍按快照总数统计）。
              </span>
              <Link
                to={`/test-design?model_id=${selectedModelId || ""}&baseline=${encodeURIComponent(
                  metrics.baseline_id
                )}`}
                className="font-semibold text-ink hover:underline inline-flex items-center gap-1"
              >
                <span>前往测试设计页推导</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}

          {/* 2. 需求覆盖率（设计层面 vs 执行层面 + 口径说明 + 与上次运行对比） */}
          <section
            aria-label="需求覆盖率度量"
            className="grid grid-cols-1 lg:grid-cols-2 gap-5"
          >
            {/* 设计层面需求覆盖率 */}
            <div className="rounded-xl border border-hairline bg-surface-card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-hairline">
                <h2 className="font-serif font-semibold text-base text-ink">
                  需求覆盖率（设计层面）
                </h2>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface border border-hairline text-muted">
                  设计态覆盖
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-3 flex-wrap">
                <div className="font-mono font-bold text-3xl text-ink tabular-nums">
                  {formatRatioPercent(metrics.requirement_coverage.design.ratio)}
                </div>
                <div className="font-mono text-xs text-muted tabular-nums">
                  已覆盖{" "}
                  <strong className="text-ink">
                    {metrics.requirement_coverage.design.covered}
                  </strong>{" "}
                  / {metrics.requirement_coverage.design.total} 条需求
                  {metrics.requirement_coverage.design.ratio !== null && (
                    <span className="ml-2">
                      ({metrics.requirement_coverage.design.ratio})
                    </span>
                  )}
                </div>
              </div>

              <div className="h-2 rounded-full bg-surface overflow-hidden border border-hairline">
                <div
                  className="h-full bg-primary transition-all duration-300"
                  style={{
                    width: `${getRatioWidthPercent(metrics.requirement_coverage.design)}%`,
                  }}
                />
              </div>

              <p className="p-2.5 rounded-lg bg-surface border border-hairline text-xs text-body leading-relaxed">
                <span className="text-muted font-medium mr-1">口径说明：</span>
                {metrics.requirement_coverage.design.definition}
              </p>
            </div>

            {/* 执行层面需求覆盖率 */}
            <div className="rounded-xl border border-hairline bg-surface-card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-hairline flex-wrap">
                <h2 className="font-serif font-semibold text-base text-ink">
                  需求覆盖率（执行层面）
                </h2>
                {reqExecDelta ? (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded border tabular-nums",
                      reqExecDelta.trend === "up"
                        ? "bg-[#e1eee3] text-[#2e7346] border-[#b8d7be] dark:bg-[#1f3326] dark:text-[#86d19f] dark:border-[#2d4d38]"
                        : reqExecDelta.trend === "down"
                        ? "bg-[#f7dcdc] text-[#a1202d] border-[#e2b4b9] dark:bg-[#45191d] dark:text-[#ff9b9b] dark:border-[#6e2a30]"
                        : "bg-surface text-muted border-hairline"
                    )}
                  >
                    {reqExecDelta.trend === "up" && (
                      <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                    )}
                    {reqExecDelta.trend === "down" && (
                      <ArrowDownRight className="w-3 h-3" aria-hidden="true" />
                    )}
                    {reqExecDelta.trend === "flat" && (
                      <Minus className="w-3 h-3" aria-hidden="true" />
                    )}
                    <span>{reqExecDelta.text}</span>
                  </span>
                ) : (
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface border border-hairline text-muted">
                    {metrics.requirement_coverage.execution ? "执行态覆盖" : "暂无可用运行"}
                  </span>
                )}
              </div>

              {metrics.requirement_coverage.execution ? (
                <>
                  <div className="flex items-baseline justify-between gap-3 flex-wrap">
                    <div className="font-mono font-bold text-3xl text-ink tabular-nums">
                      {formatRatioPercent(metrics.requirement_coverage.execution.ratio)}
                    </div>
                    <div className="font-mono text-xs text-muted tabular-nums">
                      已验证{" "}
                      <strong className="text-ink">
                        {metrics.requirement_coverage.execution.covered}
                      </strong>{" "}
                      / {metrics.requirement_coverage.execution.total} 条需求
                      {metrics.requirement_coverage.execution.ratio !== null && (
                        <span className="ml-2">
                          ({metrics.requirement_coverage.execution.ratio})
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="h-2 rounded-full bg-surface overflow-hidden border border-hairline">
                    <div
                      className="h-full bg-[#2e7346] dark:bg-[#86d19f] transition-all duration-300"
                      style={{
                        width: `${getRatioWidthPercent(
                          metrics.requirement_coverage.execution
                        )}%`,
                      }}
                    />
                  </div>

                  <p className="p-2.5 rounded-lg bg-surface border border-hairline text-xs text-body leading-relaxed">
                    <span className="text-muted font-medium mr-1">口径说明：</span>
                    {metrics.requirement_coverage.execution.definition}
                  </p>
                </>
              ) : (
                <div className="p-4 rounded-lg border border-dashed border-hairline bg-surface text-xs text-muted leading-relaxed">
                  暂无包含执行记录的已完成运行，执行层面需求覆盖率暂不计算（只提供上方设计层面覆盖率）。
                </div>
              )}
            </div>
          </section>

          {/* 3. 方法学覆盖率（5 行方法学覆盖项、口径与对比） */}
          <section
            aria-label="方法学覆盖率明细"
            className="rounded-xl border border-hairline bg-surface-card p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-primary" aria-hidden="true" />
                <h2 className="font-serif font-semibold text-base text-ink">
                  方法学覆盖率明细（SPEC-008 §4）
                </h2>
              </div>
              <span className="text-xs text-muted">
                划分、边界点、判定规则、状态迁移与非法事件五类覆盖项
              </span>
            </div>

            <div className="space-y-3">
              {metrics.method_coverage.map((row) => {
                const prevExec = prevMethodMap.get(row.key);
                const execDelta = computeRatioDelta(row.execution, prevExec);

                return (
                  <div
                    key={row.key}
                    className="p-4 rounded-lg border border-hairline bg-canvas space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <MethodBadge method={row.method} />
                        <span className="font-serif font-semibold text-sm text-ink">
                          {row.item}
                        </span>
                        <span className="font-mono text-[11px] text-muted">
                          ({row.key})
                        </span>
                      </div>

                      {execDelta && (
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded border tabular-nums",
                            execDelta.trend === "up"
                              ? "bg-[#e1eee3] text-[#2e7346] border-[#b8d7be] dark:bg-[#1f3326] dark:text-[#86d19f] dark:border-[#2d4d38]"
                              : execDelta.trend === "down"
                              ? "bg-[#f7dcdc] text-[#a1202d] border-[#e2b4b9] dark:bg-[#45191d] dark:text-[#ff9b9b] dark:border-[#6e2a30]"
                              : "bg-surface text-muted border-hairline"
                          )}
                        >
                          {execDelta.text}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* 设计层面 */}
                      <div className="p-3 rounded-lg border border-hairline bg-surface space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-muted">设计层面</span>
                          <span className="font-mono font-bold text-ink tabular-nums">
                            {formatRatioPercent(row.design.ratio)}{" "}
                            <span className="font-normal text-muted">
                              ({row.design.covered} / {row.design.total})
                            </span>
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-canvas overflow-hidden border border-hairline">
                          <div
                            className="h-full bg-primary transition-all duration-300"
                            style={{ width: `${getRatioWidthPercent(row.design)}%` }}
                          />
                        </div>
                        <p className="text-[11px] text-muted leading-relaxed">
                          口径：{row.design.definition}
                        </p>
                      </div>

                      {/* 执行层面 */}
                      <div className="p-3 rounded-lg border border-hairline bg-surface space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-muted">执行层面</span>
                          {row.execution ? (
                            <span className="font-mono font-bold text-ink tabular-nums">
                              {formatRatioPercent(row.execution.ratio)}{" "}
                              <span className="font-normal text-muted">
                                ({row.execution.covered} / {row.execution.total})
                              </span>
                            </span>
                          ) : (
                            <span className="font-mono text-[11px] text-muted">
                              —（未运行）
                            </span>
                          )}
                        </div>
                        {row.execution ? (
                          <>
                            <div className="h-1.5 rounded-full bg-canvas overflow-hidden border border-hairline">
                              <div
                                className="h-full bg-[#2e7346] dark:bg-[#86d19f] transition-all duration-300"
                                style={{
                                  width: `${getRatioWidthPercent(row.execution)}%`,
                                }}
                              />
                            </div>
                            <p className="text-[11px] text-muted leading-relaxed">
                              口径：{row.execution.definition}
                            </p>
                          </>
                        ) : (
                          <p className="text-[11px] text-muted leading-relaxed">
                            当前尚无可用运行记录，仅展示左侧设计层面覆盖率。
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 4. 底部双栏：左栏「六类判定结论分布」，右栏「基线缺陷统计」 */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* 六类判定结论分布 (7/12) */}
            <section
              aria-label="运行判定结论统计"
              className="lg:col-span-7 rounded-xl border border-hairline bg-surface-card p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-primary" aria-hidden="true" />
                  <h2 className="font-serif font-semibold text-base text-ink">
                    判定结论分布（有效结论）
                  </h2>
                </div>
                {metrics.verdicts && (
                  <span className="font-mono text-xs text-muted tabular-nums">
                    合计 {verdictTotal} 条
                  </span>
                )}
              </div>

              {metrics.verdicts ? (
                <div className="space-y-4">
                  {/* 分段比例条 */}
                  {verdictTotal > 0 && (
                    <div
                      className="h-3 rounded-full overflow-hidden flex bg-surface border border-hairline"
                      aria-hidden="true"
                    >
                      {VERDICT_ORDER.map((code) => {
                        const count = metrics.verdicts?.[code] ?? 0;
                        if (count <= 0) return null;
                        const pct = (count / verdictTotal) * 100;
                        return (
                          <div
                            key={code}
                            style={{
                              width: `${pct}%`,
                              backgroundColor: (
                                resolvedTheme === "dark"
                                  ? VERDICT_CONFIG[code].badgeStyle.dark
                                  : VERDICT_CONFIG[code].badgeStyle.light
                              ).color,
                            }}
                            title={`${code}: ${count} (${pct.toFixed(1)}%)`}
                          />
                        );
                      })}
                    </div>
                  )}

                  {/* 六类结论数字明细（FAIL 排第一位） */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {VERDICT_ORDER.map((code) => {
                      const count = metrics.verdicts?.[code] ?? 0;
                      const prevCount = metrics.previous?.verdicts[code];
                      const deltaStr = computeCountDelta(count, prevCount);

                      return (
                        <div
                          key={code}
                          className={cn(
                            "flex items-center justify-between gap-2 p-2.5 rounded-lg border border-hairline bg-canvas",
                            code === "FAIL" &&
                              count > 0 &&
                              "border-l-[4px] border-l-[#a1202d] dark:border-l-[#ff9b9b]"
                          )}
                        >
                          <VerdictBadge code={code} size="sm" />
                          <div className="flex items-baseline gap-2 font-mono tabular-nums">
                            <span className="font-bold text-sm text-ink">{count}</span>
                            {deltaStr && (
                              <span className="text-[11px] text-muted">
                                (上次 {deltaStr})
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* pending 待判定单独用中性样式展示 */}
                  {metrics.verdicts.pending > 0 && (
                    <div className="flex items-center justify-between p-2.5 rounded-lg border border-dashed border-hairline bg-surface text-xs font-mono">
                      <span className="inline-flex items-center gap-1.5 text-muted font-sans">
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>待判定 (pending)</span>
                      </span>
                      <span className="font-bold text-ink tabular-nums">
                        {metrics.verdicts.pending}
                      </span>
                    </div>
                  )}

                  {metrics.verdicts_definition && (
                    <p className="p-2.5 rounded-lg bg-surface border border-hairline text-xs text-body leading-relaxed">
                      <span className="text-muted font-medium mr-1">口径说明：</span>
                      {metrics.verdicts_definition}
                    </p>
                  )}
                </div>
              ) : (
                <div className="p-6 rounded-lg border border-dashed border-hairline bg-surface text-xs text-muted text-center leading-relaxed">
                  当前基线暂无可用测试运行，未产生运行判定结论分布（接口返回 verdicts: null）。
                </div>
              )}
            </section>

            {/* 缺陷统计 (5/12) */}
            <section
              aria-label="缺陷统计"
              className="lg:col-span-5 rounded-xl border border-hairline bg-surface-card p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
                <div className="flex items-center gap-2">
                  <Bug className="w-4 h-4 text-ink" aria-hidden="true" />
                  <h2 className="font-serif font-semibold text-base text-ink">
                    基线缺陷统计（SPEC-008 §5）
                  </h2>
                </div>
                <span className="font-mono text-xs text-muted">
                  未关闭: <strong className="text-ink">{metrics.defects.open}</strong>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-lg border border-hairline bg-canvas space-y-1">
                  <span className="text-[11px] text-muted block">本次运行产生缺陷</span>
                  <div className="font-mono font-bold text-xl text-ink tabular-nums">
                    {metrics.defects.created_in_run === null
                      ? "—"
                      : metrics.defects.created_in_run}
                  </div>
                  <span className="text-[11px] text-muted block">
                    {metrics.defects.created_in_run === null
                      ? "暂无可用运行"
                      : "经 detects 边检出"}
                  </span>
                </div>

                <div className="p-3 rounded-lg border border-hairline bg-canvas space-y-1">
                  <span className="text-[11px] text-muted block">基线未关闭缺陷</span>
                  <div className="font-mono font-bold text-xl text-ink tabular-nums">
                    {metrics.defects.open}
                  </div>
                  <span className="text-[11px] text-muted block">
                    待确认 + 已确认总计
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-medium text-muted block">
                  基线全量缺陷状态分布（按查询时刻）
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {DEFECT_STATUS_ORDER.map((status) => (
                    <div
                      key={status}
                      className="flex items-center justify-between p-2 rounded-lg border border-hairline bg-canvas"
                    >
                      <DefectStatusBadge status={status} />
                      <span className="font-mono text-xs font-bold text-ink tabular-nums">
                        {metrics.defects.by_status[status]}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <p className="p-2.5 rounded-lg bg-surface border border-hairline text-xs text-body leading-relaxed">
                <span className="text-muted font-medium mr-1">口径说明：</span>
                {metrics.defects.definition}
              </p>
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
