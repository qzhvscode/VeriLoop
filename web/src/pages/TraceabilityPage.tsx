import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useSearchParams, Link } from "react-router-dom";
import {
  Network,
  ArrowRight,
  ArrowLeft,
  Database,
  ShieldCheck,
  Search,
  RefreshCw,
  Loader2,
  AlertCircle,
  ChevronRight,
  SearchX,
  GitCompareArrows,
} from "lucide-react";
import {
  listModels,
  listBaselines,
  getBaseline,
  type ModelSummary,
  type BaselineSummary,
  type BaselineResponse,
} from "@/api/models";
import { getTestCases, type DerivedCase } from "@/api/cases";
import { listDefects, type Defect } from "@/api/defects";
import {
  getBaselineTrace,
  getBaselineCoverageGaps,
  type TraceResult,
  type TraceNode,
  type TraceNodeKind,
  type TraceDirection,
  type CoverageGaps,
} from "@/api/trace";
import { ApiError } from "@/api/client";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { TraceGraphView } from "@/components/traceability/TraceGraphView";
import { CoverageGapsPanel } from "@/components/traceability/CoverageGapsPanel";
import { cn } from "@/lib/utils";

type StartCategory = "requirement" | "constraint" | "test_case" | "defect" | "custom";

interface StartOption {
  id: string;
  label: string;
  kind: TraceNodeKind;
}

/**
 * 追溯与覆盖缺口工作台（T14.5 第 2 条，对齐 SPEC-004 与 web/DESIGN.md）
 * - 纯只读工作台：打开及查询均只调用 GET 接口
 * - 支持从需求、约束条目、测试用例或缺陷/执行编号发起正向与反向追溯查询
 * - 展示基线三类覆盖缺口；后端返回 501 时呈现「追溯查询尚未实现」空状态，绝不展示示例数据
 */
