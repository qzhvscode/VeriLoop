import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useSearchParams, Link } from "react-router-dom";
import {
  GitCompareArrows,
  Database,
  ShieldCheck,
  RefreshCw,
  Loader2,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Play,
  Layers,
  Bug,
  CheckCircle2,
  FileDiff,
  ChevronRight,
  Search,
  FlaskConical,
} from "lucide-react";
import {
  listModels,
  listBaselines,
  type ModelSummary,
  type BaselineSummary,
} from "@/api/models";
import {
  getBaselineImpact,
  type ImpactResponse,
  type ChangeGroup,
  type ChangeKind,
} from "@/api/trace";
import { startRun, type TestRun } from "@/api/runs";
import { ApiError } from "@/api/client";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { DefectStatusBadge } from "@/components/execution/DefectStatusBadge";
import { RunStatusBadge } from "@/components/execution/RunStatusBadge";
import { cn } from "@/lib/utils";

const CHANGE_GROUP_LABELS: Record<ChangeGroup, string> = {
  requirement: "业务需求",
  variable: "约束变量",
  domain: "字段域划分",
  decision_table: "判定表",
  state_machine: "状态机",
  outcome: "预期结果",
  observation: "观察量",
};

const CHANGE_KIND_STYLE: Record<
  ChangeKind,
  { label: string; badgeClass: string }
> = {
  added: {
    label: "新增",
    badgeClass:
      "bg-[#e1eee3] text-[#2e7346] border-[#b8d7be] dark:bg-[#1f3326] dark:text-[#86d19f] dark:border-[#2d4d38]",
  },
  modified: {
    label: "修改",
    badgeClass:
      "bg-[#f5e9cc] text-[#835600] border-[#d6bc82] dark:bg-[#3a2e14] dark:text-[#efc46b] dark:border-[#634f25]",
  },
  removed: {
    label: "删除",
    badgeClass:
      "bg-[#f7dcdc] text-[#a1202d] border-[#e2b4b9] dark:bg-[#45191d] dark:text-[#ff9b9b] dark:border-[#6e2a30]",
  },
};

function pickDefaultBaselinePair(
  baselines: BaselineSummary[],
  preferredTo?: string | null,
  preferredFrom?: string | null
): { fromId: string | null; toId: string | null } {
  if (baselines.length === 0) return { fromId: null, toId: null };
  if (baselines.length === 1) return { fromId: null, toId: baselines[0]?.id ?? null };

  const matchedTo =
    (preferredTo && baselines.find((b) => b.id === preferredTo)) ||
    baselines[baselines.length - 1];
  const toId = matchedTo?.id ?? null;

  const matchedFrom =
    (preferredFrom &&
      preferredFrom !== toId &&
      baselines.find((b) => b.id === preferredFrom)) ||
    (matchedTo?.parent &&
      matchedTo.parent !== toId &&
      baselines.find((b) => b.id === matchedTo.parent)) ||
    baselines.find((b) => b.id !== toId);

  return {
    fromId: matchedFrom?.id ?? null,
    toId,
  };
}

/**
 * 需求变更影响分析工作台（T15.5 第 3 条，对齐 SPEC-007 与 docs/api/openapi.yaml）
 * - 纯只读加载与分析：页面打开仅调用 GET 接口查询模型、基线与影响分析结果
 * - 支持选择同模型任意两条不同基线及可选深度上限，展示变更条目、受影响约束/缺陷与可疑用例路径
 * - 返回 HTTP 501 时展示「影响分析尚未实现」空状态，绝不展示示例数据
 * - 点击「在新基线上回归」时复用 POST /api/baselines/{id}/runs（传入 regression_case_ids）
 */
