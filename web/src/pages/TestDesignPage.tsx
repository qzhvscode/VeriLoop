import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useSearchParams, Link } from "react-router-dom";
import {
  listModels,
  listBaselines,
  getBaseline,
  ModelSummary,
  BaselineSummary,
  type DecisionTable,
} from "@/api/models";
import {
  deriveTestCases,
  getTestCases,
  DerivedCase,
  TestMethod,
  type DtDerivation,
  type StDerivation,
} from "@/api/cases";
import { ApiError } from "@/api/client";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { MethodBadge } from "@/components/test-design/MethodBadge";
import { TestCaseDetail } from "@/components/test-design/TestCaseDetail";
import { ScriptReviewPanel } from "@/components/test-design/ScriptReviewPanel";
import {
  Sparkles,
  FlaskConical,
  Search,
  SlidersHorizontal,
  ShieldCheck,
  Loader2,
  ChevronRight,
  Filter,
  Layers,
  Wrench,
  AlertCircle,
  Database,
  RefreshCw,
} from "lucide-react";

export const TestDesignPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryModelId = searchParams.get("model_id") || searchParams.get("id");
  const queryBaselineId = searchParams.get("baseline");

  // 模型与基线列表
  const [models, setModels] = useState<ModelSummary[]>([]);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(queryModelId);
  const [baselines, setBaselines] = useState<BaselineSummary[]>([]);
  const [activeBaselineId, setActiveBaselineId] = useState<string | null>(queryBaselineId);

  // 用例数据与判定表条件快照
  const [cases, setCases] = useState<DerivedCase[]>([]);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [baselineDecisionTables, setBaselineDecisionTables] = useState<DecisionTable[]>([]);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);

  // 加载与状态
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [isLoadingCases, setIsLoadingCases] = useState(false);
  const [isDeriving, setIsDeriving] = useState(false);
  const [derivation501, setDerivation501] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 筛选与搜索
  const [methodFilter, setMethodFilter] = useState<"all" | TestMethod>("all");
  const [constraintFilter, setConstraintFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // 1.1 加载指定模型的全部基线列表 (GET /api/models/{id}/baselines)
  const loadBaselines = useCallback(
    async (modelId: string, preferredBaselineId?: string | null) => {
      try {
        const bList = await listBaselines(modelId);
        setBaselines(bList);

        if (bList.length > 0) {
          const matched = preferredBaselineId && bList.find((b) => b.id === preferredBaselineId);
          const last = bList[bList.length - 1];
          const chosen = matched ? matched.id : (last ? last.id : null);
          setActiveBaselineId(chosen);
          return chosen;
        } else {
          setActiveBaselineId(null);
          return null;
        }
      } catch {
        setBaselines([]);
        setActiveBaselineId(null);
        return null;
      }
    },
    []
  );

  // 1. 加载模型列表
  const loadModels = useCallback(async () => {
    try {
      setIsLoadingModels(true);
      setError(null);
      const data = await listModels();
      setModels(data);

      if (data.length > 0) {
        // 若当前未选中模型或选中的模型不存在，默认选择列表第一个
        const targetModel =
          (queryModelId && data.find((m) => m.id === queryModelId)) ||
          (selectedModelId && data.find((m) => m.id === selectedModelId)) ||
          data[0];

        if (targetModel) {
          setSelectedModelId(targetModel.id);
          const preferred = queryBaselineId || targetModel.latest_baseline_id;
          await loadBaselines(targetModel.id, preferred);
        }
      } else {
        setSelectedModelId(null);
        setActiveBaselineId(null);
        setBaselines([]);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "获取模型列表失败";
      setError(msg);
    } finally {
      setIsLoadingModels(false);
    }
  }, [queryModelId, queryBaselineId, selectedModelId, loadBaselines]);

  useEffect(() => {
    loadModels();
  }, [loadModels]);

  // 2.0 加载基线快照以获取判定表条件文字说明（仅在存在 DT 用例时按需调用 GET）
  const loadBaselineDecisionTables = useCallback(async (baselineId: string) => {
    try {
      setSnapshotError(null);
      const detail = await getBaseline(baselineId);
      setBaselineDecisionTables(detail.snapshot.decision_tables ?? []);
    } catch (err: unknown) {
      setBaselineDecisionTables([]);
      setSnapshotError(err instanceof Error ? err.message : "加载基线快照失败");
    }
  }, []);

  // 2. 加载基线用例列表（纯 GET 查询，进入页面不触发推导写入）
  const loadTestCases = useCallback(
    async (baselineId: string) => {
      try {
        setIsLoadingCases(true);
        setError(null);
        setDerivation501(false);
        const data = await getTestCases(baselineId);
        setCases(data);
        if (data.length > 0) {
          setSelectedCaseId((prev) =>
            prev && data.some((c) => c.test_case.id === prev)
              ? prev
              : data[0]?.test_case.id ?? null
          );
          if (data.some((c) => c.test_case.method === "DT")) {
            void loadBaselineDecisionTables(baselineId);
          } else {
            setBaselineDecisionTables([]);
            setSnapshotError(null);
          }
        } else {
          setSelectedCaseId(null);
          setBaselineDecisionTables([]);
          setSnapshotError(null);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "查询测试用例失败";
        setError(msg);
        setCases([]);
        setSelectedCaseId(null);
        setBaselineDecisionTables([]);
        setSnapshotError(null);
      } finally {
        setIsLoadingCases(false);
      }
    },
    [loadBaselineDecisionTables]
  );

  const activeBaseline = useMemo(() => {
    if (!activeBaselineId) return null;
    return baselines.find((b) => b.id === activeBaselineId) || null;
  }, [baselines, activeBaselineId]);

  useEffect(() => {
    if (activeBaseline?.derived) {
      loadTestCases(activeBaseline.id);
    } else {
      setCases([]);
      setSelectedCaseId(null);
      setBaselineDecisionTables([]);
      setSnapshotError(null);
    }
  }, [activeBaseline, loadTestCases]);

  // 3. 执行黑盒推导 (POST /api/baselines/{id}/derivations)
  const handleDerive = async () => {
    if (!activeBaselineId || isDeriving) return;

    try {
      setIsDeriving(true);
      setError(null);
      setDerivation501(false);
      const derived = await deriveTestCases(activeBaselineId);
      setCases(derived);
      setBaselines((prev) =>
        prev.map((b) =>
          b.id === activeBaselineId ? { ...b, derived: true, derived_at: new Date().toISOString() } : b
        )
      );
      if (derived.length > 0) {
        setSelectedCaseId(derived[0]?.test_case.id ?? null);
        if (derived.some((c) => c.test_case.method === "DT")) {
          void loadBaselineDecisionTables(activeBaselineId);
        }
      }
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 501) {
        setDerivation501(true);
      } else {
        const msg = err instanceof Error ? err.message : "执行推导失败";
        setError(msg);
      }
    } finally {
      setIsDeriving(false);
    }
  };

  // 切换选中的模型（加载该模型的全部基线列表）
  const handleSelectModel = async (modelId: string) => {
    setSelectedModelId(modelId);
    setDerivation501(false);
    setError(null);
    const targetModel = models.find((m) => m.id === modelId);
    const chosenBaseline = await loadBaselines(modelId, targetModel?.latest_baseline_id || null);

    // 同步 URL 参数
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      p.set("model_id", modelId);
      if (chosenBaseline) {
        p.set("baseline", chosenBaseline);
      } else {
        p.delete("baseline");
      }
      return p;
    });
  };

  // 切换选中的基线（支持在模型的全部历史/当前基线间切换）
  const handleSelectBaseline = (baselineId: string) => {
    setActiveBaselineId(baselineId);
    setDerivation501(false);
    setError(null);

    // 同步 URL 参数
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      if (selectedModelId) {
        p.set("model_id", selectedModelId);
      }
      p.set("baseline", baselineId);
      return p;
    });
  };

  // 提取当前用例中出现的所有约束供快速筛选
  const availableConstraints = useMemo(() => {
    const set = new Set<string>();
    cases.forEach((c) => set.add(c.test_case.constraint));
    return Array.from(set).sort();
  }, [cases]);

  // 按方法统计数量
  const methodCounts = useMemo(() => {
    const counts = { all: cases.length, ECP: 0, BVA: 0, DT: 0, ST: 0 };
    cases.forEach((c) => {
      const m = c.test_case.method as TestMethod;
      if (m in counts) {
        counts[m]++;
      }
    });
    return counts;
  }, [cases]);

  // 过滤后的用例列表
  const filteredCases = useMemo(() => {
    return cases.filter((c) => {
      // 方法过滤
      if (methodFilter !== "all" && c.test_case.method !== methodFilter) {
        return false;
      }
      // 约束过滤
      if (constraintFilter !== "all" && c.test_case.constraint !== constraintFilter) {
        return false;
      }
      // 搜索过滤（编号、约束、需求、输入、前置状态、事件、判定规则）
      if (searchQuery.trim() !== "") {
        const q = searchQuery.toLowerCase();
        const idMatch = c.test_case.id.toLowerCase().includes(q);
        const constraintMatch = c.test_case.constraint.toLowerCase().includes(q);
        const reqMatch = c.test_case.requirements.some((r) => r.toLowerCase().includes(q));
        const inputMatch = Object.entries(c.test_case.inputs).some(([k, v]) =>
          k.toLowerCase().includes(q) || String(v).toLowerCase().includes(q)
        );
        const preconditionMatch = (c.test_case.preconditions || []).some((p) =>
          p.toLowerCase().includes(q)
        );
        const derivationText = JSON.stringify(c.test_case.derivation || {}).toLowerCase();
        const derivationMatch = derivationText.includes(q);
        const expectedMatch = c.outcome.id.toLowerCase().includes(q);
        return (
          idMatch ||
          constraintMatch ||
          reqMatch ||
          inputMatch ||
          preconditionMatch ||
          derivationMatch ||
          expectedMatch
        );
      }
      return true;
    });
  }, [cases, methodFilter, constraintFilter, searchQuery]);

  // 当前选中详情项
  const selectedCase = useMemo(() => {
    if (!selectedCaseId) return null;
    return cases.find((c) => c.test_case.id === selectedCaseId) || null;
  }, [cases, selectedCaseId]);

  const activeModel = models.find((m) => m.id === selectedModelId);

  return (
    <div className="space-y-6">
      {/* 顶部标题栏与推导操作 */}
      <PageHeader
        title="测试设计"
        description="基于等价类、边界值、判定表与状态转换四种经典黑盒方法确定性推导测试用例，完整记录透明推导依据与 Oracle 预期。"
        tag="M1 测试设计引擎"
        actions={
          <div className="flex items-center xl:justify-end gap-2 flex-wrap w-full xl:w-auto">
            {/* 模型选择器 */}
            {models.length > 0 && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-hairline bg-surface text-xs min-w-0 max-w-full">
                <Database className="w-3.5 h-3.5 text-muted shrink-0" aria-hidden="true" />
                <label htmlFor="model-select" className="text-muted font-sans text-[11px] sr-only">
                  选择约束模型
                </label>
                <select
                  id="model-select"
                  value={selectedModelId || ""}
                  onChange={(e) => handleSelectModel(e.target.value)}
                  className="bg-transparent text-ink font-mono text-xs focus:outline-none cursor-pointer min-w-0 max-w-full truncate"
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      模型: {m.id.slice(0, 8)}... ({m.latest_baseline_id ? `最新 ${m.latest_baseline_id}` : "未封版"})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* 基线选择器（对接 GET /api/models/{id}/baselines 列出模型全部基线） */}
            {baselines.length > 0 && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-hairline bg-surface text-xs min-w-0 max-w-full">
                <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                <label htmlFor="baseline-select" className="text-muted font-sans text-[11px] sr-only">
                  选择需求基线
                </label>
                <select
                  id="baseline-select"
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

            {/* 根据基线的 derived 字段决定显示「已完成推导」状态还是「执行黑盒推导」按钮 */}
            {activeBaseline?.derived ? (
              <div className="flex items-center gap-1.5 h-9 px-3.5 rounded-md border border-hairline bg-surface text-xs font-mono text-ink shrink-0 whitespace-nowrap">
                <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                <span>基线已完成推导 ({cases.length} 条用例)</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] text-muted hidden lg:inline">
                  同一基线只能推导一次，结果会保存
                </span>
                <button
                  type="button"
                  onClick={handleDerive}
                  disabled={isDeriving || !activeBaselineId}
                  aria-label={
                    activeBaselineId
                      ? `对基线 ${activeBaselineId} 执行黑盒推导`
                      : "当前模型尚未建立需求基线，无法推导"
                  }
                  title="同一基线只能推导一次，结果会保存"
                  className="h-9 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 shrink-0 whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-focus-ring"
                >
                  {isDeriving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{isDeriving ? "正在推导用例..." : "执行黑盒推导"}</span>
                </button>
              </div>
            )}
          </div>
        }
      />

      {/* 错误提示栏 */}
      {error && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* 状态 1：系统暂无载入的约束模型 */}
      {!isLoadingModels && models.length === 0 && (
        <div className="rounded-xl border border-hairline bg-surface-card p-6">
          <EmptyState
            icon={Database}
            title="暂无载入的约束模型"
            description="测试设计引擎依赖受控约束模型与需求基线。请先在「需求评审」工作台导入业务规则模型 YAML 并开展条目评审。"
            hint="数据真实性准则：系统不使用预置的写死虚假数据，所有用例均通过确定性模型接口推导生成。"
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

      {/* 状态 2：模型已导入但尚未建立需求基线 */}
      {!isLoadingModels && models.length > 0 && !activeBaselineId && (
        <div className="rounded-xl border border-hairline bg-surface-card p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-hairline">
            <div className="text-xs font-mono text-muted">
              当前模型: <span className="text-ink font-semibold">{selectedModelId}</span>
            </div>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface border border-hairline text-muted">
              评审进度: {activeModel?.item_count ? `${activeModel.review_counts["approved"] || 0} / ${activeModel.item_count} 已通过` : "—"}
            </span>
          </div>

          <EmptyState
            icon={ShieldCheck}
            title="当前模型尚未建立需求基线"
            description="根据红线规则，测试用例推导与持久化必须严格基于不可篡改的需求基线（Baseline）。当前模型的约束条目尚未全部评审通过，或尚未执行基线封版。"
            hint="操作路径：在「需求评审」页核对全部约束条目为已通过 (approved) 且零校验错误，即可建立受控基线 (例如 TL-B1)。"
            action={
              <Link
                to={`/requirements?id=${selectedModelId}`}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90"
              >
                <span>前往需求评审页建立基线</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            }
          />
        </div>
      )}

      {/* 状态 3：基线已就绪，但推导算法尚未实现 (HTTP 501 空状态) */}
      {!isLoadingModels && activeBaselineId && derivation501 && (
        <div className="rounded-xl border border-hairline bg-surface-card p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-hairline">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-primary" aria-hidden="true" />
              <span className="text-xs font-mono text-ink">
                目标受控基线: <strong>{activeBaselineId}</strong>
              </span>
            </div>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface border border-hairline text-muted">
              {`契约接口: POST /api/baselines/${activeBaselineId}/derivations`}
            </span>
          </div>

          <EmptyState
            icon={Wrench}
            title="推导算法尚未实现"
            description="后端 M1 测试设计引擎（等价类划分与边界值分析推导算法 SPEC-002）尚在实现中（接口返回 HTTP 501）。系统严格遵守工程真实性红线，绝不在页面中造假或展示伪造用例。"
            hint="规格参考: docs/spec/SPEC-002_M1等价类与边界值推导.md。待算法内核就绪后，点击上方「执行黑盒推导」按钮即可自动持久化并呈现全量透明用例。"
            action={
              <button
                type="button"
                onClick={handleDerive}
                disabled={isDeriving}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md border border-hairline bg-surface text-ink text-xs font-semibold hover:bg-surface-strong"
              >
                {isDeriving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>重试推导接口</span>
              </button>
            }
          />
        </div>
      )}

      {/* 状态 4：基线已就绪，且尚未执行推导 (derived === false) */}
      {!isLoadingModels && activeBaselineId && !activeBaseline?.derived && !derivation501 && cases.length === 0 && !isLoadingCases && (
        <div className="rounded-xl border border-hairline bg-surface-card p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-hairline">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-primary" aria-hidden="true" />
              <span className="text-xs font-mono text-ink">
                目标受控基线: <strong>{activeBaselineId}</strong>
              </span>
            </div>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface border border-hairline text-muted">
              状态: 0 条用例记录
            </span>
          </div>

          <EmptyState
            icon={FlaskConical}
            title="需求基线已就绪，尚未执行黑盒推导"
            description={`已选定需求基线 [${activeBaselineId}]。点击下方按钮，即可运行等价类划分 (ECP) 与边界值分析 (BVA) 推导引擎生成受控用例。`}
            hint="提示：同一基线只能推导一次，结果会保存并写入数据库。生成的每条用例均记录推导依据、约束证据与 Oracle 预期断言。"
            action={
              <button
                type="button"
                onClick={handleDerive}
                disabled={isDeriving}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {isDeriving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>执行黑盒推导</span>
              </button>
            }
          />
        </div>
      )}

      {/* 状态 5：用例已就绪，展现主从双栏工作台 */}
      {cases.length > 0 && (
        <div className="space-y-4">
          {/* 筛选与搜索工具条 */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-hairline bg-surface-card text-xs">
            {/* 方法学筛选 Tabs */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <SlidersHorizontal className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
              <span className="font-serif font-semibold text-ink mr-1">黑盒方法:</span>
              <button
                type="button"
                onClick={() => setMethodFilter("all")}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  methodFilter === "all"
                    ? "bg-surface-strong text-ink border border-hairline font-semibold shadow-xs"
                    : "bg-surface text-muted hover:text-ink border border-transparent"
                }`}
              >
                全部 ({methodCounts.all})
              </button>
              <button
                type="button"
                onClick={() => setMethodFilter("ECP")}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  methodFilter === "ECP"
                    ? "bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-800 font-semibold shadow-xs"
                    : "bg-surface text-muted hover:text-ink border border-transparent"
                }`}
              >
                等价类 ECP ({methodCounts.ECP})
              </button>
              <button
                type="button"
                onClick={() => setMethodFilter("BVA")}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  methodFilter === "BVA"
                    ? "bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-800 font-semibold shadow-xs"
                    : "bg-surface text-muted hover:text-ink border border-transparent"
                }`}
              >
                边界值 BVA ({methodCounts.BVA})
              </button>
              <button
                type="button"
                onClick={() => setMethodFilter("DT")}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  methodFilter === "DT"
                    ? "bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 font-semibold shadow-xs"
                    : "bg-surface text-muted hover:text-ink border border-transparent"
                }`}
              >
                判定表 DT ({methodCounts.DT})
              </button>
              <button
                type="button"
                onClick={() => setMethodFilter("ST")}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  methodFilter === "ST"
                    ? "bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-300 dark:border-teal-800 font-semibold shadow-xs"
                    : "bg-surface text-muted hover:text-ink border border-transparent"
                }`}
              >
                状态机 ST ({methodCounts.ST})
              </button>
            </div>

            {/* 约束选择与搜索框 */}
            <div className="flex items-center gap-2 flex-wrap">
              {availableConstraints.length > 1 && (
                <div className="flex items-center gap-1 px-2 py-1 rounded border border-hairline bg-surface text-xs">
                  <Filter className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
                  <select
                    value={constraintFilter}
                    onChange={(e) => setConstraintFilter(e.target.value)}
                    className="bg-transparent text-ink font-mono text-xs focus:outline-none cursor-pointer"
                  >
                    <option value="all">全部约束 ({availableConstraints.length})</option>
                    {availableConstraints.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-muted absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索用例编号/约束/需求..."
                  className="h-8 pl-8 pr-3 rounded-md border border-hairline bg-surface text-xs font-mono text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring w-48 sm:w-60"
                />
              </div>
            </div>
          </div>

          {/* 双栏工作台：左侧用例列表，右侧透明推导依据与 Oracle 断言 */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* 左侧用例清单列表 (5/12) */}
            <div className="lg:col-span-5 rounded-xl border border-hairline bg-surface-card overflow-hidden">
              <div className="p-4 border-b border-hairline flex items-center justify-between bg-canvas/30">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-primary" aria-hidden="true" />
                  <h3 className="font-serif font-semibold text-xs text-ink">
                    用例清单列表
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-muted">
                  当前筛选: {filteredCases.length} / {cases.length} 条
                </span>
              </div>

              {filteredCases.length === 0 ? (
                <div className="p-8 text-center text-muted text-xs">
                  未找到符合筛选条件的测试用例
                </div>
              ) : (
                <div className="divide-y divide-hairline max-h-[720px] overflow-y-auto">
                  {filteredCases.map((c) => {
                    const isSelected = selectedCaseId === c.test_case.id;

                    return (
                      <div
                        key={c.test_case.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedCaseId(c.test_case.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedCaseId(c.test_case.id);
                          }
                        }}
                        className={`p-3.5 text-left cursor-pointer transition-colors block w-full focus:outline-none focus:ring-1 focus:ring-focus-ring ${
                          isSelected
                            ? "bg-surface-strong border-l-3 border-l-primary"
                            : "hover:bg-surface"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="font-mono font-bold text-xs text-ink truncate">
                            {c.test_case.id}
                          </span>
                          <MethodBadge method={c.test_case.method} showLabel={false} />
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-muted font-mono mb-1">
                          <span className="truncate max-w-[200px]" title={c.test_case.constraint}>
                            {c.test_case.constraint}
                          </span>
                          <span className="text-ink font-medium">
                            {c.outcome.id}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                          {c.test_case.requirements.map((req) => (
                            <span
                              key={req}
                              className="text-[10px] font-mono px-1 py-0.2 rounded bg-surface text-muted border border-hairline"
                            >
                              {req}
                            </span>
                          ))}
                          <span className="text-[10px] text-muted ml-auto font-mono truncate max-w-[230px]">
                            {c.test_case.method === "ST"
                              ? (() => {
                                  const st = c.test_case.derivation as unknown as Partial<StDerivation>;
                                  const stateLabel =
                                    st?.state || c.test_case.preconditions?.[0] || "—";
                                  return st?.event
                                    ? `前置: ${stateLabel} · 事件: ${st.event}`
                                    : `前置: ${stateLabel}`;
                                })()
                              : c.test_case.method === "DT"
                              ? (() => {
                                  const dt = c.test_case.derivation as unknown as Partial<DtDerivation>;
                                  const condCount = dt?.conditions
                                    ? Object.keys(dt.conditions).length
                                    : 0;
                                  return dt?.rule
                                    ? `规则 ${dt.rule} · ${condCount} 项条件`
                                    : "判定表规则";
                                })()
                              : `输入: ${Object.values(c.test_case.inputs).join(", ")}`}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 右侧用例推导与 Oracle 依据详情 (7/12) */}
            <div className="lg:col-span-7">
              <TestCaseDetail
                derivedCase={selectedCase}
                decisionTables={baselineDecisionTables}
                snapshotError={snapshotError}
                onRetrySnapshot={() =>
                  activeBaselineId && void loadBaselineDecisionTables(activeBaselineId)
                }
              />
              {selectedCase && activeBaselineId && (
                <ScriptReviewPanel
                  key={`${activeBaselineId}-${selectedCase.test_case.id}`}
                  baselineId={activeBaselineId}
                  derivedCase={selectedCase}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
