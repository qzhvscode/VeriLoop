import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useSearchParams, Link } from "react-router-dom";
import {
  Play,
  PlayCircle,
  Layers,
  Monitor,
  GripVertical,
  Database,
  ShieldCheck,
  AlertCircle,
  Loader2,
  RefreshCw,
  ServerOff,
  AlertTriangle,
  SearchX,
  ChevronRight,
  ListFilter,
  History,
  CheckSquare,
  Square,
  ExternalLink,
  Bug,
  ArrowRight,
  GitBranch,
} from "lucide-react";
import {
  listModels,
  listBaselines,
  type ModelSummary,
  type BaselineSummary,
} from "@/api/models";
import {
  startRun,
  listBaselineRuns,
  getRun,
  getRunExecutions,
  listBaselineTestCases,
  type TestRun,
  type ExecutionRecord,
  type BaselineTestCaseItem,
  type SkippedCaseInfo,
} from "@/api/runs";
import {
  listDefects,
  correctExecutionVerdict,
  confirmDefect,
  type Defect,
  type CorrectExecutionPayload,
} from "@/api/defects";
import { ApiError } from "@/api/client";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { VerdictBadge } from "@/components/common/VerdictBadge";
import { VerdictLegend } from "@/components/common/VerdictLegend";
import { RunStatusBadge } from "@/components/execution/RunStatusBadge";
import { PendingVerdictBadge } from "@/components/execution/PendingVerdictBadge";
import { DefectStatusBadge } from "@/components/execution/DefectStatusBadge";
import { RunDefectsPanel } from "@/components/execution/RunDefectsPanel";
import {
  RunVerdictSummary,
  type VerdictFilterKey,
} from "@/components/execution/RunVerdictSummary";
import { ExecutionDetail } from "@/components/execution/ExecutionDetail";
import { cn } from "@/lib/utils";
import { modelLabel } from "@/utils/labels";
import { RunConfirmDialog } from "@/components/execution/RunConfirmDialog";

interface RunErrorBanner {
  status: 503 | 409 | 404;
  kind: "target_unavailable" | "un_derived" | "busy" | "missing_cases" | "missing_baseline";
  title: string;
  description: string;
  hint: string;
  endpoint: string;
  missingCaseIds?: string[];
}

function buildRunErrorBanner(
  err: ApiError,
  baselineId: string,
  endpoint: string
): RunErrorBanner | null {
  if (err.status === 503) {
    return {
      status: 503,
      kind: "target_unavailable",
      title: "未配置靶场实例地址（HTTP 503）",
      description: `接口返回：${err.message || "未配置靶场地址"}。后端尚未配置隔离靶场环境变量 VERILOOP_TRAINLAB_URL，因此无法连接被测系统发起确定性运行。`,
      hint: "工程真实性准则：系统不会在未连接真实靶场时伪造执行进度、假装通过或模拟通信报文。请在后端启动环境中配置 VERILOOP_TRAINLAB_URL 后重试。",
      endpoint,
    };
  }
  if (err.status === 409) {
    if (err.message.includes("推导")) {
      return {
        status: 409,
        kind: "un_derived",
        title: "基线尚未推导用例（HTTP 409）",
        description: `基线 [${baselineId}] 尚未完成 M1 测试设计推导（接口返回：${err.message}），因此无法直接发起执行。`,
        hint: "请先前往「测试设计」工作台触发用例推导并保存后，再返回本页发起测试运行。",
        endpoint,
      };
    }
    return {
      status: 409,
      kind: "busy",
      title: "靶场实例正忙，存在进行中的运行（HTTP 409）",
      description: `同一隔离 TrainLab 靶场同一时刻只允许执行一个运行任务（接口返回：${err.message || "靶场已有运行"}）。`,
      hint: "请等待当前靶场运行结束后点击「刷新运行列表」，或稍后重试发起运行。",
      endpoint,
    };
  }
  if (err.status === 404) {
    const detail = (err.data as { detail?: { missing_case_ids?: unknown } | string } | undefined)
      ?.detail;
    if (
      detail &&
      typeof detail === "object" &&
      Array.isArray(detail.missing_case_ids) &&
      detail.missing_case_ids.length > 0
    ) {
      const missingIds = detail.missing_case_ids.map(String);
      return {
        status: 404,
        kind: "missing_cases",
        title: "所选用例不存在或不属于当前基线（HTTP 404）",
        description: `以下所选用例编号在基线 [${baselineId}] 中不存在：${missingIds.join("、")}。可能该基线用例已变更或所选子集已失效。`,
        hint: "请点击「重置为全部用例」以重新同步当前基线的最新用例集合。",
        endpoint,
        missingCaseIds: missingIds,
      };
    }
    return {
      status: 404,
      kind: "missing_baseline",
      title: "目标需求基线或运行记录不存在（HTTP 404）",
      description: `请求资源未找到（接口返回：${err.message}）。请确认基线 [${baselineId}] 是否仍然有效。`,
      hint: "请刷新模型与基线列表后重新选择有效基线。",
      endpoint,
    };
  }
  return null;
}

/**
 * 执行与判定工作台（T13.3 第 2 项 / Issue #46，对齐 web/DESIGN.md 第 6 节）
 * 核心约束：
 * - 页面打开只调用 GET 查询模型、基线、运行列表与执行记录，绝不自动触发 POST 运行
 * - verdict 为 null 时显示「待判定」，绝不自行推算 PASS/FAIL
 * - 运行进度状态（运行中、已完成、已中止）与六类判定结论严格区分配色
 * - 后端返回 503（未配置靶场）时呈现明确说明，绝不伪造运行数据
 */