export const ImpactAnalysisPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQueryRef = useRef({
    modelId: searchParams.get("model_id") || searchParams.get("id"),
    toId: searchParams.get("to") || searchParams.get("baseline"),
    fromId: searchParams.get("against") || searchParams.get("from"),
    maxDepth: searchParams.get("max_depth") || "",
  });
  const initialQueryAppliedRef = useRef(false);

  // 模型与基线选择
  const [models, setModels] = useState<ModelSummary[]>([]);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(
    initialQueryRef.current.modelId
  );
  const [baselines, setBaselines] = useState<BaselineSummary[]>([]);
  const [fromBaselineId, setFromBaselineId] = useState<string | null>(
    initialQueryRef.current.fromId
  );
  const [toBaselineId, setToBaselineId] = useState<string | null>(
    initialQueryRef.current.toId
  );
  const [maxDepthInput, setMaxDepthInput] = useState<string>(initialQueryRef.current.maxDepth);

  // 加载与报错状态
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [isLoadingBaselines, setIsLoadingBaselines] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [baselinesError, setBaselinesError] = useState<string | null>(null);

  // 影响分析结果与特殊状态
  const [impactResult, setImpactResult] = useState<ImpactResponse | null>(null);
  const [impactNotImplemented, setImpactNotImplemented] = useState(false);
  const [impactError, setImpactError] = useState<{ status?: number; message: string } | null>(
    null
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  // 列表筛选
  const [caseStatusFilter, setCaseStatusFilter] = useState<"all" | "affected" | "obsolete">("all");
  const [caseSearchQuery, setCaseSearchQuery] = useState("");

  // 回归执行状态
  const [isStartingRegression, setIsStartingRegression] = useState(false);
  const [regressionError, setRegressionError] = useState<string | null>(null);
  const [regressionRun, setRegressionRun] = useState<TestRun | null>(null);

  const selectedModelIdRef = useRef(selectedModelId);
  selectedModelIdRef.current = selectedModelId;

  // 执行影响分析 GET 查询
  const fetchImpact = useCallback(
    async (newId: string, oldId: string, rawDepth: string) => {
      if (!newId || !oldId) return;
      if (newId === oldId) {
        setValidationError("旧基线与新基线不能相同，请选择两份不同的需求基线进行对比");
        setImpactResult(null);
        setImpactError(null);
        setImpactNotImplemented(false);
        return;
      }

      const trimmedDepth = rawDepth.trim();
      let parsedDepth: number | null = null;
      if (trimmedDepth !== "") {
        if (!/^\d+$/.test(trimmedDepth)) {
          setValidationError("最大深度（max_depth）必须为非负整数");
          return;
        }
        parsedDepth = Number(trimmedDepth);
      }

      setValidationError(null);
      setIsAnalyzing(true);
      setImpactError(null);
      setImpactNotImplemented(false);
      setRegressionError(null);
      setRegressionRun(null);

      try {
        const res = await getBaselineImpact(newId, {
          against: oldId,
          max_depth: parsedDepth,
        });
        setImpactResult(res);
      } catch (err: unknown) {
        setImpactResult(null);
        if (err instanceof ApiError) {
          if (err.status === 501) {
            setImpactNotImplemented(true);
          } else {
            setImpactError({
              status: err.status,
              message: err.message || "影响分析查询失败",
            });
          }
        } else {
          setImpactError({
            message: err instanceof Error ? err.message : "影响分析查询失败",
          });
        }
      } finally {
        setIsAnalyzing(false);
      }
    },
    []
  );

  // 加载指定模型的基线列表
  const loadModelBaselines = useCallback(
    async (modelId: string, preferredTo?: string | null, preferredFrom?: string | null) => {
      try {
        setIsLoadingBaselines(true);
        setBaselinesError(null);
        const list = await listBaselines(modelId);
        setBaselines(list);
        const pair = pickDefaultBaselinePair(list, preferredTo, preferredFrom);
        setToBaselineId(pair.toId);
        setFromBaselineId(pair.fromId);
        return pair;
      } catch (err: unknown) {
        setBaselines([]);
        setToBaselineId(null);
        setFromBaselineId(null);
        setBaselinesError(err instanceof Error ? err.message : "加载基线列表失败");
        return { fromId: null, toId: null };
      } finally {
        setIsLoadingBaselines(false);
      }
    },
    []
  );

  // 加载模型列表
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
            useInitial ? init.toId : null,
            useInitial ? init.fromId : null
          );
        }
      } else {
        setSelectedModelId(null);
        setBaselines([]);
        setToBaselineId(null);
        setFromBaselineId(null);
      }
    } catch (err: unknown) {
      setPageError(err instanceof Error ? err.message : "加载模型列表失败");
    } finally {
      setIsLoadingModels(false);
    }
  }, [loadModelBaselines]);

  useEffect(() => {
    loadModels();
  }, [loadModels]);

  // 基线就绪且两份不同时自动发起只读 GET 影响分析；选成同一基线时立即提示校验错误
  useEffect(() => {
    if (toBaselineId && fromBaselineId && toBaselineId !== fromBaselineId) {
      setValidationError(null);
      void fetchImpact(toBaselineId, fromBaselineId, maxDepthInput);
    } else {
      setImpactResult(null);
      setImpactNotImplemented(false);
      setImpactError(null);
      if (toBaselineId && fromBaselineId && toBaselineId === fromBaselineId) {
        setValidationError("旧基线与新基线不能相同，请选择两份不同的需求基线进行对比");
      } else {
        setValidationError(null);
      }
    }
    // 仅在切换基线或模型时自动刷新，max_depth 手动点击分析或提交触发
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toBaselineId, fromBaselineId, fetchImpact]);

  const syncUrlParams = (modelId: string | null, toId: string | null, fromId: string | null) => {
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      if (modelId) p.set("model_id", modelId);
      else p.delete("model_id");
      if (toId) p.set("to", toId);
      else p.delete("to");
      if (fromId) p.set("against", fromId);
      else p.delete("against");
      return p;
    });
  };

  const handleSelectModel = async (modelId: string) => {
    setSelectedModelId(modelId);
    setImpactResult(null);
    setImpactError(null);
    setImpactNotImplemented(false);
    setValidationError(null);
    setRegressionRun(null);
    setRegressionError(null);
    const pair = await loadModelBaselines(modelId);
    syncUrlParams(modelId, pair.toId, pair.fromId);
  };

  const handleAnalyzeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!toBaselineId || !fromBaselineId) return;
    syncUrlParams(selectedModelId, toBaselineId, fromBaselineId);
    void fetchImpact(toBaselineId, fromBaselineId, maxDepthInput);
  };

  // 在新基线上发起选择性回归（POST /api/baselines/{id}/runs，带 case_ids）
  const handleStartRegression = async () => {
    if (!impactResult || impactResult.regression_case_ids.length === 0 || isStartingRegression) {
      return;
    }
    try {
      setIsStartingRegression(true);
      setRegressionError(null);
      const run = await startRun(impactResult.to_baseline, impactResult.regression_case_ids);
      setRegressionRun(run);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        if (err.status === 503) {
          setRegressionError(
            `未配置靶场实例地址（HTTP 503：${err.message || "未配置靶场地址"}）。系统绝不伪造运行结果，请配置靶场后重试。`
          );
        } else if (err.status === 409) {
          setRegressionError(`无法发起回归运行（HTTP 409）：${err.message}`);
        } else {
          setRegressionError(`回归运行失败（HTTP ${err.status}）：${err.message}`);
        }
      } else {
        setRegressionError(err instanceof Error ? err.message : "发起回归运行失败");
      }
    } finally {
      setIsStartingRegression(false);
    }
  };

  const filteredSuspiciousCases = useMemo(() => {
    if (!impactResult) return [];
    const q = caseSearchQuery.trim().toLowerCase();
    return impactResult.suspicious_cases.filter((sc) => {
      if (caseStatusFilter !== "all" && sc.status !== caseStatusFilter) return false;
      if (q) {
        const idMatch = sc.id.toLowerCase().includes(q);
        const pathMatch = sc.path.some((p) => p.toLowerCase().includes(q));
        return idMatch || pathMatch;
      }
      return true;
    });
  }, [impactResult, caseStatusFilter, caseSearchQuery]);

  const changeStats = useMemo(() => {
    if (!impactResult) return { added: 0, modified: 0, removed: 0 };
    return impactResult.changes.reduce(
      (acc, c) => {
        acc[c.change] += 1;
        return acc;
      },
      { added: 0, modified: 0, removed: 0 }
    );
  }, [impactResult]);

  const suspiciousStats = useMemo(() => {
    if (!impactResult) return { affected: 0, obsolete: 0 };
    return impactResult.suspicious_cases.reduce(
      (acc, sc) => {
        acc[sc.status] += 1;
        return acc;
      },
      { affected: 0, obsolete: 0 }
    );
  }, [impactResult]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="影响分析"
        description="对比同模型两份需求基线的内容差异，沿追溯图与依赖关系识别受影响约束、可疑用例及影响路径，并生成新基线选择性回归清单。"
        tag="M3 变更影响引擎"
        actions={
          <div className="flex items-center xl:justify-end gap-2 flex-wrap w-full xl:w-auto">
            {models.length > 0 && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-hairline bg-surface text-xs min-w-0 max-w-full">
                <Database className="w-3.5 h-3.5 text-muted shrink-0" aria-hidden="true" />
                <label htmlFor="impact-model-select" className="sr-only">
                  选择约束模型
                </label>
                <select
                  id="impact-model-select"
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

            <button
              type="button"
              onClick={() => void loadModels()}
              disabled={isLoadingModels}
              className="h-9 px-3 rounded-md border border-hairline bg-canvas text-ink text-xs font-medium hover:bg-surface-card inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              <RefreshCw
                className={cn("w-3.5 h-3.5 text-muted", isLoadingModels && "animate-spin")}
                aria-hidden="true"
              />
              <span>刷新基线</span>
            </button>
          </div>
        }
      />

      {/* 模型加载失败报错（附重试） */}
      {pageError && (
        <div
          role="alert"
          className="p-3.5 rounded-lg border border-hairline bg-surface-card flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2 text-[#a1202d] dark:text-[#ff9b9b]">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{pageError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadModels()}
            className="h-8 px-3 rounded border border-hairline bg-canvas text-ink text-xs font-medium hover:bg-surface-strong inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>重试加载模型</span>
          </button>
        </div>
      )}

      {/* 基线列表加载失败报错（附重试） */}
      {baselinesError && selectedModelId && (
        <div
          role="alert"
          className="p-3.5 rounded-lg border border-hairline bg-surface-card flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2 text-[#a1202d] dark:text-[#ff9b9b]">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>基线列表加载失败：{baselinesError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadModelBaselines(selectedModelId)}
            className="h-8 px-3 rounded border border-hairline bg-canvas text-ink text-xs font-medium hover:bg-surface-strong inline-flex items-center gap-1.5"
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
          <span>正在加载模型与基线信息...</span>
        </div>
      )}

      {/* 空状态 1：暂无模型 */}
      {!isLoadingModels && !pageError && models.length === 0 && (
        <div className="rounded-xl border border-hairline bg-surface-card p-6">
          <EmptyState
            icon={Database}
            title="暂无可用的约束模型"
            description="请先在「需求评审」工作台导入约束模型 YAML 并建立至少两份需求基线，再开展变更影响分析。"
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

      {/* 空状态 2：模型下基线不足两份 */}
      {!isLoadingModels &&
        !isLoadingBaselines &&
        !baselinesError &&
        selectedModelId &&
        baselines.length < 2 && (
          <div className="rounded-xl border border-hairline bg-surface-card p-6">
            <EmptyState
              icon={GitCompareArrows}
              title="至少需要两份基线才能对比变更影响"
              description={
                baselines.length === 1
                  ? `当前模型仅建立了 1 份需求基线（${baselines[0]?.id}），尚无用于对比差异的历史版本。`
                  : "当前模型尚未建立需求基线。"
              }
              hint="操作路径：在「需求评审」工作台提交变更请求并修订需求/约束后建立新基线（如 TL-B2），即可对比两个基线间的影响范围。"
              action={
                <Link
                  to={`/requirements?id=${selectedModelId}`}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary-hover"
                >
                  <span>前往需求评审建立新基线</span>
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              }
            />
          </div>
        )}

      {/* 主工作区：模型拥有至少 2 份基线 */}
      {selectedModelId && baselines.length >= 2 && (
        <>
          {/* 1. 对比基线与遍历参数栏 */}
          <form
            onSubmit={handleAnalyzeSubmit}
            aria-label="变更影响分析参数"
            className="rounded-xl border border-hairline bg-surface-card p-4 space-y-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-4 space-y-1">
                <label
                  htmlFor="impact-old-baseline-select"
                  className="block text-[11px] font-medium text-muted"
                >
                  旧基线（对比基准 against）
                </label>
                <div className="flex items-center gap-1.5 h-9 px-2.5 rounded-md border border-hairline bg-canvas text-xs">
                  <ShieldCheck className="w-3.5 h-3.5 text-muted shrink-0" aria-hidden="true" />
                  <select
                    id="impact-old-baseline-select"
                    value={fromBaselineId || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFromBaselineId(val);
                      syncUrlParams(selectedModelId, toBaselineId, val);
                    }}
                    className="w-full bg-transparent text-ink font-mono text-xs focus:outline-none cursor-pointer"
                  >
                    {baselines.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.id} {b.derived ? "(已推导)" : "(未推导)"}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="md:col-span-4 space-y-1">
                <label
                  htmlFor="impact-new-baseline-select"
                  className="block text-[11px] font-medium text-muted"
                >
                  新基线（目标基线 id）
                </label>
                <div className="flex items-center gap-1.5 h-9 px-2.5 rounded-md border border-hairline bg-canvas text-xs">
                  <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                  <select
                    id="impact-new-baseline-select"
                    value={toBaselineId || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setToBaselineId(val);
                      syncUrlParams(selectedModelId, val, fromBaselineId);
                    }}
                    className="w-full bg-transparent text-ink font-mono text-xs focus:outline-none cursor-pointer"
                  >
                    {baselines.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.id} {b.derived ? "(已推导)" : "(未推导)"}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="md:col-span-2 space-y-1">
                <label
                  htmlFor="impact-max-depth-input"
                  className="block text-[11px] font-medium text-muted"
                >
                  最大深度 (可选)
                </label>
                <input
                  id="impact-max-depth-input"
                  type="text"
                  inputMode="numeric"
                  value={maxDepthInput}
                  onChange={(e) => {
                    setMaxDepthInput(e.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  placeholder="留空不限"
                  className="w-full h-9 px-2.5 rounded-md border border-hairline bg-canvas text-xs font-mono text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring"
                />
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={isAnalyzing || !toBaselineId || !fromBaselineId}
                  className="w-full h-9 px-3.5 rounded-md border border-hairline bg-canvas text-ink text-xs font-semibold hover:bg-surface-strong inline-flex items-center justify-center gap-1.5 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                >
                  {isAnalyzing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <GitCompareArrows className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                  )}
                  <span>分析影响</span>
                </button>
              </div>
            </div>

            {validationError && (
              <p role="alert" className="text-xs text-[#a1202d] dark:text-[#ff9b9b]">
                {validationError}
              </p>
            )}
          </form>

          {/* 2. 主体内容区：加载态 / 501 空状态 / 错误态 / 分析结果 */}
          {isAnalyzing ? (
            <div className="rounded-xl border border-hairline bg-surface-card p-12 flex items-center justify-center gap-2 text-xs font-mono text-muted">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>
                正在对比基线 {fromBaselineId} → {toBaselineId} 的变更影响路径...
              </span>
            </div>
          ) : impactNotImplemented ? (
            <div className="rounded-xl border border-hairline bg-surface-card p-6">
              <EmptyState
                icon={GitCompareArrows}
                title="影响分析尚未实现"
                description="后端变更影响分析接口（GET /api/baselines/{id}/impact）返回 HTTP 501，M3 影响分析引擎尚未启用。按照工程真实性要求，界面不显示示例数据或模拟路径。"
                hint="规格参考：SPEC-007 M3 需求变更影响分析。待分析函数就绪后点击「重试分析」。"
                action={
                  <button
                    type="button"
                    onClick={() =>
                      toBaselineId &&
                      fromBaselineId &&
                      void fetchImpact(toBaselineId, fromBaselineId, maxDepthInput)
                    }
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md border border-hairline bg-canvas text-xs font-semibold text-ink hover:bg-surface-strong"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>重试分析</span>
                  </button>
                }
              />
            </div>
          ) : impactError ? (
            <div className="rounded-xl border border-hairline bg-surface-card p-6">
              <EmptyState
                icon={AlertCircle}
                title={
                  impactError.status === 409
                    ? `新基线 [${toBaselineId}] 尚未推导测试用例（HTTP 409）`
                    : impactError.status === 404
                    ? "未找到指定的基线记录（HTTP 404）"
                    : "影响分析请求失败"
                }
                description={impactError.message}
                hint={
                  impactError.status === 409
                    ? "存在基线内容差异时，必须先在新基线完成用例推导才能计算回归用例清单。"
                    : "请检查对比参数与网络连接后重试。"
                }
                action={
                  <div className="flex items-center gap-2 flex-wrap justify-center">
                    {impactError.status === 409 && toBaselineId && (
                      <Link
                        to={`/test-design?model_id=${selectedModelId}&baseline=${toBaselineId}`}
                        className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary-hover"
                      >
                        <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>前往测试设计页推导用例</span>
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        toBaselineId &&
                        fromBaselineId &&
                        void fetchImpact(toBaselineId, fromBaselineId, maxDepthInput)
                      }
                      className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md border border-hairline bg-canvas text-xs font-semibold text-ink hover:bg-surface-strong"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>重试分析</span>
                    </button>
                  </div>
                }
              />
            </div>
          ) : impactResult ? (
            <div className="space-y-5">
              {/* 特殊说明条：无差异（UC13 扩展 2a） / 旧基线未推导 / 遍历深度截断 */}
              {impactResult.identical && (
                <div
                  role="status"
                  className="p-4 rounded-xl border border-[#b8d7be] dark:border-[#2d4d38] bg-[#e1eee3]/60 dark:bg-[#1f3326]/60 text-xs space-y-1.5"
                >
                  <div className="flex items-center gap-2 font-semibold text-[#2e7346] dark:text-[#86d19f]">
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>两份基线内容无实质差异（UC13 扩展 2a）</span>
                  </div>
                  <p className="text-body pl-6">
                    旧基线 <code className="font-mono text-ink">{impactResult.from_baseline}</code> 与新基线{" "}
                    <code className="font-mono text-ink">{impactResult.to_baseline}</code>{" "}
                    在需求、约束条目、预期结果及观察量方面完全一致，无受影响用例或需回归范围。
                  </p>
                  {impactResult.review_changed.length > 0 && (
                    <div className="pl-6 pt-1 text-[11px] font-mono text-muted">
                      仅评审信息变化条目：{impactResult.review_changed.join("、")}
                    </div>
                  )}
                </div>
              )}

              {!impactResult.identical && !impactResult.old_baseline_derived && (
                <div
                  role="status"
                  className="p-4 rounded-xl border border-[#d6bc82] dark:border-[#634f25] bg-[#f5e9cc]/60 dark:bg-[#3a2e14]/60 text-xs space-y-1.5"
                >
                  <div className="flex items-center gap-2 font-semibold text-[#835600] dark:text-[#efc46b]">
                    <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      旧基线 [{impactResult.from_baseline}] 尚未推导过测试用例，无法确定增量回归范围
                    </span>
                  </div>
                  <p className="text-body pl-6">
                    由于旧基线没有已推导的用例可作比较，本次影响分析仅列出条目变更与受影响约束，可疑用例与增量回归清单（regression_case_ids）均为空。建议前往执行页对新基线{" "}
                    <code className="font-mono text-ink">{impactResult.to_baseline}</code> 做一次完整运行。
                  </p>
                  <div className="pl-6 pt-1">
                    <Link
                      to={`/execution?model_id=${selectedModelId}&baseline=${impactResult.to_baseline}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-ink hover:underline"
                    >
                      <span>前往执行页完整运行 {impactResult.to_baseline}</span>
                      <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              )}

              {impactResult.truncated && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl border border-[#d6bc82] dark:border-[#634f25] bg-[#f5e9cc]/60 dark:bg-[#3a2e14]/60 flex items-center gap-2 text-xs text-[#835600] dark:text-[#efc46b]"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    已到达遍历深度上限，仍有可达节点被省略（truncated: true）。如需完整影响范围，请清空或增大最大深度后重试。
                  </span>
                </div>
              )}

              {/* 四项实测汇总统计卡 */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-4 rounded-xl border border-hairline bg-surface-card space-y-1">
                  <span className="text-xs text-muted block">基线变更条目</span>
                  <div className="font-mono font-bold text-2xl text-ink tabular-nums">
                    {impactResult.changes.length}
                  </div>
                  <div className="text-[11px] font-mono text-muted">
                    新增 {changeStats.added} · 修改 {changeStats.modified} · 删除 {changeStats.removed}
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-hairline bg-surface-card space-y-1">
                  <span className="text-xs text-muted block">受影响旧基线约束</span>
                  <div className="font-mono font-bold text-2xl text-ink tabular-nums">
                    {impactResult.constraints.length}
                  </div>
                  <div className="text-[11px] font-mono text-muted">
                    仅评审变动 {impactResult.review_changed.length} 项
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-hairline bg-surface-card space-y-1">
                  <span className="text-xs text-muted block">可疑旧基线用例</span>
                  <div className="font-mono font-bold text-2xl text-ink tabular-nums">
                    {impactResult.suspicious_cases.length}
                  </div>
                  <div className="text-[11px] font-mono text-muted">
                    受影响 {suspiciousStats.affected} · 已废弃 {suspiciousStats.obsolete}
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-hairline bg-surface-card space-y-1">
                  <span className="text-xs text-muted block">新基线回归用例</span>
                  <div className="font-mono font-bold text-2xl text-ink tabular-nums">
                    {impactResult.regression_case_ids.length}
                  </div>
                  <div className="text-[11px] font-mono text-muted">
                    关联旧缺陷 {impactResult.defects.length} 条
                  </div>
                </div>
              </div>

              {/* 双栏区块：左侧（变更差异 + 约束 + 缺陷），右侧（在新基线上回归动作栏） */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* 左侧 7/12：变更条目与受影响约束/缺陷 */}
                <div className="lg:col-span-7 space-y-5">
                  <section
                    aria-label="基线变更条目清单"
                    className="rounded-xl border border-hairline bg-surface-card p-5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-hairline">
                      <div className="flex items-center gap-2">
                        <FileDiff className="w-4 h-4 text-primary" aria-hidden="true" />
                        <h2 className="font-serif font-semibold text-base text-ink">
                          基线差异条目 ({impactResult.changes.length})
                        </h2>
                      </div>
                      <span className="font-mono text-[11px] text-muted">
                        {impactResult.from_baseline} → {impactResult.to_baseline}
                      </span>
                    </div>

                    {impactResult.changes.length === 0 ? (
                      <p className="text-xs text-muted py-2">两条基线间无新增、修改或删除条目。</p>
                    ) : (
                      <div className="rounded-lg border border-hairline overflow-hidden bg-canvas">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-hairline bg-surface text-[11px] text-muted">
                              <th className="py-2 px-3 font-medium">条目标识</th>
                              <th className="py-2 px-3 font-medium">所属分组</th>
                              <th className="py-2 px-3 font-medium text-right">变更类型</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-hairline">
                            {impactResult.changes.map((chg) => {
                              const style = CHANGE_KIND_STYLE[chg.change];
                              return (
                                <tr key={`${chg.group}-${chg.id}`} className="hover:bg-surface/60">
                                  <td className="py-2 px-3 font-mono font-semibold text-ink">
                                    {chg.id}
                                  </td>
                                  <td className="py-2 px-3 text-body">
                                    {CHANGE_GROUP_LABELS[chg.group] || chg.group}{" "}
                                    <span className="font-mono text-[10px] text-muted">
                                      ({chg.group})
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 text-right">
                                    <span
                                      className={cn(
                                        "inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-medium",
                                        style.badgeClass
                                      )}
                                    >
                                      {style.label}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {impactResult.review_changed.length > 0 && (
                      <div className="p-3 rounded-lg border border-hairline bg-surface text-xs space-y-1">
                        <span className="text-[11px] text-muted block">
                          仅评审记录变更条目（不作为影响扩散起点）：
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {impactResult.review_changed.map((id) => (
                            <span
                              key={id}
                              className="px-2 py-0.5 rounded bg-canvas border border-hairline font-mono text-[11px] text-ink"
                            >
                              {id}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>

                  {/* 受影响旧基线约束与缺陷 */}
                  <section
                    aria-label="受影响约束与缺陷"
                    className="rounded-xl border border-hairline bg-surface-card p-5 space-y-4"
                  >
                    <div className="flex items-center gap-2 pb-2.5 border-b border-hairline">
                      <Layers className="w-4 h-4 text-primary" aria-hidden="true" />
                      <h2 className="font-serif font-semibold text-base text-ink">
                        受影响约束与关联缺陷
                      </h2>
                    </div>

                    <div className="space-y-2">
                      <span className="text-xs font-medium text-muted block">
                        受影响旧基线约束 ({impactResult.constraints.length})
                      </span>
                      {impactResult.constraints.length === 0 ? (
                        <p className="text-xs text-muted">无波及的旧基线约束条目。</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {impactResult.constraints.map((cid) => (
                            <Link
                              key={cid}
                              to={`/traceability?model_id=${selectedModelId}&baseline=${impactResult.from_baseline}&node=${encodeURIComponent(cid)}&direction=forward`}
                              className="px-2 py-1 rounded-md bg-canvas border border-hairline font-mono text-xs text-ink hover:bg-surface-strong transition-colors"
                              title={`在追溯图谱中查看约束 ${cid}`}
                            >
                              {cid}
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 pt-2 border-t border-hairline">
                      <span className="text-xs font-medium text-muted block">
                        关联旧基线缺陷 ({impactResult.defects.length})
                      </span>
                      {impactResult.defects.length === 0 ? (
                        <p className="text-xs text-muted">未波及历史已检出缺陷。</p>
                      ) : (
                        <div className="space-y-2">
                          {impactResult.defects.map((did) => {
                            const status = impactResult.defect_status[did] ?? "待确认";
                            return (
                              <div
                                key={did}
                                className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-hairline bg-canvas text-xs"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <Bug className="w-3.5 h-3.5 text-ink shrink-0" aria-hidden="true" />
                                  <span className="font-mono font-semibold text-ink truncate">
                                    {did}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <DefectStatusBadge status={status} />
                                  <Link
                                    to={`/traceability?model_id=${selectedModelId}&baseline=${impactResult.from_baseline}&node=${encodeURIComponent(did)}&direction=backward`}
                                    className="text-[11px] font-medium text-muted hover:text-ink hover:underline"
                                  >
                                    追溯 →
                                  </Link>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </section>
                </div>

                {/* 右侧 5/12：新基线回归用例清单与发起回归操作 */}
                <section
                  aria-label="新基线选择性回归"
                  className="lg:col-span-5 rounded-xl border border-hairline bg-surface-card p-5 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-hairline">
                    <div className="flex items-center gap-2">
                      <Play className="w-4 h-4 text-primary" aria-hidden="true" />
                      <h2 className="font-serif font-semibold text-base text-ink">
                        新基线回归清单 ({impactResult.regression_case_ids.length})
                      </h2>
                    </div>
                    <span className="font-mono text-[11px] text-muted">
                      目标基线: {impactResult.to_baseline}
                    </span>
                  </div>

                  <p className="text-xs text-muted leading-relaxed">
                    根据 SPEC-007 §6，以下包含新基线中的新增用例、推导依据变更的用例，以及与受影响（affected）旧用例相同{" "}
                    <code className="font-mono text-ink">derivation_key</code> 的用例。
                  </p>

                  {impactResult.regression_case_ids.length === 0 ? (
                    <div className="p-4 rounded-lg border border-dashed border-hairline bg-surface text-xs text-muted">
                      {impactResult.identical
                        ? "基线内容无变化，无需执行回归运行。"
                        : !impactResult.old_baseline_derived
                        ? "旧基线未推导用例，未产出增量回归子集。"
                        : "本次变更未命中新基线的任何需回归用例。"}
                    </div>
                  ) : (
                    <div className="max-h-64 overflow-y-auto rounded-lg border border-hairline bg-canvas divide-y divide-hairline">
                      {impactResult.regression_case_ids.map((cid, idx) => (
                        <div
                          key={cid}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-xs font-mono"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[11px] text-muted w-5 shrink-0">
                              {idx + 1}.
                            </span>
                            <span className="text-ink font-semibold truncate">{cid}</span>
                          </div>
                          <Link
                            to={`/test-design?model_id=${selectedModelId}&baseline=${impactResult.to_baseline}`}
                            className="text-[11px] text-muted hover:text-ink hover:underline shrink-0"
                          >
                            查看设计 →
                          </Link>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 主操作按钮（每屏唯一 primary 按钮） */}
                  <button
                    type="button"
                    onClick={() => void handleStartRegression()}
                    disabled={
                      impactResult.regression_case_ids.length === 0 || isStartingRegression
                    }
                    aria-label={
                      impactResult.regression_case_ids.length > 0
                        ? `在新基线 ${impactResult.to_baseline} 上回归 ${impactResult.regression_case_ids.length} 条用例`
                        : "当前无需要回归的用例"
                    }
                    className="w-full h-9 px-4 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                  >
                    {isStartingRegression ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {isStartingRegression
                        ? "正在新基线发起回归运行..."
                        : `在新基线上回归 (${impactResult.regression_case_ids.length} 条)`}
                    </span>
                  </button>

                  {regressionError && (
                    <div
                      role="alert"
                      className="p-3 rounded-lg border border-[#e2b4b9] dark:border-[#6e2a30] bg-[#f7dcdc]/60 dark:bg-[#45191d]/60 text-xs text-[#a1202d] dark:text-[#ff9b9b] leading-relaxed"
                    >
                      {regressionError}
                    </div>
                  )}

                  {regressionRun && (
                    <div
                      role="status"
                      className="p-3.5 rounded-lg border border-hairline bg-surface space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-mono font-semibold text-ink">
                          回归运行 #{regressionRun.id.slice(0, 8)}
                        </span>
                        <RunStatusBadge status={regressionRun.status} />
                      </div>
                      <div className="font-mono text-[11px] text-muted">
                        PASS {regressionRun.counts.PASS} · FAIL {regressionRun.counts.FAIL} ·
                        BLOCKED {regressionRun.counts.BLOCKED} · INCONCLUSIVE{" "}
                        {regressionRun.counts.INCONCLUSIVE} · SKIPPED {regressionRun.counts.SKIPPED}
                      </div>
                      <Link
                        to={`/execution?model_id=${selectedModelId}&baseline=${regressionRun.baseline_id}&run_id=${regressionRun.id}`}
                        className="inline-flex items-center gap-1 font-semibold text-ink hover:underline"
                      >
                        <span>前往执行页查看回归证据与缺陷</span>
                        <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  )}
                </section>
              </div>

              {/* 可疑用例及每条用例的影响路径 */}
              <section
                aria-label="可疑用例与影响路径"
                className="rounded-xl border border-hairline bg-surface-card p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-hairline">
                  <div className="flex items-center gap-2">
                    <GitCompareArrows className="w-4 h-4 text-primary" aria-hidden="true" />
                    <h2 className="font-serif font-semibold text-base text-ink">
                      可疑旧基线用例与影响路径 ({impactResult.suspicious_cases.length})
                    </h2>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center gap-1 rounded-md border border-hairline bg-canvas p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setCaseStatusFilter("all")}
                        className={cn(
                          "px-2.5 py-1 rounded text-[11px] font-medium transition-colors",
                          caseStatusFilter === "all"
                            ? "bg-surface-strong text-ink font-semibold"
                            : "text-muted hover:text-ink"
                        )}
                      >
                        全部 ({impactResult.suspicious_cases.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setCaseStatusFilter("affected")}
                        className={cn(
                          "px-2.5 py-1 rounded text-[11px] font-medium transition-colors",
                          caseStatusFilter === "affected"
                            ? "bg-surface-strong text-ink font-semibold"
                            : "text-muted hover:text-ink"
                        )}
                      >
                        受影响 ({suspiciousStats.affected})
                      </button>
                      <button
                        type="button"
                        onClick={() => setCaseStatusFilter("obsolete")}
                        className={cn(
                          "px-2.5 py-1 rounded text-[11px] font-medium transition-colors",
                          caseStatusFilter === "obsolete"
                            ? "bg-surface-strong text-ink font-semibold"
                            : "text-muted hover:text-ink"
                        )}
                      >
                        已废弃 ({suspiciousStats.obsolete})
                      </button>
                    </div>

                    <div className="relative">
                      <Search
                        className="w-3.5 h-3.5 text-muted absolute left-2.5 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={caseSearchQuery}
                        onChange={(e) => setCaseSearchQuery(e.target.value)}
                        placeholder="搜索用例编号或路径节点..."
                        className="h-8 pl-8 pr-3 rounded-md border border-hairline bg-canvas text-xs font-mono text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring w-48 sm:w-56"
                      />
                    </div>
                  </div>
                </div>

                {filteredSuspiciousCases.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted border border-dashed border-hairline rounded-lg">
                    {impactResult.suspicious_cases.length === 0
                      ? "本次对比未识别出受影响的旧基线可疑用例。"
                      : "当前筛选条件下无可疑用例。"}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {filteredSuspiciousCases.map((sc) => (
                      <div
                        key={sc.id}
                        className="p-3.5 rounded-lg border border-hairline bg-canvas space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-bold text-ink">{sc.id}</span>
                            <span
                              className={cn(
                                "px-2 py-0.5 rounded-full border text-[11px] font-medium",
                                sc.status === "affected"
                                  ? "bg-[#f5e9cc] text-[#835600] border-[#d6bc82] dark:bg-[#3a2e14] dark:text-[#efc46b] dark:border-[#634f25]"
                                  : "bg-[#ebe7e0] text-[#5f5d57] border-[#ccc5ba] dark:bg-[#2a2926] dark:text-[#b3afa6] dark:border-[#42403b]"
                              )}
                            >
                              {sc.status === "affected"
                                ? "affected · 新基线保留且受影响"
                                : "obsolete · 新基线已不存在"}
                            </span>
                          </div>
                          <Link
                            to={`/traceability?model_id=${selectedModelId}&baseline=${impactResult.from_baseline}&node=${encodeURIComponent(sc.id)}&direction=backward`}
                            className="text-[11px] font-medium text-muted hover:text-ink hover:underline"
                          >
                            追溯旧基线起点 →
                          </Link>
                        </div>

                        {/* 影响路径链条 */}
                        <div className="p-2.5 rounded-md border border-hairline bg-surface overflow-x-auto">
                          <div className="flex items-center gap-1.5 min-w-max text-[11px] font-mono">
                            <span className="text-muted mr-1">影响路径:</span>
                            {sc.path.map((node, idx) => (
                              <React.Fragment key={`${node}-${idx}`}>
                                <Link
                                  to={`/traceability?model_id=${selectedModelId}&baseline=${impactResult.from_baseline}&node=${encodeURIComponent(node)}&direction=forward`}
                                  className={cn(
                                    "px-2 py-0.5 rounded border border-hairline bg-canvas text-ink hover:bg-surface-strong transition-colors",
                                    idx === 0 && "font-semibold",
                                    idx === sc.path.length - 1 && "font-semibold"
                                  )}
                                >
                                  {node}
                                </Link>
                                {idx < sc.path.length - 1 && (
                                  <ArrowRight
                                    className="w-3 h-3 text-muted shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                              </React.Fragment>
                            ))}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
};