export const TraceabilityPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryModelId = searchParams.get("model_id") || searchParams.get("id");
  const queryBaselineId = searchParams.get("baseline");
  const queryNode = searchParams.get("node");
  const queryDirection = searchParams.get("direction");
  const queryMaxDepth = searchParams.get("max_depth");

  // 模型与基线选择
  const [models, setModels] = useState<ModelSummary[]>([]);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(queryModelId);
  const [baselines, setBaselines] = useState<BaselineSummary[]>([]);
  const [activeBaselineId, setActiveBaselineId] = useState<string | null>(queryBaselineId);

  // 可选起点数据来源（全部来自真实 GET）
  const [baselineSnapshot, setBaselineSnapshot] = useState<BaselineResponse | null>(null);
  const [derivedCases, setDerivedCases] = useState<DerivedCase[]>([]);
  const [baselineDefects, setBaselineDefects] = useState<Defect[]>([]);
  const [casesError, setCasesError] = useState<string | null>(null);
  const [defectsError, setDefectsError] = useState<string | null>(null);
  const [isRetryingCases, setIsRetryingCases] = useState(false);
  const [isRetryingDefects, setIsRetryingDefects] = useState(false);

  // 查询条件状态
  const [startCategory, setStartCategory] = useState<StartCategory>("requirement");
  const [nodeInput, setNodeInput] = useState<string>(queryNode || "");
  const [direction, setDirection] = useState<TraceDirection>(
    queryDirection === "backward" ? "backward" : "forward"
  );
  const [maxDepthInput, setMaxDepthInput] = useState<string>(queryMaxDepth || "");

  // 查询结果与状态
  const [traceResult, setTraceResult] = useState<TraceResult | null>(null);
  const [selectedGraphNode, setSelectedGraphNode] = useState<TraceNode | null>(null);
  const [coverageGaps, setCoverageGaps] = useState<CoverageGaps | null>(null);

  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [isLoadingContext, setIsLoadingContext] = useState(false);
  const [isLoadingTrace, setIsLoadingTrace] = useState(false);
  const [isLoadingGaps, setIsLoadingGaps] = useState(false);

  const [traceNotImplemented, setTraceNotImplemented] = useState(false);
  const [gapsNotImplemented, setGapsNotImplemented] = useState(false);
  const [traceError, setTraceError] = useState<{ status?: number; message: string } | null>(null);
  const [gapsError, setGapsError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  // 1. 加载指定模型的基线列表 (GET /api/models/{id}/baselines)
  const loadBaselines = useCallback(
    async (modelId: string, preferredBaselineId?: string | null) => {
      try {
        const bList = await listBaselines(modelId);
        setBaselines(bList);
        if (bList.length > 0) {
          const matched =
            preferredBaselineId && bList.find((b) => b.id === preferredBaselineId);
          const last = bList[bList.length - 1];
          const chosen = matched ? matched.id : last ? last.id : null;
          setActiveBaselineId(chosen);
          return chosen;
        }
        setActiveBaselineId(null);
        return null;
      } catch {
        setBaselines([]);
        setActiveBaselineId(null);
        return null;
      }
    },
    []
  );

  const selectedModelIdRef = React.useRef(selectedModelId);
  selectedModelIdRef.current = selectedModelId;

  // 2. 初始化加载模型列表 (GET /api/models)
  const loadModels = useCallback(async () => {
    try {
      setIsLoadingModels(true);
      setPageError(null);
      const data = await listModels();
      setModels(data);

      if (data.length > 0) {
        const curModelId = selectedModelIdRef.current;
        const urlModelId = initialQueryRef.current ? queryModelId : null;
        const targetModel =
          (urlModelId && data.find((m) => m.id === urlModelId)) ||
          (curModelId && data.find((m) => m.id === curModelId)) ||
          data[0];

        if (targetModel) {
          setSelectedModelId(targetModel.id);
          const preferred = queryBaselineId || targetModel.latest_baseline_id;
          await loadBaselines(targetModel.id, preferred);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadBaselines]);

  useEffect(() => {
    loadModels();
  }, [loadModels]);

  const activeBaseline = useMemo(
    () => baselines.find((b) => b.id === activeBaselineId) || null,
    [baselines, activeBaselineId]
  );

  // 3. 执行追溯查询 (GET /api/baselines/{id}/trace)
  const executeTraceQuery = useCallback(
    async (
      baselineId: string,
      targetNode: string,
      targetDirection: TraceDirection,
      depthStr: string
    ) => {
      const trimmedNode = targetNode.trim();
      if (!trimmedNode) {
        setTraceResult(null);
        setSelectedGraphNode(null);
        return;
      }

      const parsedDepth =
        depthStr.trim() !== "" && Number.isFinite(Number(depthStr))
          ? Math.max(0, Math.floor(Number(depthStr)))
          : null;

      try {
        setIsLoadingTrace(true);
        setTraceNotImplemented(false);
        setTraceError(null);

        const data = await getBaselineTrace(baselineId, {
          node: trimmedNode,
          direction: targetDirection,
          max_depth: parsedDepth,
        });

        setTraceResult(data);
        setSelectedGraphNode(data.nodes.find((n) => n.id === data.start) || data.nodes[0] || null);
      } catch (err: unknown) {
        setTraceResult(null);
        setSelectedGraphNode(null);
        if (err instanceof ApiError && err.status === 501) {
          setTraceNotImplemented(true);
        } else if (err instanceof ApiError) {
          setTraceError({ status: err.status, message: err.message });
        } else {
          setTraceError({
            message: err instanceof Error ? err.message : "追溯查询失败",
          });
        }
      } finally {
        setIsLoadingTrace(false);
      }
    },
    []
  );

  // 4. 加载覆盖缺口 (GET /api/baselines/{id}/coverage-gaps)
  const loadCoverageGaps = useCallback(async (baselineId: string) => {
    try {
      setIsLoadingGaps(true);
      setGapsNotImplemented(false);
      setGapsError(null);
      const data = await getBaselineCoverageGaps(baselineId);
      setCoverageGaps(data);
    } catch (err: unknown) {
      setCoverageGaps(null);
      if (err instanceof ApiError && err.status === 501) {
        setGapsNotImplemented(true);
      } else {
        setGapsError(err instanceof Error ? err.message : "获取覆盖缺口失败");
      }
    } finally {
      setIsLoadingGaps(false);
    }
  }, []);

  // 用 ref 读取当前 URL 初始化参数，避免切换查询条件更新 URL 时重复触发基线全量重载
  const initialQueryRef = React.useRef({
    node: queryNode,
    direction: queryDirection,
    maxDepth: queryMaxDepth,
  });
  initialQueryRef.current = {
    node: queryNode,
    direction: queryDirection,
    maxDepth: queryMaxDepth,
  };

  // 单独重试加载候选用例列表
  const reloadCandidateCases = useCallback(async (baselineId: string) => {
    try {
      setIsRetryingCases(true);
      setCasesError(null);
      const data = await getTestCases(baselineId);
      setDerivedCases(data);
    } catch (err: unknown) {
      setCasesError(err instanceof Error ? err.message : "加载测试用例列表失败");
      setDerivedCases([]);
    } finally {
      setIsRetryingCases(false);
    }
  }, []);

  // 单独重试加载候选缺陷列表
  const reloadCandidateDefects = useCallback(async (baselineId: string) => {
    try {
      setIsRetryingDefects(true);
      setDefectsError(null);
      const data = await listDefects({ baseline_id: baselineId });
      setBaselineDefects(data);
    } catch (err: unknown) {
      setDefectsError(err instanceof Error ? err.message : "加载缺陷列表失败");
      setBaselineDefects([]);
    } finally {
      setIsRetryingDefects(false);
    }
  }, []);

  // 5. 加载基线上下文节点（快照需求与约束条目、已推导用例、缺陷）并触发初始查询（全部 GET）
  const loadBaselineContext = useCallback(
    async (baselineId: string) => {
      try {
        setIsLoadingContext(true);
        setPageError(null);
        setCasesError(null);
        setDefectsError(null);
        setTraceResult(null);
        setSelectedGraphNode(null);

        const [snapRes, casesRes, defectsRes] = await Promise.allSettled([
          getBaseline(baselineId),
          getTestCases(baselineId),
          listDefects({ baseline_id: baselineId }),
        ]);

        if (snapRes.status === "rejected") {
          throw snapRes.reason;
        }
        const snap = snapRes.value;
        setBaselineSnapshot(snap);

        const cases = casesRes.status === "fulfilled" ? casesRes.value : [];
        if (casesRes.status === "rejected") {
          setCasesError(
            casesRes.reason instanceof Error
              ? casesRes.reason.message
              : "加载测试用例列表失败"
          );
        }
        setDerivedCases(cases);

        const defects = defectsRes.status === "fulfilled" ? defectsRes.value : [];
        if (defectsRes.status === "rejected") {
          setDefectsError(
            defectsRes.reason instanceof Error
              ? defectsRes.reason.message
              : "加载缺陷列表失败"
          );
        }
        setBaselineDefects(defects);

        const {
          node: urlNode,
          direction: urlDir,
          maxDepth: urlDepth,
        } = initialQueryRef.current;

        const firstReq = snap.snapshot.requirements[0]?.id || "";
        const initialNode = urlNode || firstReq;
        const initialDir: TraceDirection =
          urlDir === "backward" ? "backward" : "forward";

        if (urlNode) {
          if (snap.snapshot.requirements.some((r) => r.id === urlNode)) {
            setStartCategory("requirement");
          } else if (
            [
              ...snap.snapshot.variables,
              ...snap.snapshot.domains,
              ...snap.snapshot.decision_tables,
              ...snap.snapshot.state_machines,
            ].some((c) => c.id === urlNode)
          ) {
            setStartCategory("constraint");
          } else if (cases.some((c) => c.test_case.id === urlNode)) {
            setStartCategory("test_case");
          } else if (defects.some((d) => d.id === urlNode)) {
            setStartCategory("defect");
          } else {
            setStartCategory("custom");
          }
        } else {
          setStartCategory("requirement");
        }

        setNodeInput(initialNode);
        setDirection(initialDir);

        await Promise.all([
          loadCoverageGaps(baselineId),
          initialNode
            ? executeTraceQuery(baselineId, initialNode, initialDir, urlDepth || "")
            : Promise.resolve(),
        ]);
      } catch (err: unknown) {
        setPageError(err instanceof Error ? err.message : "加载基线快照失败");
      } finally {
        setIsLoadingContext(false);
      }
    },
    [loadCoverageGaps, executeTraceQuery]
  );

  useEffect(() => {
    if (activeBaselineId) {
      loadBaselineContext(activeBaselineId);
    } else {
      setBaselineSnapshot(null);
      setDerivedCases([]);
      setBaselineDefects([]);
      setTraceResult(null);
      setCoverageGaps(null);
    }
  }, [activeBaselineId, loadBaselineContext]);

  // 按类型归集可选起点列表
  const startOptionsByCategory = useMemo(() => {
    const reqs: StartOption[] =
      baselineSnapshot?.snapshot.requirements.map((r) => ({
        id: r.id,
        label: `${r.id} — ${r.text.slice(0, 36)}`,
        kind: "requirement",
      })) || [];

    const constraints: StartOption[] = baselineSnapshot
      ? [
          ...baselineSnapshot.snapshot.domains,
          ...baselineSnapshot.snapshot.decision_tables,
          ...baselineSnapshot.snapshot.state_machines,
          ...baselineSnapshot.snapshot.variables,
        ].map((item) => ({
          id: item.id,
          label: `${item.id} — ${item.excerpt.slice(0, 36)}`,
          kind: "constraint",
        }))
      : [];

    const testCases: StartOption[] = derivedCases.map((dc) => ({
      id: dc.test_case.id,
      label: `${dc.test_case.id} (${dc.test_case.method})`,
      kind: "test_case",
    }));

    const defects: StartOption[] = baselineDefects.map((d) => ({
      id: d.id,
      label: `#${d.id.slice(0, 8)} [${d.status}] — ${d.case_id}`,
      kind: "defect",
    }));

    return {
      requirement: reqs,
      constraint: constraints,
      test_case: testCases,
      defect: defects,
    };
  }, [baselineSnapshot, derivedCases, baselineDefects]);

  const syncSearchParams = (
    nextBaseline: string | null,
    nextNode: string,
    nextDirection: TraceDirection,
    nextDepth: string
  ) => {
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      if (selectedModelId) p.set("model_id", selectedModelId);
      if (nextBaseline) p.set("baseline", nextBaseline);
      else p.delete("baseline");
      if (nextNode.trim()) p.set("node", nextNode.trim());
      else p.delete("node");
      p.set("direction", nextDirection);
      if (nextDepth.trim()) p.set("max_depth", nextDepth.trim());
      else p.delete("max_depth");
      return p;
    });
  };

  const handleSelectModel = async (modelId: string) => {
    setSelectedModelId(modelId);
    const targetModel = models.find((m) => m.id === modelId);
    const chosen = await loadBaselines(modelId, targetModel?.latest_baseline_id || null);
    syncSearchParams(chosen, "", direction, maxDepthInput);
  };

  const handleSelectBaseline = (baselineId: string) => {
    setActiveBaselineId(baselineId);
    syncSearchParams(baselineId, "", direction, maxDepthInput);
  };

  const handleCategoryChange = (cat: StartCategory) => {
    setStartCategory(cat);
    if (cat === "custom") return;
    const list = startOptionsByCategory[cat];
    const firstItem = list[0];
    if (firstItem && activeBaselineId) {
      const firstId = firstItem.id;
      const defaultDir: TraceDirection = cat === "defect" ? "backward" : direction;
      setNodeInput(firstId);
      setDirection(defaultDir);
      syncSearchParams(activeBaselineId, firstId, defaultDir, maxDepthInput);
      void executeTraceQuery(activeBaselineId, firstId, defaultDir, maxDepthInput);
    }
  };

  const handleQuerySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBaselineId || !nodeInput.trim()) return;
    syncSearchParams(activeBaselineId, nodeInput, direction, maxDepthInput);
    void executeTraceQuery(activeBaselineId, nodeInput, direction, maxDepthInput);
  };

  const handleDirectionClick = (nextDir: TraceDirection) => {
    setDirection(nextDir);
    if (activeBaselineId && nodeInput.trim()) {
      syncSearchParams(activeBaselineId, nodeInput, nextDir, maxDepthInput);
      void executeTraceQuery(activeBaselineId, nodeInput, nextDir, maxDepthInput);
    }
  };

  const handleJumpTrace = (targetId: string, targetDir: TraceDirection) => {
    if (!activeBaselineId) return;
    setNodeInput(targetId);
    setDirection(targetDir);

    if (startOptionsByCategory.requirement.some((o) => o.id === targetId)) {
      setStartCategory("requirement");
    } else if (startOptionsByCategory.constraint.some((o) => o.id === targetId)) {
      setStartCategory("constraint");
    } else if (startOptionsByCategory.test_case.some((o) => o.id === targetId)) {
      setStartCategory("test_case");
    } else if (startOptionsByCategory.defect.some((o) => o.id === targetId)) {
      setStartCategory("defect");
    } else {
      setStartCategory("custom");
    }

    syncSearchParams(activeBaselineId, targetId, targetDir, maxDepthInput);
    void executeTraceQuery(activeBaselineId, targetId, targetDir, maxDepthInput);
  };

  const currentCategoryOptions =
    startCategory !== "custom" ? startOptionsByCategory[startCategory] : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="追溯图谱"
        description="基于受控基线追溯图执行正向覆盖查询（需求 → 缺陷）与反向溯源（缺陷 → 需求），并检查基线三类结构性覆盖缺口。"
        tag="M3 追溯引擎"
        actions={
          <div className="flex items-center xl:justify-end gap-2 flex-wrap w-full xl:w-auto">
            {models.length > 0 && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-hairline bg-surface text-xs min-w-0 max-w-full">
                <Database className="w-3.5 h-3.5 text-muted shrink-0" aria-hidden="true" />
                <label htmlFor="trace-model-select" className="sr-only">
                  选择约束模型
                </label>
                <select
                  id="trace-model-select"
                  value={selectedModelId || ""}
                  onChange={(e) => handleSelectModel(e.target.value)}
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
                <label htmlFor="trace-baseline-select" className="sr-only">
                  选择需求基线
                </label>
                <select
                  id="trace-baseline-select"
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

            {activeBaselineId && (
              <>
                <Link
                  to={`/impact?model_id=${selectedModelId || ""}&to=${encodeURIComponent(activeBaselineId)}`}
                  className="h-9 px-3 rounded-md border border-hairline bg-canvas text-ink text-xs font-medium hover:bg-surface-card inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                >
                  <GitCompareArrows className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                  <span>变更影响分析</span>
                </Link>
                <button
                  type="button"
                  onClick={() => loadBaselineContext(activeBaselineId)}
                  disabled={isLoadingContext || isLoadingTrace}
                  aria-label="刷新当前基线追溯数据"
                  className="h-9 px-3 rounded-md border border-hairline bg-canvas text-ink text-xs font-medium hover:bg-surface-card flex items-center gap-1.5 shrink-0 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                >
                  <RefreshCw
                    className={cn(
                      "w-3.5 h-3.5 text-muted",
                      (isLoadingContext || isLoadingTrace) && "animate-spin"
                    )}
                    aria-hidden="true"
                  />
                  <span>刷新追溯数据</span>
                </button>
              </>
            )}
          </div>
        }
      />

      {pageError && (
        <div
          role="alert"
          className="p-3.5 rounded-lg bg-surface-card border border-hairline text-xs text-ink flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 text-[#a1202d] dark:text-[#ff9b9b] shrink-0" aria-hidden="true" />
          <span>{pageError}</span>
        </div>
      )}

      {/* 无模型或无基线空状态 */}
      {!isLoadingModels && models.length === 0 && (
        <div className="rounded-xl border border-hairline bg-surface-card p-6">
          <EmptyState
            icon={Database}
            title="暂无载入的约束模型"
            description="追溯图谱基于已封版的需求基线进行查询与覆盖缺口分析。请先前往需求评审工作台导入模型并建立基线。"
            action={
              <Link
                to="/requirements"
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90"
              >
                <span>前往需求评审工作台</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            }
          />
        </div>
      )}

      {!isLoadingModels && models.length > 0 && !activeBaselineId && (
        <div className="rounded-xl border border-hairline bg-surface-card p-6">
          <EmptyState
            icon={ShieldCheck}
            title="当前模型尚未建立需求基线"
            description="每张追溯图严格绑定单份需求基线快照。请先在需求评审页完成条目评审并建立基线。"
            action={
              <Link
                to={`/requirements?id=${selectedModelId}`}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90"
              >
                <span>前往建立基线</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            }
          />
        </div>
      )}

      {/* 主工作区：追溯查询控制 + 图谱容器 + 覆盖缺口 */}
      {activeBaselineId && (
        <>
          {/* 查询控制栏 */}
          <form
            onSubmit={handleQuerySubmit}
            aria-label="追溯查询条件表单"
            className="rounded-xl border border-hairline bg-surface-card p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline">
              <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="选择起点节点类型">
                {(
                  [
                    { key: "requirement", label: `需求 (${startOptionsByCategory.requirement.length})` },
                    { key: "constraint", label: `约束条目 (${startOptionsByCategory.constraint.length})` },
                    {
                      key: "test_case",
                      label: casesError
                        ? "测试用例（加载失败）"
                        : isLoadingContext || isRetryingCases
                        ? "测试用例（加载中）"
                        : `测试用例 (${startOptionsByCategory.test_case.length})`,
                    },
                    {
                      key: "defect",
                      label: defectsError
                        ? "缺陷（加载失败）"
                        : isLoadingContext || isRetryingDefects
                        ? "缺陷（加载中）"
                        : `缺陷 (${startOptionsByCategory.defect.length})`,
                    },
                    { key: "custom", label: "手动输入编号" },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => handleCategoryChange(cat.key)}
                    aria-pressed={startCategory === cat.key}
                    className={cn(
                      "px-2.5 py-1 rounded-md text-xs border transition-colors",
                      startCategory === cat.key
                        ? "bg-surface-strong border-ink/40 text-ink font-semibold"
                        : "bg-canvas border-hairline text-muted hover:text-ink"
                    )}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5" role="group" aria-label="选择追溯方向">
                <button
                  type="button"
                  onClick={() => handleDirectionClick("forward")}
                  aria-pressed={direction === "forward"}
                  aria-label="正向追踪（需求到缺陷）"
                  className={cn(
                    "h-8 px-3 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-colors",
                    direction === "forward"
                      ? "bg-surface-strong border-ink/40 text-ink font-semibold"
                      : "bg-canvas border-hairline text-muted hover:text-ink"
                  )}
                >
                  <span>正向追踪</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDirectionClick("backward")}
                  aria-pressed={direction === "backward"}
                  aria-label="反向溯源（缺陷到需求）"
                  className={cn(
                    "h-8 px-3 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-colors",
                    direction === "backward"
                      ? "bg-surface-strong border-ink/40 text-ink font-semibold"
                      : "bg-canvas border-hairline text-muted hover:text-ink"
                  )}
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>反向溯源</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-2 lg:col-span-7 space-y-1 min-w-0">
                <label htmlFor="trace-start-node" className="block text-xs font-medium text-ink">
                  追溯起点节点编号
                </label>
                {startCategory !== "custom" && currentCategoryOptions.length > 0 ? (
                  <select
                    id="trace-start-node"
                    value={nodeInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNodeInput(val);
                      if (val) {
                        syncSearchParams(activeBaselineId, val, direction, maxDepthInput);
                        void executeTraceQuery(activeBaselineId, val, direction, maxDepthInput);
                      }
                    }}
                    className="w-full h-9 px-2.5 rounded-md border border-hairline bg-canvas text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring"
                  >
                    {currentCategoryOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="trace-start-node"
                    type="text"
                    value={nodeInput}
                    onChange={(e) => setNodeInput(e.target.value)}
                    placeholder="输入需求 / 约束 / 用例 / 执行记录 / 缺陷编号（如 REQ-001）"
                    className="w-full h-9 px-3 rounded-md border border-hairline bg-canvas text-xs font-mono text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring"
                  />
                )}
              </div>

              <div className="lg:col-span-3 space-y-1 min-w-0">
                <label htmlFor="trace-max-depth" className="block text-xs font-medium text-ink">
                  最大跳数限制（可选）
                </label>
                <select
                  id="trace-max-depth"
                  value={maxDepthInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setMaxDepthInput(val);
                    if (nodeInput.trim()) {
                      syncSearchParams(activeBaselineId, nodeInput, direction, val);
                      void executeTraceQuery(activeBaselineId, nodeInput, direction, val);
                    }
                  }}
                  className="w-full h-9 px-2.5 rounded-md border border-hairline bg-canvas text-xs text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring"
                >
                  <option value="">不限深度（全链路）</option>
                  <option value="1">1 跳（直连相邻节点）</option>
                  <option value="2">2 跳</option>
                  <option value="3">3 跳</option>
                  <option value="4">4 跳</option>
                </select>
              </div>

              <div className="lg:col-span-2">
                <button
                  type="submit"
                  disabled={!nodeInput.trim() || isLoadingTrace}
                  className="w-full h-9 px-4 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {isLoadingTrace ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                  ) : (
                    <Search className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>查询追溯</span>
                </button>
              </div>
            </div>

            {(casesError || defectsError) && (
              <div
                role="alert"
                className="p-3 rounded-lg border border-hairline bg-surface flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 text-[#a1202d] dark:text-[#ff9b9b]">
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {casesError && defectsError
                      ? `候选测试用例加载失败（${casesError}）；候选缺陷加载失败（${defectsError}）`
                      : casesError
                      ? `候选测试用例加载失败（${casesError}）`
                      : `候选缺陷加载失败（${defectsError}）`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {casesError && (
                    <button
                      type="button"
                      onClick={() => reloadCandidateCases(activeBaselineId)}
                      disabled={isRetryingCases}
                      className="h-7 px-2.5 rounded border border-hairline bg-canvas text-[11px] font-medium text-ink hover:bg-surface-strong inline-flex items-center gap-1 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={cn("w-3 h-3", isRetryingCases && "animate-spin")}
                        aria-hidden="true"
                      />
                      <span>重试加载用例</span>
                    </button>
                  )}
                  {defectsError && (
                    <button
                      type="button"
                      onClick={() => reloadCandidateDefects(activeBaselineId)}
                      disabled={isRetryingDefects}
                      className="h-7 px-2.5 rounded border border-hairline bg-canvas text-[11px] font-medium text-ink hover:bg-surface-strong inline-flex items-center gap-1 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={cn("w-3 h-3", isRetryingDefects && "animate-spin")}
                        aria-hidden="true"
                      />
                      <span>重试加载缺陷</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </form>

          {/* 追溯图谱主体（支持 501 空状态、404 报错与正常五层视图） */}
          <div className="rounded-xl border border-hairline bg-surface-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline">
              <div className="flex items-center gap-2">
                <Network className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                <h2 className="font-serif font-semibold text-base text-ink">
                  双向追溯链路图谱
                </h2>
              </div>
              {activeBaseline && (
                <span className="font-mono text-[11px] text-muted">
                  基线 {activeBaseline.id} · 快照校验 {activeBaseline.content_hash.slice(0, 8)}
                </span>
              )}
            </div>

            {isLoadingTrace || isLoadingContext ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs font-mono text-muted">
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>正在加载并计算基线追溯图...</span>
              </div>
            ) : traceNotImplemented ? (
              <EmptyState
                icon={Network}
                title="追溯查询尚未实现"
                description="后端追溯查询接口（GET /api/baselines/{id}/trace）返回 HTTP 501，M3 追溯引擎尚未启用。按照工程真实性要求，界面不显示示例数据或模拟节点。"
                hint="请等待 M3 追溯查询函数就绪后点击「刷新追溯数据」。"
                action={
                  <button
                    type="button"
                    onClick={() =>
                      nodeInput.trim() &&
                      executeTraceQuery(activeBaselineId, nodeInput, direction, maxDepthInput)
                    }
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md border border-hairline bg-canvas text-xs font-semibold text-ink hover:bg-surface-strong"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>重试查询</span>
                  </button>
                }
              />
            ) : traceError ? (
              <EmptyState
                icon={SearchX}
                title={
                  traceError.status === 404
                    ? "未找到对应的基线或追溯起点节点（HTTP 404）"
                    : "追溯查询失败"
                }
                description={traceError.message}
                hint="请确认所选编号确实存在于当前基线的需求、条目、用例、执行记录或缺陷表中。"
              />
            ) : traceResult ? (
              <TraceGraphView
                result={traceResult}
                modelId={selectedModelId}
                baselineId={activeBaselineId}
                selectedNodeId={selectedGraphNode?.id || null}
                onSelectNode={setSelectedGraphNode}
                onTraceFromNode={handleJumpTrace}
              />
            ) : (
              <EmptyState
                icon={Network}
                title="请选择起点节点发起追溯查询"
                description="上方支持选择当前基线的需求、约束条目、测试用例或缺陷，一键查看正向影响范围或反向证据来源。"
              />
            )}
          </div>

          {/* 覆盖缺口面板 (GET /api/baselines/{id}/coverage-gaps) */}
          <CoverageGapsPanel
            baselineId={activeBaselineId}
            gaps={coverageGaps}
            isLoading={isLoadingGaps}
            isNotImplemented={gapsNotImplemented}
            errorMessage={gapsError}
            onInspectNode={handleJumpTrace}
          />
        </>
      )}
    </div>
  );
};