export const ExecutionPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryModelId = searchParams.get("model_id") || searchParams.get("id");
  const queryBaselineId = searchParams.get("baseline");
  const queryRunId = searchParams.get("run_id");

  // 模型与基线
  const [models, setModels] = useState<ModelSummary[]>([]);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(queryModelId);
  const [baselines, setBaselines] = useState<BaselineSummary[]>([]);
  const [activeBaselineId, setActiveBaselineId] = useState<string | null>(queryBaselineId);

  // 基线可用用例（用于展示或挑选子集执行，纯只读 GET）
  const [baselineCases, setBaselineCases] = useState<BaselineTestCaseItem[]>([]);
  const [selectedCaseIds, setSelectedCaseIds] = useState<string[] | null>(null);
  const [showScopePicker, setShowScopePicker] = useState(false);

  // 运行历史与当前选中运行
  const [runs, setRuns] = useState<TestRun[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(queryRunId);
  const [activeRunDetail, setActiveRunDetail] = useState<TestRun | null>(null);
  const [executions, setExecutions] = useState<ExecutionRecord[]>([]);

  // 缺陷与人工更正状态（T14.5 第 1 条）
  const [defects, setDefects] = useState<Defect[]>([]);
  const [isLoadingDefects, setIsLoadingDefects] = useState(false);
  const [defectsError, setDefectsError] = useState<string | null>(null);
  const [lastCorrectedBy, setLastCorrectedBy] = useState<string>("");

  // 选中执行记录与跳过记录
  const [selectedExecutionId, setSelectedExecutionId] = useState<string | null>(null);
  const [selectedSkipped, setSelectedSkipped] = useState<SkippedCaseInfo | null>(null);
  const [verdictFilter, setVerdictFilter] = useState<VerdictFilterKey>(null);

  // 右侧视图模式（执行证据 / 本次运行缺陷 / 靶场画面预览）
  const [rightTab, setRightTab] = useState<"evidence" | "defects" | "target">("evidence");
  const [embedTargetFrame, setEmbedTargetFrame] = useState(false);

  // 加载与错误状态
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [isLoadingRuns, setIsLoadingRuns] = useState(false);
  const [isLoadingExecutions, setIsLoadingExecutions] = useState(false);
  const [isStartingRun, setIsStartingRun] = useState(false);
  const [executor, setExecutor] = useState<"adapter" | "script">("adapter");
  const [confirmingRun, setConfirmingRun] = useState(false);
  const [runErrorBanner, setRunErrorBanner] = useState<RunErrorBanner | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>("");

  // 分栏比例状态（DESIGN.md 第 6 节：默认左侧 40%，右侧 60%，支持拖动调节）
  const [leftRatio, setLeftRatio] = useState<number>(40);
  const isDraggingRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!isDraggingRef.current || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const newRatio = Math.round((offsetX / rect.width) * 100);
    if (newRatio >= 25 && newRatio <= 75) {
      setLeftRatio(newRatio);
    }
  }, []);

  const handleMouseUp = useCallback(() => {
    isDraggingRef.current = false;
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
  }, []);

  useEffect(() => {
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [handleMouseMove, handleMouseUp]);

  const handleDragStart = () => {
    isDraggingRef.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };

  const handleSeparatorKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") {
      setLeftRatio((prev) => Math.max(25, prev - 2));
    } else if (e.key === "ArrowRight") {
      setLeftRatio((prev) => Math.min(75, prev + 2));
    }
  };

  // 1. 加载指定模型的基线列表 (GET /api/models/{id}/baselines)
  const loadBaselines = useCallback(
    async (modelId: string, preferredBaselineId?: string | null) => {
      try {
        const bList = await listBaselines(modelId);
        setBaselines(bList);
        if (bList.length > 0) {
          const matched = preferredBaselineId && bList.find((b) => b.id === preferredBaselineId);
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

  // 2. 初始化加载模型列表 (GET /api/models)
  const loadModels = useCallback(async () => {
    try {
      setIsLoadingModels(true);
      setError(null);
      const data = await listModels();
      setModels(data);

      if (data.length > 0) {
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
        setBaselines([]);
        setActiveBaselineId(null);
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

  const activeBaseline = useMemo(() => {
    if (!activeBaselineId) return null;
    return baselines.find((b) => b.id === activeBaselineId) || null;
  }, [baselines, activeBaselineId]);

  const activeModel = useMemo(
    () => models.find((m) => m.id === selectedModelId) || null,
    [models, selectedModelId]
  );

  // 加载指定基线下的全部缺陷（GET /api/defects?baseline_id=）
  const loadBaselineDefects = useCallback(async (baselineId: string) => {
    try {
      setIsLoadingDefects(true);
      setDefectsError(null);
      const data = await listDefects({ baseline_id: baselineId });
      setDefects(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "加载缺陷列表失败";
      setDefectsError(msg);
      setDefects([]);
    } finally {
      setIsLoadingDefects(false);
    }
  }, []);

  // 3. 加载选中基线的运行记录与基线用例列表（纯 GET 只读）
  const loadBaselineData = useCallback(
    async (baselineId: string, derived: boolean) => {
      try {
        setIsLoadingRuns(true);
        setError(null);
        setRunErrorBanner(null);

        const [runsData, casesData] = await Promise.all([
          listBaselineRuns(baselineId),
          derived ? listBaselineTestCases(baselineId) : Promise.resolve([]),
        ]);

        setRuns(runsData);
        setBaselineCases(casesData);
        setSelectedCaseIds(null);
        void loadBaselineDefects(baselineId);

        if (runsData.length > 0) {
          setSelectedRunId((prev) => {
            if (queryRunId && runsData.some((r) => r.id === queryRunId)) return queryRunId;
            if (prev && runsData.some((r) => r.id === prev)) return prev;
            return runsData[0]?.id ?? null;
          });
        } else {
          setSelectedRunId(null);
          setActiveRunDetail(null);
          setExecutions([]);
          setSelectedExecutionId(null);
          setSelectedSkipped(null);
        }
      } catch (err: unknown) {
        if (err instanceof ApiError && err.status === 404) {
          const banner = buildRunErrorBanner(
            err,
            baselineId,
            `GET /api/baselines/${baselineId}/runs`
          );
          if (banner) setRunErrorBanner(banner);
        } else {
          const msg = err instanceof Error ? err.message : "查询运行历史失败";
          setError(msg);
        }
        setRuns([]);
        setSelectedRunId(null);
      } finally {
        setIsLoadingRuns(false);
      }
    },
    [queryRunId, loadBaselineDefects]
  );

  useEffect(() => {
    if (activeBaselineId && activeBaseline) {
      loadBaselineData(activeBaselineId, activeBaseline.derived);
    } else if (activeBaselineId && baselines.length === 0) {
      // 基线尚未通过 listBaselines 返回但可能经 URL 指定时，先只读获取运行历史
      loadBaselineData(activeBaselineId, false);
    } else {
      setRuns([]);
      setBaselineCases([]);
      setSelectedRunId(null);
      setActiveRunDetail(null);
      setExecutions([]);
    }
  }, [activeBaselineId, activeBaseline, baselines.length, loadBaselineData]);

  // 4. 加载单次运行详情及执行记录 (GET /api/runs/{id} & GET /api/runs/{id}/executions)
  const loadRunDetailAndExecutions = useCallback(
    async (runId: string) => {
      try {
        setIsLoadingExecutions(true);
        setError(null);
        const [runDetail, execList] = await Promise.all([
          getRun(runId),
          getRunExecutions(runId),
        ]);
        setActiveRunDetail(runDetail);
        setExecutions(execList);
        setSelectedSkipped(null);
        setSelectedExecutionId((prev) =>
          prev && execList.some((e) => e.id === prev) ? prev : execList[0]?.id ?? null
        );
        setVerdictFilter(null);
      } catch (err: unknown) {
        if (err instanceof ApiError && err.status === 404 && activeBaselineId) {
          const banner = buildRunErrorBanner(
            err,
            activeBaselineId,
            `GET /api/runs/${runId}`
          );
          if (banner) setRunErrorBanner(banner);
        } else {
          const msg = err instanceof Error ? err.message : "获取执行记录失败";
          setError(msg);
        }
        setExecutions([]);
      } finally {
        setIsLoadingExecutions(false);
      }
    },
    [activeBaselineId]
  );

  useEffect(() => {
    if (selectedRunId) {
      loadRunDetailAndExecutions(selectedRunId);
    } else {
      setActiveRunDetail(null);
      setExecutions([]);
      setSelectedExecutionId(null);
      setSelectedSkipped(null);
    }
  }, [selectedRunId, loadRunDetailAndExecutions]);

  const hasEmptyCaseSelection =
    selectedCaseIds !== null && selectedCaseIds.length === 0;

  // 5. 发起同步测试运行（仅用户点击触发 POST /api/baselines/{id}/runs）
  const performStartRun = async () => {
    setConfirmingRun(false);
    // 防御：执行范围全部取消勾选时绝不允许回落为「不限范围」，直接阻断发起
    if (!activeBaselineId || isStartingRun || hasEmptyCaseSelection) return;

    try {
      setIsStartingRun(true);
      setError(null);
      setRunErrorBanner(null);
      setLiveAnnouncement("正在对 TrainLab 靶场发起同步测试运行...");

      const payloadCaseIds = selectedCaseIds !== null ? selectedCaseIds : undefined;

      const createdRun = await startRun(activeBaselineId, payloadCaseIds, executor);

      // 刷新运行列表并选中新建运行
      setRuns((prev) => [createdRun, ...prev.filter((r) => r.id !== createdRun.id)]);
      setSelectedRunId(createdRun.id);
      setActiveRunDetail(createdRun);
      await loadRunDetailAndExecutions(createdRun.id);
      void loadBaselineDefects(activeBaselineId);

      setLiveAnnouncement(
        `测试运行已完成，状态：${createdRun.status}，失败 ${createdRun.counts.FAIL} 条，通过 ${createdRun.counts.PASS} 条，待判定 ${createdRun.counts.pending} 条。`
      );
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        const banner = buildRunErrorBanner(
          err,
          activeBaselineId,
          `POST /api/baselines/${activeBaselineId}/runs`
        );
        if (banner) {
          setRunErrorBanner(banner);
          setLiveAnnouncement(`${banner.title}：${banner.description}`);
          return;
        }
      }
      const msg = err instanceof Error ? err.message : "发起测试运行失败";
      setError(msg);
      setLiveAnnouncement(`测试运行启动失败：${msg}`);
    } finally {
      setIsStartingRun(false);
    }
  };

  // 6. 提交结论更正（POST /api/executions/{id}/correction）并刷新运行计数与缺陷列表
  const handleCorrectVerdict = async (
    executionId: string,
    payload: CorrectExecutionPayload
  ) => {
    const updatedExec = await correctExecutionVerdict(executionId, payload);
    setLastCorrectedBy(payload.corrected_by);

    setExecutions((prev) =>
      prev.map((item) => (item.id === executionId ? updatedExec : item))
    );

    if (selectedRunId) {
      try {
        const refreshedRun = await getRun(selectedRunId);
        setActiveRunDetail(refreshedRun);
        setRuns((prev) =>
          prev.map((r) => (r.id === refreshedRun.id ? refreshedRun : r))
        );
      } catch {
        // 运行汇总刷新失败不影响已完成的更正返回结果
      }
    }

    if (activeBaselineId) {
      await loadBaselineDefects(activeBaselineId);
    }

    setLiveAnnouncement(
      `已将用例 ${updatedExec.case_id} 结论从 ${updatedExec.verdict} 更正为 ${updatedExec.corrected_verdict}，原结论已保留。`
    );
  };

  // 7. 确认待确认缺陷（POST /api/defects/{id}/confirm）并同步关联执行记录状态
  const handleConfirmDefect = async (defectId: string, description: string) => {
    const confirmed = await confirmDefect(defectId, { description });

    setDefects((prev) =>
      prev.map((d) => (d.id === defectId ? confirmed : d))
    );

    setExecutions((prev) =>
      prev.map((exec) => ({
        ...exec,
        defects: exec.defects?.map((ref) =>
          ref.id === defectId ? { ...ref, status: confirmed.status } : ref
        ),
      }))
    );

    setLiveAnnouncement(`缺陷 #${confirmed.id.slice(0, 8)} 已确认为「${confirmed.status}」。`);
  };

  // 切换模型 / 基线 / 运行
  const handleSelectModel = async (modelId: string) => {
    setSelectedModelId(modelId);
    setRunErrorBanner(null);
    setError(null);
    const targetModel = models.find((m) => m.id === modelId);
    const chosenBaseline = await loadBaselines(modelId, targetModel?.latest_baseline_id || null);

    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      p.set("model_id", modelId);
      if (chosenBaseline) p.set("baseline", chosenBaseline);
      else p.delete("baseline");
      p.delete("run_id");
      return p;
    });
  };

  const handleSelectBaseline = (baselineId: string) => {
    setActiveBaselineId(baselineId);
    setRunErrorBanner(null);
    setError(null);

    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      if (selectedModelId) p.set("model_id", selectedModelId);
      p.set("baseline", baselineId);
      p.delete("run_id");
      return p;
    });
  };

  const handleSelectRun = (runId: string) => {
    setSelectedRunId(runId);
    setRightTab("evidence");
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      if (selectedModelId) p.set("model_id", selectedModelId);
      if (activeBaselineId) p.set("baseline", activeBaselineId);
      p.set("run_id", runId);
      return p;
    });
  };

  // 用例范围勾选控制
  const toggleCaseSelection = (caseId: string) => {
    const currentSet = new Set(
      selectedCaseIds !== null ? selectedCaseIds : baselineCases.map((c) => c.test_case.id)
    );
    if (currentSet.has(caseId)) {
      currentSet.delete(caseId);
    } else {
      currentSet.add(caseId);
    }
    if (currentSet.size === baselineCases.length) {
      setSelectedCaseIds(null);
    } else {
      setSelectedCaseIds(Array.from(currentSet));
    }
  };

  // 筛选后的执行记录与跳过记录（汇总计数按有效结论统计：优先取 corrected_verdict）
  const filteredExecutions = useMemo(() => {
    if (verdictFilter === null) return executions;
    if (verdictFilter === "SKIPPED") return [];
    if (verdictFilter === "PENDING") {
      return executions.filter((e) => (e.corrected_verdict ?? e.verdict) === null);
    }
    return executions.filter(
      (e) => (e.corrected_verdict ?? e.verdict) === verdictFilter
    );
  }, [executions, verdictFilter]);

  const currentRunDefects = useMemo(() => {
    if (!selectedRunId) return [];
    return defects.filter((d) => d.run_id === selectedRunId);
  }, [defects, selectedRunId]);

  const pendingConfirmDefectsCount = useMemo(
    () => currentRunDefects.filter((d) => d.status === "待确认").length,
    [currentRunDefects]
  );

  const filteredSkipped = useMemo(() => {
    if (!activeRunDetail) return [];
    if (verdictFilter === null || verdictFilter === "SKIPPED") {
      return activeRunDetail.skipped;
    }
    return [];
  }, [activeRunDetail, verdictFilter]);

  const baselineCaseMap = useMemo(() => {
    const map = new Map<string, BaselineTestCaseItem["test_case"]>();
    baselineCases.forEach((item) => {
      map.set(item.test_case.id, item.test_case);
    });
    return map;
  }, [baselineCases]);

  const selectedExecution = useMemo(() => {
    if (!selectedExecutionId) return null;
    return executions.find((e) => e.id === selectedExecutionId) || null;
  }, [executions, selectedExecutionId]);

  const activeRun = activeRunDetail || runs.find((r) => r.id === selectedRunId) || null;
  const canStartRun = Boolean(activeBaselineId && activeBaseline?.derived && !isStartingRun);

  return (
    <div className="space-y-6">
      {/* 可访问性实时状态播报（DESIGN.md §9） */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {/* 顶部标题栏与模型 / 基线 / 发起运行控制 */}
      <PageHeader
        title="执行与判定"
        description="基于受控需求基线向隔离 TrainLab 靶场发起确定性执行，严格依据 SPEC-003 展示准备步骤、原始证据与六类结论。"
        tag="M2 证据判定引擎"
        actions={
          <div className="flex items-center xl:justify-end gap-2 flex-wrap w-full xl:w-auto">
            {/* 模型选择器 */}
            {models.length > 0 && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-hairline bg-surface text-xs min-w-0 max-w-full">
                <Database className="w-3.5 h-3.5 text-muted shrink-0" aria-hidden="true" />
                <label htmlFor="exec-model-select" className="sr-only">
                  选择约束模型
                </label>
                <select
                  id="exec-model-select"
                  value={selectedModelId || ""}
                  onChange={(e) => handleSelectModel(e.target.value)}
                  className="bg-transparent text-ink font-mono text-xs focus:outline-none cursor-pointer min-w-0 max-w-full truncate"
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id} title={m.id}>
                      {modelLabel(m)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* 基线选择器 */}
            {baselines.length > 0 && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-hairline bg-surface text-xs min-w-0 max-w-full">
                <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                <label htmlFor="exec-baseline-select" className="sr-only">
                  选择需求基线
                </label>
                <select
                  id="exec-baseline-select"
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

            {/* 用例范围选择器开关 */}
            {activeBaseline?.derived && baselineCases.length > 0 && (
              <button
                type="button"
                onClick={() => setShowScopePicker((prev) => !prev)}
                aria-expanded={showScopePicker}
                aria-label="选择本次执行的测试用例范围"
                className="h-9 px-3 rounded-md border border-hairline bg-canvas text-ink text-xs font-medium hover:bg-surface-card flex items-center gap-1.5 shrink-0 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
              >
                <ListFilter className="w-3.5 h-3.5 text-muted shrink-0" aria-hidden="true" />
                <span>
                  {selectedCaseIds === null
                    ? `全部用例 (${baselineCases.length})`
                    : `已选 ${selectedCaseIds.length} / ${baselineCases.length}`}
                </span>
              </button>
            )}

            {/* 执行方式：手写适配层或已批准的接口脚本（SPEC-009） */}
            {activeBaseline?.derived && (
              <div className="h-9 px-2 rounded-md border border-hairline bg-canvas flex items-center gap-1 shrink-0">
                <label htmlFor="run-executor-select" className="text-[11px] text-muted whitespace-nowrap">
                  执行方式
                </label>
                <select
                  id="run-executor-select"
                  value={executor}
                  onChange={(e) => setExecutor(e.target.value === "script" ? "script" : "adapter")}
                  className="bg-transparent text-ink text-xs focus:outline-none cursor-pointer"
                >
                  <option value="adapter">手写适配层</option>
                  <option value="script">已批准脚本</option>
                </select>
              </div>
            )}

            {/* 发起测试运行按钮 */}
            <button
              type="button"
              onClick={() => setConfirmingRun(true)}
              disabled={!canStartRun || hasEmptyCaseSelection}
              aria-haspopup="dialog"
              aria-label={
                hasEmptyCaseSelection
                  ? "未勾选任何用例，已禁用发起测试运行"
                  : activeBaselineId
                  ? `对基线 ${activeBaselineId} 发起测试运行`
                  : "当前无可用已推导基线，无法发起运行"
              }
              title={
                hasEmptyCaseSelection
                  ? "未勾选任何用例，请至少勾选 1 条用例后发起运行"
                  : undefined
              }
              className="h-9 px-4 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              {isStartingRun ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{isStartingRun ? "正在同步执行..." : "发起测试运行"}</span>
            </button>
          </div>
        }
      />

      {confirmingRun && activeBaselineId && (
        <RunConfirmDialog
          baselineId={activeBaselineId}
          caseCount={selectedCaseIds !== null ? selectedCaseIds.length : null}
          totalCases={baselineCases.length}
          executor={executor}
          onConfirm={() => void performStartRun()}
          onCancel={() => setConfirmingRun(false)}
        />
      )}

      {/* 顶部六类判定结论轻量图例 */}
      <VerdictLegend variant="bar" />

      {/* 可选：用例执行范围多选抽屉 */}
      {showScopePicker && baselineCases.length > 0 && (
        <div
          role="region"
          aria-label="挑选要执行的测试用例"
          className="rounded-xl border border-hairline bg-surface-card p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-hairline flex-wrap">
            <div className="text-xs font-serif font-semibold text-ink">
              挑选本次运行的用例范围（共 {baselineCases.length} 条，至少勾选 1 条方可发起运行）
            </div>
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setSelectedCaseIds(null);
                  setRunErrorBanner(null);
                }}
                className="text-ink hover:underline font-medium"
              >
                全选
              </button>
              <span className="text-hairline">|</span>
              <button
                type="button"
                onClick={() => setSelectedCaseIds([])}
                className="text-muted hover:text-ink hover:underline"
              >
                清空
              </button>
            </div>
          </div>

          {hasEmptyCaseSelection && (
            <div
              role="status"
              className="px-3 py-2 rounded-md border border-hairline bg-surface text-xs text-ink flex items-center gap-2"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-body shrink-0" aria-hidden="true" />
              <span>当前未勾选任何用例，「发起测试运行」已禁用；请至少勾选 1 条用例或点击「全选」。</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
            {baselineCases.map((item) => {
              const cid = item.test_case.id;
              const isChecked =
                selectedCaseIds === null || selectedCaseIds.includes(cid);
              return (
                <button
                  key={cid}
                  type="button"
                  onClick={() => toggleCaseSelection(cid)}
                  aria-pressed={isChecked}
                  aria-label={`${isChecked ? "取消选择" : "选择"}用例 ${cid}`}
                  className={cn(
                    "flex items-center gap-2 px-2.5 py-1.5 rounded-md border text-left text-xs font-mono transition-colors",
                    isChecked
                      ? "bg-surface-strong border-ink/30 text-ink"
                      : "bg-canvas border-hairline text-muted hover:text-ink"
                  )}
                >
                  {isChecked ? (
                    <CheckSquare className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                  ) : (
                    <Square className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate flex-1">{cid}</span>
                  <span className="text-[10px] text-muted shrink-0">
                    {item.test_case.method}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 结构化异常说明卡片：HTTP 503（未配置靶场）/ 409（未推导或靶场正忙）/ 404（基线或用例不存在） */}
      {runErrorBanner && (
        <div
          role="alert"
          className="rounded-xl border border-hairline bg-surface-card p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline">
            <div className="flex items-center gap-2">
              {runErrorBanner.status === 503 ? (
                <ServerOff className="w-4 h-4 text-body shrink-0" aria-hidden="true" />
              ) : runErrorBanner.status === 409 ? (
                <AlertTriangle className="w-4 h-4 text-body shrink-0" aria-hidden="true" />
              ) : (
                <SearchX className="w-4 h-4 text-body shrink-0" aria-hidden="true" />
              )}
              <span className="text-xs font-mono font-semibold text-ink">
                HTTP {runErrorBanner.status} · {runErrorBanner.title}
              </span>
            </div>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface border border-hairline text-muted">
              {runErrorBanner.endpoint}
            </span>
          </div>

          <EmptyState
            icon={
              runErrorBanner.status === 503
                ? ServerOff
                : runErrorBanner.status === 409
                ? AlertTriangle
                : SearchX
            }
            title={runErrorBanner.title}
            description={runErrorBanner.description}
            hint={runErrorBanner.hint}
            action={
              runErrorBanner.kind === "un_derived" ? (
                <Link
                  to={`/test-design?model_id=${selectedModelId}&baseline=${activeBaselineId}`}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90"
                >
                  <span>前往测试设计页推导用例</span>
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              ) : runErrorBanner.kind === "busy" ? (
                <div className="flex items-center gap-2 flex-wrap justify-center">
                  <button
                    type="button"
                    onClick={() =>
                      activeBaselineId &&
                      loadBaselineData(activeBaselineId, Boolean(activeBaseline?.derived))
                    }
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md border border-hairline bg-surface text-ink text-xs font-semibold hover:bg-surface-strong"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>刷新运行列表</span>
                  </button>
                  <button
                    type="button"
                    onClick={performStartRun}
                    disabled={isStartingRun || hasEmptyCaseSelection}
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md border border-hairline bg-canvas text-ink text-xs font-semibold hover:bg-surface-strong disabled:opacity-50"
                  >
                    <span>重试发起运行</span>
                  </button>
                </div>
              ) : runErrorBanner.kind === "missing_cases" ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCaseIds(null);
                    setRunErrorBanner(null);
                    if (activeBaselineId) {
                      loadBaselineData(activeBaselineId, Boolean(activeBaseline?.derived));
                    }
                  }}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md border border-hairline bg-surface text-ink text-xs font-semibold hover:bg-surface-strong"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>重置为全部用例并刷新</span>
                </button>
              ) : runErrorBanner.kind === "missing_baseline" ? (
                <button
                  type="button"
                  onClick={() => loadModels()}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md border border-hairline bg-surface text-ink text-xs font-semibold hover:bg-surface-strong"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>刷新模型与基线</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={performStartRun}
                  disabled={isStartingRun || hasEmptyCaseSelection}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md border border-hairline bg-surface text-ink text-xs font-semibold hover:bg-surface-strong disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>重试发起运行</span>
                </button>
              )
            }
          />
        </div>
      )}

      {/* 普通错误提示栏 */}
      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-lg bg-surface-card border border-hairline text-xs text-ink flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 text-[#a1202d] dark:text-[#ff9b9b] shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* 前置条件检查：无模型 / 无基线 / 基线尚未推导 */}
      {!isLoadingModels && models.length === 0 && (
        <div className="rounded-xl border border-hairline bg-surface-card p-6">
          <EmptyState
            icon={Database}
            title="暂无载入的约束模型"
            description="执行与判定引擎依赖于已封版且完成用例推导的需求基线。请先在「需求评审」导入模型并建立基线。"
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
        <div className="rounded-xl border border-hairline bg-surface-card p-6 space-y-3">
          <div className="flex items-center justify-between pb-3 border-b border-hairline text-xs font-mono text-muted">
            <span>
              当前模型: <strong className="text-ink">{selectedModelId}</strong>
            </span>
            <span>
              评审进度:{" "}
              {activeModel?.item_count
                ? `${activeModel.review_counts["approved"] || 0} / ${activeModel.item_count}`
                : "—"}
            </span>
          </div>
          <EmptyState
            icon={ShieldCheck}
            title="当前模型尚未建立需求基线"
            description="测试用例执行必须基于不可修改的需求基线。请先完成评审并建立基线后再进入执行工作台。"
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

      {!isLoadingModels && activeBaselineId && activeBaseline && !activeBaseline.derived && (
        <div className="rounded-xl border border-hairline bg-surface-card p-6 space-y-3">
          <div className="flex items-center justify-between pb-3 border-b border-hairline text-xs font-mono text-muted">
            <span>
              当前基线: <strong className="text-ink">{activeBaselineId}</strong>
            </span>
            <span>状态: 尚未推导用例</span>
          </div>
          <EmptyState
            icon={PlayCircle}
            title="当前基线尚未推导测试用例"
            description={`基线 [${activeBaselineId}] 尚未完成 M1 测试设计推导，因此暂无可执行用例。请先前往「测试设计」工作台触发推导。`}
            action={
              <Link
                to={`/test-design?model_id=${selectedModelId}&baseline=${activeBaselineId}`}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90"
              >
                <span>前往测试设计页推导用例</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            }
          />
        </div>
      )}

      {/* 主双栏工作台：左侧 40%（运行列表 + 六类结论汇总 + 执行结果列表），右侧 60%（执行证据 / 靶场视口） */}
      {activeBaselineId && (!activeBaseline || activeBaseline.derived) && (
        <div
          ref={containerRef}
          className="flex flex-col xl:flex-row gap-0 min-h-[640px] rounded-xl border border-hairline bg-surface-card overflow-hidden"
        >
          {/* 左侧分栏：40% 默认宽度 */}
          <section
            aria-label="测试运行列表与执行结论队列"
            style={{ flexBasis: `${leftRatio}%` }}
            className="p-5 flex flex-col gap-5 overflow-y-auto bg-surface-card shrink-0"
          >
            {/* A. 运行列表 (GET /api/baselines/{id}/runs) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between pb-2 border-b border-hairline">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-primary" aria-hidden="true" />
                  <h2 className="font-serif font-semibold text-sm text-ink">
                    基线运行列表 ({runs.length})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    activeBaselineId &&
                    loadBaselineData(activeBaselineId, Boolean(activeBaseline?.derived))
                  }
                  disabled={isLoadingRuns}
                  aria-label="刷新基线运行列表"
                  className="text-[11px] font-mono text-muted hover:text-ink flex items-center gap-1"
                >
                  <RefreshCw
                    className={cn("w-3 h-3", isLoadingRuns && "animate-spin")}
                    aria-hidden="true"
                  />
                  <span>刷新</span>
                </button>
              </div>

              {isLoadingRuns && runs.length === 0 ? (
                <div className="p-4 text-xs text-muted font-mono flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>正在读取运行记录...</span>
                </div>
              ) : runs.length === 0 ? (
                <div className="p-4 rounded-lg border border-dashed border-hairline bg-surface/50 text-xs text-muted leading-relaxed">
                  当前基线暂无历史运行记录。点击右上角「发起测试运行」后，将实时记录运行与判定结果。
                </div>
              ) : (
                <div
                  role="list"
                  aria-label="测试运行历史列表"
                  className="space-y-2 max-h-56 overflow-y-auto pr-1"
                >
                  {runs.map((run) => {
                    const isSelected = run.id === selectedRunId;
                    return (
                      <button
                        key={run.id}
                        type="button"
                        role="listitem"
                        onClick={() => handleSelectRun(run.id)}
                        aria-current={isSelected ? "true" : undefined}
                        aria-label={`查看运行 ${run.id.slice(0, 8)}，运行状态 ${
                          run.status === "finished"
                            ? "已完成"
                            : run.status === "aborted"
                            ? "已中止"
                            : "运行中"
                        }`}
                        className={cn(
                          "w-full text-left p-3 rounded-lg border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                          isSelected
                            ? "bg-surface-strong border-ink/30 shadow-none"
                            : "bg-surface border-hairline hover:bg-surface-strong/40"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="font-mono text-xs font-semibold text-ink truncate">
                            #{run.id.slice(0, 8)}
                          </span>
                          <RunStatusBadge status={run.status} />
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-muted">
                          <span className="truncate">{run.target}</span>
                          <span className="shrink-0 tabular-nums">
                            {new Date(run.started_at).toLocaleTimeString()}
                          </span>
                        </div>
                        <div className="mt-2 pt-1.5 border-t border-hairline/70 flex items-center gap-2 text-[11px] font-mono text-muted flex-wrap tabular-nums">
                          <span>用例 {run.selected_case_ids.length}</span>
                          {run.counts.FAIL > 0 && (
                            <span className="text-[#a1202d] dark:text-[#ff9b9b] font-semibold">
                              FAIL {run.counts.FAIL}
                            </span>
                          )}
                          {run.counts.PASS > 0 && (
                            <span className="text-[#2e7346] dark:text-[#86d19f]">
                              PASS {run.counts.PASS}
                            </span>
                          )}
                          {run.counts.ERROR > 0 && (
                            <span className="text-[#62479a] dark:text-[#c3aef0]">
                              ERROR {run.counts.ERROR}
                            </span>
                          )}
                          {run.counts.BLOCKED > 0 && (
                            <span className="text-[#835600] dark:text-[#efc46b]">
                              BLOCKED {run.counts.BLOCKED}
                            </span>
                          )}
                          {run.counts.INCONCLUSIVE > 0 && (
                            <span className="text-[#1d6683] dark:text-[#86c6e0]">
                              INCONCLUSIVE {run.counts.INCONCLUSIVE}
                            </span>
                          )}
                          {run.counts.pending > 0 && (
                            <span>待判定 {run.counts.pending}</span>
                          )}
                          {run.counts.SKIPPED > 0 && (
                            <span>SKIPPED {run.counts.SKIPPED}</span>
                          )}
                          {Boolean(run.corrected_count && run.corrected_count > 0) && (
                            <span className="text-ink">已更正 {run.corrected_count}</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* B. 当前运行结论汇总与执行列表 */}
            {activeRun && (
              <div className="space-y-4 flex-1 flex flex-col min-h-0">
                <div className="p-3.5 rounded-lg border border-hairline bg-canvas space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-hairline flex-wrap">
                    <span className="text-xs font-serif font-semibold text-ink">
                      本次运行结论汇总
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {Boolean(activeRun.corrected_count && activeRun.corrected_count > 0) && (
                        <span className="px-2 py-0.5 rounded border border-hairline bg-surface text-[11px] font-mono text-ink">
                          已更正 {activeRun.corrected_count} 条
                        </span>
                      )}
                      <RunStatusBadge status={activeRun.status} />
                    </div>
                  </div>
                  <RunVerdictSummary
                    counts={activeRun.counts}
                    activeFilter={verdictFilter}
                    onSelectFilter={setVerdictFilter}
                  />
                  {/* 本次运行缺陷快速查看入口 */}
                  <div className="pt-2 border-t border-hairline flex items-center justify-between gap-2 text-xs">
                    {defectsError ? (
                      <>
                        <div className="flex items-center gap-1.5 text-[#a1202d] dark:text-[#ff9b9b]">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>缺陷列表加载失败</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => activeBaselineId && loadBaselineDefects(activeBaselineId)}
                            className="text-[11px] font-medium text-ink hover:underline"
                          >
                            重试
                          </button>
                          <button
                            type="button"
                            onClick={() => setRightTab("defects")}
                            className="text-[11px] font-medium text-muted hover:text-ink hover:underline"
                          >
                            查看详情 →
                          </button>
                        </div>
                      </>
                    ) : isLoadingDefects ? (
                      <div className="flex items-center gap-1.5 text-muted">
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                        <span>正在加载缺陷列表...</span>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-1.5 text-muted">
                          <Bug className="w-3.5 h-3.5 text-ink shrink-0" aria-hidden="true" />
                          <span>
                            本次运行缺陷 <strong className="font-mono text-ink">{currentRunDefects.length}</strong> 条
                            {pendingConfirmDefectsCount > 0 && (
                              <span className="ml-1 text-ink">
                                （待确认 {pendingConfirmDefectsCount}）
                              </span>
                            )}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setRightTab("defects")}
                          className="text-[11px] font-medium text-ink hover:underline shrink-0"
                        >
                          查看缺陷列表 →
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* C. 执行记录与跳过记录明细列表 */}
                <div className="space-y-2 flex-1 flex flex-col min-h-0">
                  <div className="flex items-center justify-between pb-2 border-b border-hairline">
                    <div className="flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                      <h3 className="font-serif font-semibold text-xs text-ink">
                        执行结果明细 ({filteredExecutions.length + filteredSkipped.length})
                      </h3>
                    </div>
                    {isLoadingExecutions && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-muted" aria-hidden="true" />
                    )}
                  </div>

                  {filteredExecutions.length === 0 && filteredSkipped.length === 0 ? (
                    <div className="p-4 text-center text-xs text-muted border border-dashed border-hairline rounded-lg">
                      当前筛选条件下无执行记录。
                    </div>
                  ) : (
                    <div
                      role="list"
                      aria-label="用例执行记录列表"
                      className="space-y-2 overflow-y-auto pr-1 flex-1"
                    >
                      {filteredExecutions.map((exec) => {
                        const isSelected = exec.id === selectedExecutionId && !selectedSkipped;
                        const effectiveVerdict = exec.corrected_verdict ?? exec.verdict;
                        const isFail = effectiveVerdict === "FAIL";
                        const matchedCase = baselineCaseMap.get(exec.case_id);
                        const prepCount = exec.prep?.steps?.length ?? 0;
                        const blockedReason =
                          effectiveVerdict === "BLOCKED"
                            ? exec.verdict_detail?.message ||
                              exec.prep?.failure?.message ||
                              exec.verdict_detail?.reason ||
                              null
                            : null;
                        return (
                          <button
                            key={exec.id}
                            type="button"
                            role="listitem"
                            onClick={() => {
                              setSelectedSkipped(null);
                              setSelectedExecutionId(exec.id);
                              setRightTab("evidence");
                            }}
                            aria-current={isSelected ? "true" : undefined}
                            aria-label={`展开用例 ${exec.case_id} 执行证据`}
                            className={cn(
                              "w-full text-left p-3 rounded-lg border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                              isFail &&
                                "border-l-[4px] border-l-[#a1202d] dark:border-l-[#ff9b9b]",
                              isSelected
                                ? "bg-surface-strong border-ink/30"
                                : "bg-canvas border-hairline hover:bg-surface"
                            )}
                          >
                            <div className="flex items-start justify-between gap-2 mb-1.5 flex-wrap">
                              <span className="font-mono text-xs font-bold text-ink truncate">
                                {exec.case_id}
                              </span>
                              <div className="flex items-center gap-1 flex-wrap justify-end">
                                {exec.verdict ? (
                                  exec.corrected_verdict ? (
                                    <span className="inline-flex items-center gap-1 flex-wrap">
                                      <VerdictBadge code={exec.verdict} size="sm" />
                                      <ArrowRight
                                        className="w-3 h-3 text-muted shrink-0"
                                        aria-hidden="true"
                                      />
                                      <VerdictBadge code={exec.corrected_verdict} size="sm" />
                                    </span>
                                  ) : (
                                    <VerdictBadge code={exec.verdict} size="sm" />
                                  )
                                ) : (
                                  <PendingVerdictBadge size="sm" />
                                )}
                              </div>
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-muted flex-wrap">
                              <span className="truncate">
                                预期: {exec.expected}
                                {(matchedCase?.method === "ST" || prepCount > 0) &&
                                  ` · 准备 ${prepCount} 步`}
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {exec.defects &&
                                  exec.defects.map((defRef) => (
                                    <DefectStatusBadge key={defRef.id} status={defRef.status} />
                                  ))}
                                {exec.actual?.http_status !== undefined &&
                                  exec.actual?.http_status !== null && (
                                    <span>HTTP {exec.actual.http_status}</span>
                                  )}
                              </div>
                            </div>
                            {blockedReason ? (
                              <p className="mt-1.5 text-[11px] text-[#835600] dark:text-[#efc46b] line-clamp-2">
                                阻塞原因: {blockedReason}
                              </p>
                            ) : (
                              exec.verdict_detail?.message && (
                                <p className="mt-1.5 text-[11px] text-body line-clamp-2">
                                  {exec.verdict_detail.message}
                                </p>
                              )
                            )}
                          </button>
                        );
                      })}

                      {/* SKIPPED 未执行用例列表 */}
                      {filteredSkipped.map((skip) => {
                        const isSelected = selectedSkipped?.case_id === skip.case_id;
                        return (
                          <button
                            key={`skip-${skip.case_id}`}
                            type="button"
                            role="listitem"
                            onClick={() => {
                              setSelectedSkipped(skip);
                              setRightTab("evidence");
                            }}
                            aria-current={isSelected ? "true" : undefined}
                            aria-label={`查看未执行用例 ${skip.case_id} 说明`}
                            className={cn(
                              "w-full text-left p-3 rounded-lg border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                              isSelected
                                ? "bg-surface-strong border-ink/30"
                                : "bg-canvas border-hairline hover:bg-surface"
                            )}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="font-mono text-xs font-semibold text-ink truncate">
                                {skip.case_id}
                              </span>
                              <VerdictBadge code="SKIPPED" size="sm" />
                            </div>
                            <div className="text-[11px] text-muted">
                              跳过原因: {skip.reason}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* 可拖动分隔条（DESIGN.md 第 6 节：>= 1280px 可拖拽） */}
          <div
            role="separator"
            tabIndex={0}
            aria-valuenow={leftRatio}
            aria-valuemin={25}
            aria-valuemax={75}
            aria-label="拖动调整执行列表与右侧证据视口宽度比例"
            onMouseDown={handleDragStart}
            onKeyDown={handleSeparatorKeyDown}
            className="hidden xl:flex w-2.5 items-center justify-center bg-hairline/60 hover:bg-accent/40 active:bg-accent cursor-col-resize select-none transition-colors group"
            title="左右拖动以调节分栏比例"
          >
            <GripVertical
              className="w-3.5 h-3.5 text-muted group-hover:text-ink transition-colors"
              aria-hidden="true"
            />
          </div>

          {/* 右侧分栏：60% 默认宽度（执行证据详情 / 靶场视口） */}
          <section
            aria-label="执行证据与被测靶场详情"
            className="flex-1 p-5 sm:p-6 flex flex-col gap-4 bg-canvas border-t xl:border-t-0 xl:border-l border-hairline overflow-y-auto"
          >
            {/* 右侧面板切换顶栏 */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-hairline">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setRightTab("evidence")}
                  aria-pressed={rightTab === "evidence"}
                  className={cn(
                    "px-3 py-1.5 rounded-md text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                    rightTab === "evidence"
                      ? "bg-surface-strong text-ink font-semibold"
                      : "text-muted hover:text-ink hover:bg-surface"
                  )}
                >
                  执行证据 (SPEC-003)
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab("defects")}
                  aria-pressed={rightTab === "defects"}
                  className={cn(
                    "px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                    rightTab === "defects"
                      ? "bg-surface-strong text-ink font-semibold"
                      : "text-muted hover:text-ink hover:bg-surface"
                  )}
                >
                  <Bug className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {defectsError
                      ? "本次运行缺陷（加载失败）"
                      : isLoadingDefects
                      ? "本次运行缺陷（加载中）"
                      : `本次运行缺陷 (${currentRunDefects.length})`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab("target")}
                  aria-pressed={rightTab === "target"}
                  className={cn(
                    "px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                    rightTab === "target"
                      ? "bg-surface-strong text-ink font-semibold"
                      : "text-muted hover:text-ink hover:bg-surface"
                  )}
                >
                  <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>被测靶场信息</span>
                </button>
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                {activeBaselineId && selectedExecution && (
                  <Link
                    to={`/traceability?${new URLSearchParams({
                      ...(selectedModelId ? { model_id: selectedModelId } : {}),
                      baseline: activeBaselineId,
                      node: selectedExecution.id,
                      direction: "backward",
                    }).toString()}`}
                    className="text-[11px] font-medium text-ink hover:underline inline-flex items-center gap-1"
                  >
                    <GitBranch className="w-3 h-3" aria-hidden="true" />
                    <span>追溯该执行记录</span>
                  </Link>
                )}
                {activeRun && (
                  <div className="text-[11px] font-mono text-muted">
                    靶场地址: <span className="text-ink">{activeRun.target}</span>
                  </div>
                )}
              </div>
            </div>

            {rightTab === "evidence" ? (
              selectedSkipped ? (
                <div className="rounded-xl border border-hairline bg-surface-card p-6 space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
                    <span className="font-mono font-bold text-sm text-ink">
                      {selectedSkipped.case_id}
                    </span>
                    <VerdictBadge code="SKIPPED" size="sm" />
                  </div>
                  <p className="text-xs text-ink leading-relaxed">
                    本条用例在本次测试运行中未实际执行，因此不调用判定函数，汇总时计为{" "}
                    <code className="font-mono">SKIPPED</code>。
                  </p>
                  <div className="p-3 rounded-lg bg-surface border border-hairline text-xs font-mono text-ink">
                    原因：{selectedSkipped.reason}
                  </div>
                </div>
              ) : (
                <ExecutionDetail
                  execution={selectedExecution}
                  testCase={
                    selectedExecution
                      ? baselineCaseMap.get(selectedExecution.case_id) ?? null
                      : null
                  }
                  relatedDefects={defects}
                  defaultCorrectedBy={lastCorrectedBy}
                  onCorrectVerdict={handleCorrectVerdict}
                  onConfirmDefect={handleConfirmDefect}
                />
              )
            ) : rightTab === "defects" ? (
              activeRun && activeBaselineId ? (
                <RunDefectsPanel
                  runId={activeRun.id}
                  baselineId={activeBaselineId}
                  modelId={selectedModelId}
                  defects={defects}
                  isLoading={isLoadingDefects}
                  errorMessage={defectsError}
                  onRetry={() => loadBaselineDefects(activeBaselineId)}
                  onConfirmDefect={handleConfirmDefect}
                  onSelectExecution={(executionId) => {
                    setSelectedSkipped(null);
                    setSelectedExecutionId(executionId);
                    setRightTab("evidence");
                  }}
                />
              ) : (
                <EmptyState
                  icon={Bug}
                  title="请先选择一次测试运行"
                  description="选择左侧历史运行或发起新运行后，即可查看并确认本次运行产生的缺陷。"
                />
              )
            ) : (
              <div className="space-y-4 flex-1 flex flex-col">
                <div className="p-4 rounded-xl border border-hairline bg-surface space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="space-y-0.5">
                      <div className="text-xs font-serif font-semibold text-ink">
                        隔离 TrainLab 测试靶场实例
                      </div>
                      <div className="text-xs font-mono text-muted">
                        {activeRun
                          ? `运行 #${activeRun.id.slice(0, 8)} 目标地址：${activeRun.target} · 执行方式：${
                              activeRun.executor === "script" ? "已批准脚本" : "手写适配层"
                            }`
                          : "尚未选择运行记录；发起运行后将显示后端实际连接的靶场地址"}
                      </div>
                    </div>

                    {activeRun?.target && /^https?:\/\//i.test(activeRun.target) && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEmbedTargetFrame((prev) => !prev)}
                          className="h-8 px-3 rounded-md border border-hairline bg-canvas text-xs font-medium text-ink hover:bg-surface-strong"
                        >
                          {embedTargetFrame ? "关闭同屏内嵌" : "加载同屏画面"}
                        </button>
                        <a
                          href={activeRun.target}
                          target="_blank"
                          rel="noreferrer"
                          className="h-8 px-3 rounded-md border border-hairline bg-canvas text-xs font-medium text-ink hover:bg-surface-strong inline-flex items-center gap-1"
                        >
                          <span>新标签打开</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </div>
                    )}
                  </div>
                </div>

                {embedTargetFrame && activeRun?.target && /^https?:\/\//i.test(activeRun.target) ? (
                  <iframe
                    src={activeRun.target}
                    title="TrainLab 被测靶场同屏视口"
                    className="w-full flex-1 min-h-[420px] rounded-xl border border-hairline bg-white"
                  />
                ) : (
                  <EmptyState
                    icon={Monitor}
                    title={
                      activeRun
                        ? "点击「加载同屏画面」以在右侧预览靶场界面"
                        : "尚未加载靶场视口"
                    }
                    description="同屏演示采用按需加载方式：若浏览器所在环境可直接访问靶场 HTTP 地址，可通过上方按钮同屏嵌入 TrainLab 页面。"
                    hint="所有测试执行与证据采集均由后端适配器直接连接靶场并持久化，不依赖浏览器 iframe 状态。"
                  />
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
