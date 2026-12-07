import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ConstraintModel,
  ModelResponse,
  ValidationResult,
  BaselineResponse,
  BaselineSummary,
  RequirementView,
  ChangeRequest,
  FieldDomain,
  DecisionTable,
  StateMachine,
  Variable,
  Outcome,
  Observation,
  ModelDefinitionChange,
  getModel,
  validateModel,
  listModels,
  listRequirements,
  listBaselines,
  listChangeRequests,
  listDefinitionChanges,
  getBaseline,
} from "@/api/models";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { ReviewStatusBadge } from "@/components/requirements/ReviewStatusBadge";
import { RequirementStatusBadge } from "@/components/requirements/RequirementStatusBadge";
import { ExcerptHighlight } from "@/components/requirements/ExcerptHighlight";
import { ConstraintItemDetail } from "@/components/requirements/ConstraintItemDetail";
import { ReviewDialog } from "@/components/requirements/ReviewDialog";
import { EditItemDialog } from "@/components/requirements/EditItemDialog";
import { ClarificationDialog } from "@/components/requirements/ClarificationDialog";
import { EditRequirementDialog } from "@/components/requirements/EditRequirementDialog";
import { ChangeRequestDialog } from "@/components/requirements/ChangeRequestDialog";
import { DefinitionsPanel } from "@/components/requirements/DefinitionsPanel";
import { DefinitionEditDialog } from "@/components/requirements/DefinitionEditDialog";
import { ValidationPanel } from "@/components/requirements/ValidationPanel";
import { CreateBaselineDialog } from "@/components/requirements/CreateBaselineDialog";
import { BaselineDiffDialog } from "@/components/requirements/BaselineDiffDialog";
import { ImportModelDialog } from "@/components/requirements/ImportModelDialog";
import {
  FileCheck2,
  UploadCloud,
  ShieldCheck,
  GitCompare,
  GitPullRequest,
  Search,
  CheckCircle2,
  Clock,
  Layers,
  AlertCircle,
  Hash,
  HelpCircle,
  FileEdit,
  ChevronDown,
  RefreshCw,
} from "lucide-react";

type ItemCategory = "variables" | "domains" | "decision_tables" | "state_machines";
type AnyItem = Variable | FieldDomain | DecisionTable | StateMachine;

export const RequirementsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryModelId = searchParams.get("id") || searchParams.get("model_id");

  // 当前加载的模型 ID：严格根据 URL 中的 ?id= 定位模型，不通过 localStorage 自行补救
  const [modelId, setModelId] = useState<string | null>(queryModelId);
  const [modelData, setModelData] = useState<ConstraintModel | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 校验状态
  const [validationResult, setValidationResult] = useState<ValidationResult | null>(null);
  const [isValidating, setIsValidating] = useState(false);

  // 最近建立的基线与模型演化状态（T14.5 第 3 条）
  const [createdBaseline, setCreatedBaseline] = useState<BaselineResponse | null>(null);
  const [requirementViews, setRequirementViews] = useState<RequirementView[]>([]);
  const [requirementsError, setRequirementsError] = useState<string | null>(null);
  const [modelBaselines, setModelBaselines] = useState<BaselineSummary[]>([]);
  const [baselinesError, setBaselinesError] = useState<string | null>(null);
  const [baselinedReqIds, setBaselinedReqIds] = useState<Set<string>>(() => new Set());
  const [snapshotsStatus, setSnapshotsStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [snapshotsError, setSnapshotsError] = useState<string | null>(null);
  const [changeRequests, setChangeRequests] = useState<ChangeRequest[]>([]);
  const [changeRequestsError, setChangeRequestsError] = useState<string | null>(null);
  const [showChangeRequestsPanel, setShowChangeRequestsPanel] = useState(false);

  // 弹窗与提示状态
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isBaselineOpen, setIsBaselineOpen] = useState(false);
  const [isDiffOpen, setIsDiffOpen] = useState(false);
  const [isChangeRequestOpen, setIsChangeRequestOpen] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<{ item: AnyItem; category: ItemCategory } | null>(null);
  const [editItemTarget, setEditItemTarget] = useState<{ item: AnyItem; category: ItemCategory } | null>(null);
  const [clarifyTarget, setClarifyTarget] = useState<RequirementView | null>(null);
  const [editReqTarget, setEditReqTarget] = useState<RequirementView | null>(null);
  const [definitionChanges, setDefinitionChanges] = useState<ModelDefinitionChange[]>([]);
  const [definitionChangesError, setDefinitionChangesError] = useState<string | null>(null);
  const [isLoadingDefChanges, setIsLoadingDefChanges] = useState(false);
  const [definitionDialogState, setDefinitionDialogState] = useState<{
    kind: "outcome" | "observation";
    mode: "create" | "edit";
    outcome?: Outcome | null;
    observation?: Observation | null;
  } | null>(null);
  const [lastDefChangedBy, setLastDefChangedBy] = useState("");
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // 选中的需求与约束条目
  const [selectedReqId, setSelectedReqId] = useState<string | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  // 筛选与搜索
  const [reqSearch, setReqSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | ItemCategory>("all");

  // 支持通过 URL ?dialog=... 参数直达特定对话框（便于自动化截图与深层链接）
  const dialogParam = searchParams.get("dialog");
  useEffect(() => {
    if (dialogParam === "import") setIsImportOpen(true);
    else if (dialogParam === "baseline") setIsBaselineOpen(true);
    else if (dialogParam === "diff") setIsDiffOpen(true);
  }, [dialogParam]);

  // 执行模型校验
  const runValidation = useCallback(async (id: string) => {
    try {
      setIsValidating(true);
      const vRes = await validateModel(id);
      setValidationResult(vRes);
    } catch (err: unknown) {
      console.error("校验模型异常:", err);
    } finally {
      setIsValidating(false);
    }
  }, []);

  // 加载指定基线集合的全部快照，任一失败均保留错误且在就绪前按「全部已入基线」处理
  const loadBaselineSnapshots = useCallback(async (baselines: BaselineSummary[]) => {
    if (baselines.length === 0) {
      setBaselinedReqIds(new Set());
      setSnapshotsStatus("ready");
      setSnapshotsError(null);
      return;
    }

    setSnapshotsStatus("loading");
    setSnapshotsError(null);

    const snapResults = await Promise.allSettled(
      baselines.map((b) => getBaseline(b.id))
    );
    const ids = new Set<string>();
    const failures: string[] = [];

    snapResults.forEach((snapRes, idx) => {
      const bId = baselines[idx]?.id ?? `#${idx + 1}`;
      if (snapRes.status === "fulfilled") {
        snapRes.value.snapshot.requirements?.forEach((req) => ids.add(req.id));
      } else {
        const reason =
          snapRes.reason instanceof Error ? snapRes.reason.message : "快照读取失败";
        failures.push(`${bId}（${reason}）`);
      }
    });

    setBaselinedReqIds(ids);
    if (failures.length > 0) {
      setSnapshotsStatus("error");
      setSnapshotsError(failures.join("；"));
    } else {
      setSnapshotsStatus("ready");
      setSnapshotsError(null);
    }
  }, []);

  // 加载预期结果与观察量修改历史（独立处理错误与重试）
  const loadDefinitionChangesList = useCallback(async (id: string) => {
    try {
      setIsLoadingDefChanges(true);
      setDefinitionChangesError(null);
      const list = await listDefinitionChanges(id);
      setDefinitionChanges(list);
    } catch (err: unknown) {
      setDefinitionChanges([]);
      setDefinitionChangesError(
        err instanceof Error ? err.message : "加载修改记录失败"
      );
    } finally {
      setIsLoadingDefChanges(false);
    }
  }, []);

  // 加载模型工作版本需求视图、基线与变更请求（全部只读 GET，出错保留错误状态）
  const refreshWorkflowMetadata = useCallback(
    async (id: string) => {
      setRequirementsError(null);
      setBaselinesError(null);
      setChangeRequestsError(null);
      setSnapshotsStatus("loading");
      setSnapshotsError(null);

      const [reqRes, baseRes, crRes] = await Promise.allSettled([
        listRequirements(id),
        listBaselines(id),
        listChangeRequests(id),
      ]);
      void loadDefinitionChangesList(id);

      if (reqRes.status === "fulfilled") {
        setRequirementViews(reqRes.value);
      } else {
        setRequirementViews([]);
        setRequirementsError(
          reqRes.reason instanceof Error ? reqRes.reason.message : "加载需求状态失败"
        );
      }

      if (baseRes.status === "fulfilled") {
        setModelBaselines(baseRes.value);
        await loadBaselineSnapshots(baseRes.value);
      } else {
        setModelBaselines([]);
        setBaselinedReqIds(new Set());
        setSnapshotsStatus("error");
        setSnapshotsError(null);
        setBaselinesError(
          baseRes.reason instanceof Error ? baseRes.reason.message : "加载基线列表失败"
        );
      }

      if (crRes.status === "fulfilled") {
        setChangeRequests(crRes.value);
      } else {
        setChangeRequests([]);
        setChangeRequestsError(
          crRes.reason instanceof Error ? crRes.reason.message : "加载变更请求失败"
        );
      }
    },
    [loadBaselineSnapshots, loadDefinitionChangesList]
  );

  // 加载模型数据
  const selectedReqIdRef = React.useRef(selectedReqId);
  selectedReqIdRef.current = selectedReqId;

  const loadModel = useCallback(async (id: string) => {
    try {
      setIsLoading(true);
      setError(null);
      const res = await getModel(id);
      setModelData(res.model);
      setModelId(id);

      // 默认选中第一个需求
      if (res.model.requirements && res.model.requirements.length > 0 && !selectedReqIdRef.current) {
        setSelectedReqId(res.model.requirements[0]?.id ?? null);
      }

      // 并行执行完整性校验与需求状态/基线/变更请求加载
      await Promise.all([runValidation(id), refreshWorkflowMetadata(id)]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "加载约束模型失败";
      setError(msg);
      setModelData(null);
    } finally {
      setIsLoading(false);
    }
  }, [runValidation, refreshWorkflowMetadata]);

  // 当 URL 中的 id 参数变化时加载模型；若未显式传参则通过 listModels 获取最近导入的模型
  useEffect(() => {
    if (queryModelId) {
      loadModel(queryModelId);
    } else {
      listModels()
        .then((models) => {
          if (models.length > 0 && models[0]?.id) {
            loadModel(models[0].id);
          } else {
            setModelId(null);
            setModelData(null);
          }
        })
        .catch(() => {
          setModelId(null);
          setModelData(null);
        });
    }
  }, [queryModelId, loadModel]);

  // 所有约束条目扁平化映射
  const allItemsWithCategory = useMemo(() => {
    if (!modelData) return [];
    const list: Array<{ item: AnyItem; category: ItemCategory }> = [];

    modelData.variables?.forEach((v) => list.push({ item: v, category: "variables" }));
    modelData.domains?.forEach((d) => list.push({ item: d, category: "domains" }));
    modelData.decision_tables?.forEach((dt) => list.push({ item: dt, category: "decision_tables" }));
    modelData.state_machines?.forEach((sm) => list.push({ item: sm, category: "state_machines" }));

    return list;
  }, [modelData]);

  useEffect(() => {
    if (dialogParam === "review" && allItemsWithCategory.length > 0 && !reviewTarget) {
      setReviewTarget(allItemsWithCategory[0] ?? null);
    }
  }, [dialogParam, allItemsWithCategory, reviewTarget]);

  // 统计评审进度
  const reviewStats = useMemo(() => {
    let approved = 0;
    let draft = 0;
    let needsChange = 0;
    let rejected = 0;

    allItemsWithCategory.forEach(({ item }) => {
      const st = item.review?.status;
      if (st === "approved") approved++;
      else if (st === "needs_change") needsChange++;
      else if (st === "rejected") rejected++;
      else draft++;
    });

    const total = allItemsWithCategory.length;
    const allApproved = total > 0 && approved === total;

    return {
      total,
      approved,
      draft,
      needsChange,
      rejected,
      allApproved,
    };
  }, [allItemsWithCategory]);

  // 需求列表过滤
  const filteredRequirements = useMemo(() => {
    if (!modelData?.requirements) return [];
    const q = reqSearch.trim().toLowerCase();
    if (!q) return modelData.requirements;

    return modelData.requirements.filter(
      (req) => req.id.toLowerCase().includes(q) || req.text.toLowerCase().includes(q)
    );
  }, [modelData, reqSearch]);

  // 当前选中需求
  const currentRequirement = useMemo(() => {
    if (!modelData?.requirements || !selectedReqId) return null;
    return modelData.requirements.find((r) => r.id === selectedReqId) || null;
  }, [modelData, selectedReqId]);

  // 精化了当前选中需求的约束条目列表
  const itemsRefiningCurrentReq = useMemo(() => {
    if (!selectedReqId) return [];
    return allItemsWithCategory.filter(({ item, category }) => {
      if (categoryFilter !== "all" && category !== categoryFilter) return false;
      return item.refines?.includes(selectedReqId);
    });
  }, [allItemsWithCategory, selectedReqId, categoryFilter]);

  // 当前选中的约束条目对象
  const activeItemEntry = useMemo(() => {
    if (!selectedItemId) {
      return itemsRefiningCurrentReq[0] || null;
    }
    return (
      allItemsWithCategory.find(({ item }) => item.id === selectedItemId) ||
      itemsRefiningCurrentReq[0] ||
      null
    );
  }, [allItemsWithCategory, itemsRefiningCurrentReq, selectedItemId]);

  // 建立基线可用性检查
  const isBaselineEligible = useMemo(() => {
    if (!modelData || allItemsWithCategory.length === 0) return false;
    if (!reviewStats.allApproved) return false;
    if (!validationResult || !validationResult.valid) return false;
    return true;
  }, [modelData, allItemsWithCategory, reviewStats, validationResult]);

  const baselineDisabledReason = useMemo(() => {
    if (!modelData || allItemsWithCategory.length === 0) return "尚未载入约束模型";
    if (!reviewStats.allApproved) {
      const remaining = reviewStats.total - reviewStats.approved;
      return `仍有 ${remaining} 项约束条目未获得人工通过评审 (approved)`;
    }
    if (!validationResult || !validationResult.valid) {
      return `模型存在 ${validationResult?.errors?.length || 0} 项校验错误未修复`;
    }
    return "";
  }, [modelData, allItemsWithCategory, reviewStats, validationResult]);

  // 需求视图索引（含 status 与 clarification_question）
  const requirementViewMap = useMemo(() => {
    const map = new Map<string, RequirementView>();
    requirementViews.forEach((rv) => map.set(rv.id, rv));
    return map;
  }, [requirementViews]);

  const currentRequirementView: RequirementView | null = useMemo(() => {
    if (!currentRequirement) return null;
    const matched = requirementViewMap.get(currentRequirement.id);
    if (matched) return matched;
    const isRefined = allItemsWithCategory.some(({ item }) =>
      item.refines?.includes(currentRequirement.id)
    );
    return {
      id: currentRequirement.id,
      text: currentRequirement.text,
      status: isRefined ? "已精化" : "未精化",
      clarification_question: null,
    };
  }, [currentRequirement, requirementViewMap, allItemsWithCategory]);

  const openChangeRequestsCount = useMemo(
    () => changeRequests.filter((cr) => !cr.legacy && cr.to_baseline === null).length,
    [changeRequests]
  );

  // 导入成功回调：同步写入 URL query 参数以维持当前模型状态
  const handleImportSuccess = (res: ModelResponse) => {
    setModelId(res.id);
    setModelData(res.model);
    setSearchParams({ id: res.id });
    if (res.model.requirements && res.model.requirements.length > 0) {
      setSelectedReqId(res.model.requirements[0]?.id ?? null);
    }
    void runValidation(res.id);
    void refreshWorkflowMetadata(res.id);
  };

  // 评审成功刷新
  const handleReviewSuccess = () => {
    if (modelId) {
      loadModel(modelId);
    }
  };

  // 点击校验错误路径跳转
  const handleSelectErrorPath = (path: string) => {
    // path 格式如 dt.refund_fee/R4.when.C3 或 dom.refund_lead
    const firstSegment = path.split("/")[0] ?? "";
    const topId = firstSegment.split(".")[0] ?? "";
    const fullId = firstSegment;

    const match = allItemsWithCategory.find(({ item }) => item.id === fullId || item.id === topId);
    if (match) {
      setSelectedItemId(match.item.id);
      if (match.item.refines && match.item.refines.length > 0) {
        setSelectedReqId(match.item.refines[0] ?? null);
      }
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="需求评审"
        description="左右对照需求原文与结构化约束条目，审核字段域等价类划分、判定表与状态机，通过后形成受控需求基线。"
        tag="M1 约束抽取与评审"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsImportOpen(true)}
              className="h-9 px-3.5 rounded-md border border-hairline bg-canvas text-ink text-xs font-medium hover:bg-surface focus:outline-none focus:ring-2 focus:ring-focus-ring flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <UploadCloud className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
              <span>导入约束模型</span>
            </button>

            <button
              type="button"
              onClick={() => setIsDiffOpen(true)}
              className="h-9 px-3.5 rounded-md border border-hairline bg-canvas text-ink text-xs font-medium hover:bg-surface focus:outline-none focus:ring-2 focus:ring-focus-ring flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <GitCompare className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
              <span>基线差异比对</span>
            </button>

            {modelId && modelData && (
              <button
                type="button"
                onClick={() => setIsChangeRequestOpen(true)}
                className="h-9 px-3.5 rounded-md border border-hairline bg-canvas text-ink text-xs font-medium hover:bg-surface focus:outline-none focus:ring-2 focus:ring-focus-ring flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <GitPullRequest className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
                <span>
                  {changeRequestsError
                    ? "变更请求"
                    : `提交变更请求${openChangeRequestsCount > 0 ? ` (${openChangeRequestsCount} 待绑定)` : ""}`}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsBaselineOpen(true)}
              disabled={!isBaselineEligible}
              title={!isBaselineEligible ? baselineDisabledReason : "所有条目已通过且校验合格，点击建立受控基线"}
              className="h-9 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-focus-ring flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>建立需求基线</span>
            </button>
          </div>
        }
      />

      {/* 接口异常提醒 */}
      {error && (
        <div className="p-4 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-900 dark:text-rose-200 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" aria-hidden="true" />
              <span className="font-semibold text-sm">加载模型遇到问题</span>
            </div>
            <p className="font-mono text-[11px] opacity-90">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-rose-700 hover:text-rose-950 dark:text-rose-300 text-xs font-medium underline"
          >
            关闭
          </button>
        </div>
      )}

      {/* 操作结果提示横幅 */}
      {actionNotice && (
        <div
          role="status"
          className="p-3.5 rounded-xl border border-hairline bg-surface-card text-xs text-ink flex items-center justify-between gap-4"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <span>{actionNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-muted hover:text-ink text-xs underline shrink-0"
          >
            关闭
          </button>
        </div>
      )}

      {/* 基线建立成功卡片通知 */}
      {createdBaseline && (
        <div className="p-4 rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-xs text-sky-900 dark:text-sky-200 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              <span className="font-semibold text-sm">需求基线 {createdBaseline.id} 建立成功</span>
            </div>
            <p className="font-mono text-[11px] opacity-80">
              内容哈希 (content_hash): {createdBaseline.content_hash} · 批准人: {createdBaseline.approved_by} · 建立时间: {new Date(createdBaseline.created_at).toLocaleString()}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreatedBaseline(null)}
            className="text-sky-700 hover:text-sky-950 dark:text-sky-300 text-xs font-medium underline"
          >
            关闭
          </button>
        </div>
      )}

      {/* 无模型时的空状态 */}
      {!modelData && !isLoading && (
        <div className="rounded-xl border border-hairline bg-surface-card p-12">
          <EmptyState
            icon={FileCheck2}
            title="暂无载入的约束模型"
            description="需求评审需要载入结构化约束模型（包含需求条目、字段域等价类划分、判定表与状态机）。"
            hint="数据全部来自 T11.1 接口，请点击下方按钮从本地 YAML 导入模型"
            action={
              <button
                type="button"
                onClick={() => setIsImportOpen(true)}
                className="h-9 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-focus-ring flex items-center gap-1.5"
              >
                <UploadCloud className="w-4 h-4" aria-hidden="true" />
                <span>立即导入约束模型</span>
              </button>
            }
          />
        </div>
      )}

      {/* 加载中状态 */}
      {isLoading && (
        <div className="py-16 text-center text-xs text-muted font-sans space-y-2">
          <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
          <p>正在从后端加载约束模型数据与评审记录...</p>
        </div>
      )}

      {/* 有模型数据时的核心工作台界面 */}
      {modelData && (
        <div className="space-y-6">
          {/* 模型元信息条与评审指标 */}
          <div className="rounded-xl border border-hairline bg-surface-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="w-2.5 h-2.5 rounded-full bg-primary" aria-hidden="true" />
              <div>
                <span className="font-mono text-xs font-semibold text-ink">模型 ID: {modelId}</span>
                <div className="flex items-center gap-3 text-xs text-muted mt-0.5">
                  <span>需求: {modelData.requirements?.length || 0} 条</span>
                  <span>约束总数: {reviewStats.total} 项</span>
                </div>
              </div>
            </div>

            {/* 评审进度概览胶囊集群（严格使用非判定结论配色） */}
            <div className="flex items-center gap-2 text-xs">
              <span className="text-muted mr-1">评审进度:</span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300 border border-sky-200 dark:border-sky-800 font-mono font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
                <span>{reviewStats.approved} 已通过</span>
              </span>

              {reviewStats.needsChange > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-300 dark:border-amber-800 font-mono font-medium">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                  <span>{reviewStats.needsChange} 需修改</span>
                </span>
              )}

              {reviewStats.draft > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface text-muted border border-hairline font-mono font-medium">
                  <Clock className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
                  <span>{reviewStats.draft} 待审草稿</span>
                </span>
              )}
            </div>
          </div>

          {/* 基线与变更请求演进跟踪条 / 折叠详情 */}
          <div className="rounded-xl border border-hairline bg-surface-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 flex-wrap text-xs">
                <span className="inline-flex items-center gap-1.5 font-serif font-semibold text-ink">
                  <GitPullRequest className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                  <span>基线与变更请求</span>
                </span>
                {baselinesError ? (
                  <span className="text-[#a1202d] dark:text-[#ff9b9b]">
                    基线列表加载失败（{baselinesError}）
                  </span>
                ) : (
                  <span className="font-mono text-muted">
                    已建基线 <strong className="text-ink">{modelBaselines.length}</strong> 份
                    {modelBaselines.length > 0 && (
                      <span className="ml-1.5 text-ink">
                        （最新 {modelBaselines[modelBaselines.length - 1]?.id}）
                      </span>
                    )}
                  </span>
                )}
                <span className="text-hairline">|</span>
                {changeRequestsError ? (
                  <span className="text-[#a1202d] dark:text-[#ff9b9b]">
                    变更请求加载失败（{changeRequestsError}）
                  </span>
                ) : (
                  <span className="font-mono text-muted">
                    变更请求 <strong className="text-ink">{changeRequests.length}</strong> 条
                    （未绑定目标基线 {openChangeRequestsCount} 条）
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {(baselinesError ||
                  snapshotsError ||
                  changeRequestsError ||
                  requirementsError) &&
                  modelId && (
                    <button
                      type="button"
                      onClick={() =>
                        snapshotsError && !baselinesError
                          ? loadBaselineSnapshots(modelBaselines)
                          : refreshWorkflowMetadata(modelId)
                      }
                      className="h-7 px-2.5 rounded border border-hairline bg-canvas text-[11px] font-medium text-ink hover:bg-surface-strong inline-flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" aria-hidden="true" />
                      <span>重试刷新</span>
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => setShowChangeRequestsPanel((prev) => !prev)}
                  aria-expanded={showChangeRequestsPanel}
                  className="h-7 px-2.5 rounded border border-hairline bg-canvas text-[11px] font-medium text-ink hover:bg-surface-strong inline-flex items-center gap-1"
                >
                  <span>{showChangeRequestsPanel ? "收起明细" : "展开查看变更请求"}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      showChangeRequestsPanel ? "rotate-180" : ""
                    }`}
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>

            {snapshotsError && (
              <div
                role="alert"
                className="p-3 rounded-lg border border-[#a1202d]/40 dark:border-[#ff9b9b]/40 bg-[#f7dcdc]/50 dark:bg-[#45191d]/50 text-xs text-[#a1202d] dark:text-[#ff9b9b] flex flex-wrap items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    基线快照加载失败（{snapshotsError}）；加载完整前所有需求均按「已进入基线」处理，修订原文须先选择变更请求。
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => loadBaselineSnapshots(modelBaselines)}
                  className="h-7 px-2.5 rounded border border-[#a1202d]/40 bg-canvas text-[11px] font-medium text-ink hover:bg-surface-strong inline-flex items-center gap-1 shrink-0"
                >
                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                  <span>重试加载快照</span>
                </button>
              </div>
            )}

            {showChangeRequestsPanel && (
              <div className="pt-3 border-t border-hairline space-y-3">
                {changeRequestsError ? (
                  <div
                    role="alert"
                    className="p-3 rounded-lg border border-[#a1202d]/40 bg-[#f7dcdc]/50 text-xs text-[#a1202d] dark:text-[#ff9b9b]"
                  >
                    无法加载变更请求列表：{changeRequestsError}
                  </div>
                ) : changeRequests.length === 0 ? (
                  <div className="p-4 rounded-lg border border-dashed border-hairline bg-surface text-xs text-muted flex flex-wrap items-center justify-between gap-2">
                    <span>当前模型暂无变更请求记录。</span>
                    <button
                      type="button"
                      onClick={() => setIsChangeRequestOpen(true)}
                      disabled={modelBaselines.length === 0}
                      className="h-7 px-3 rounded border border-hairline bg-canvas text-[11px] font-medium text-ink hover:bg-surface-strong disabled:opacity-50"
                    >
                      {modelBaselines.length === 0 ? "建立首个基线后可提交" : "登记变更请求"}
                    </button>
                  </div>
                ) : (
                  <div role="list" aria-label="模型变更请求列表" className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {changeRequests.map((cr) => (
                      <div
                        key={cr.id}
                        role="listitem"
                        className="p-3 rounded-lg border border-hairline bg-canvas text-xs space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-bold text-ink">{cr.id}</span>
                            {cr.legacy ? (
                              <span className="px-2 py-0.5 rounded border border-hairline bg-surface text-[10px] text-muted">
                                历史引用
                              </span>
                            ) : cr.to_baseline ? (
                              <span className="px-2 py-0.5 rounded border border-hairline bg-surface text-[10px] font-mono text-ink">
                                已绑定目标基线 {cr.to_baseline}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded border border-dashed border-accent bg-surface-strong text-[10px] font-medium text-ink">
                                待绑定新基线
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[11px] text-muted">
                            源基线: {cr.from_baseline || "—"} → 目标: {cr.to_baseline || "未封版"}
                          </span>
                        </div>
                        {cr.problem && (
                          <p className="text-body">
                            <span className="text-muted">问题：</span>
                            {cr.problem}
                          </p>
                        )}
                        {cr.change && (
                          <p className="text-body">
                            <span className="text-muted">变更：</span>
                            {cr.change}
                          </p>
                        )}
                        {cr.affected.length > 0 && (
                          <div className="flex items-center gap-1 flex-wrap pt-1">
                            <span className="text-[11px] text-muted">涉及需求:</span>
                            {cr.affected.map((reqId) => (
                              <button
                                key={reqId}
                                type="button"
                                onClick={() => setSelectedReqId(reqId)}
                                className="px-1.5 py-0.5 rounded border border-hairline bg-surface font-mono text-[10px] text-ink hover:bg-surface-strong"
                              >
                                {reqId}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 预期结果、观察量与修改记录管理面板（T16.6 第 1 条） */}
          <DefinitionsPanel
            outcomes={modelData.outcomes || []}
            observations={modelData.observations || []}
            definitionChanges={definitionChanges}
            changesError={definitionChangesError}
            isLoadingChanges={isLoadingDefChanges}
            onRetryChanges={() => modelId && void loadDefinitionChangesList(modelId)}
            onCreateOutcome={() =>
              setDefinitionDialogState({ kind: "outcome", mode: "create" })
            }
            onEditOutcome={(outcome) =>
              setDefinitionDialogState({ kind: "outcome", mode: "edit", outcome })
            }
            onCreateObservation={() =>
              setDefinitionDialogState({ kind: "observation", mode: "create" })
            }
            onEditObservation={(observation) =>
              setDefinitionDialogState({
                kind: "observation",
                mode: "edit",
                observation,
              })
            }
            defaultExpanded={searchParams.get("panel") === "definitions"}
          />

          {/* 模型校验结果看板 */}
          <ValidationPanel
            result={validationResult}
            isValidating={isValidating}
            onRevalidate={() => modelId && runValidation(modelId)}
            onSelectPath={handleSelectErrorPath}
          />

          {/* 核心左右对照区 (Left-Right Split Comparison) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* 左侧：需求原文与列表 (占比 5/12) */}
            <div className="lg:col-span-5 rounded-xl border border-hairline bg-surface-card p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-hairline">
                <h3 className="font-serif font-semibold text-sm text-ink flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-primary" aria-hidden="true" />
                  <span>业务需求原文 (Requirements)</span>
                </h3>
                <span className="text-[11px] font-mono text-muted">
                  {filteredRequirements.length} / {modelData.requirements?.length || 0}
                </span>
              </div>

              {/* 需求快速检索 */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-2.5" aria-hidden="true" />
                <input
                  type="text"
                  value={reqSearch}
                  onChange={(e) => setReqSearch(e.target.value)}
                  placeholder="搜索需求编号或关键字 (如 REQ-ORD-08)..."
                  className="w-full h-8 pl-8 pr-3 rounded-md border border-hairline bg-canvas text-xs text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring"
                />
              </div>

              {/* 需求编号卡片滚动列表 */}
              {requirementsError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-lg border border-[#a1202d]/40 bg-[#f7dcdc]/40 text-[11px] text-[#a1202d] dark:text-[#ff9b9b] flex items-center justify-between gap-2"
                >
                  <span>需求澄清状态加载失败（{requirementsError}）</span>
                  {modelId && (
                    <button
                      type="button"
                      onClick={() => refreshWorkflowMetadata(modelId)}
                      className="underline font-medium shrink-0"
                    >
                      重试
                    </button>
                  )}
                </div>
              )}

              <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                {filteredRequirements.map((req) => {
                  const isSelected = req.id === selectedReqId;
                  const refiningCount = allItemsWithCategory.filter(({ item }) =>
                    item.refines?.includes(req.id)
                  ).length;
                  const reqView = requirementViewMap.get(req.id);

                  return (
                    <button
                      key={req.id}
                      type="button"
                      onClick={() => {
                        setSelectedReqId(req.id);
                        setSelectedItemId(null); // 重置选中的条目
                      }}
                      className={`w-full text-left p-2.5 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                        isSelected
                          ? "bg-surface-strong border-primary/40 text-ink shadow-xs"
                          : "bg-surface border-hairline text-muted hover:text-ink hover:bg-surface/80"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Hash className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                        <span className="font-mono text-xs font-bold text-ink truncate">
                          {req.id}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {reqView && <RequirementStatusBadge status={reqView.status} />}
                        <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-canvas border border-hairline text-muted">
                          {refiningCount} 个约束
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 当前选中需求的详细原文展示、澄清标记与修订入口 */}
              {currentRequirement && currentRequirementView && (
                <div className="pt-3 border-t border-hairline space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-ink font-mono">
                        {currentRequirement.id} 需求条文
                      </span>
                      {!requirementsError && (
                        <RequirementStatusBadge status={currentRequirementView.status} />
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setClarifyTarget(currentRequirementView)}
                        disabled={currentRequirementView.status === "需澄清"}
                        aria-label={`标记需求 ${currentRequirement.id} 需澄清`}
                        title={
                          currentRequirementView.status === "需澄清"
                            ? "当前需求已标记为需澄清，修订原文后将自动解除"
                            : "标记此需求存在歧义或待确认问题"
                        }
                        className="h-7 px-2.5 rounded border border-hairline bg-canvas text-[11px] font-medium text-ink hover:bg-surface-strong inline-flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <HelpCircle className="w-3 h-3 text-muted" aria-hidden="true" />
                        <span>
                          {currentRequirementView.status === "需澄清" ? "已需澄清" : "标记需澄清"}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setEditReqTarget(currentRequirementView)}
                        aria-label={`修订需求 ${currentRequirement.id} 原文`}
                        className="h-7 px-2.5 rounded border border-hairline bg-canvas text-[11px] font-medium text-ink hover:bg-surface-strong inline-flex items-center gap-1"
                      >
                        <FileEdit className="w-3 h-3 text-muted" aria-hidden="true" />
                        <span>修订原文</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-lg bg-surface border border-hairline min-h-[120px]">
                    <ExcerptHighlight
                      fullText={currentRequirement.text}
                      excerpt={activeItemEntry?.item.excerpt}
                    />
                  </div>

                  {currentRequirementView.status === "需澄清" &&
                    currentRequirementView.clarification_question && (
                      <div
                        role="note"
                        aria-label="需求澄清问题"
                        className="p-3 rounded-lg border border-dashed border-accent bg-surface-strong/50 text-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-ink flex items-center gap-1.5">
                            <HelpCircle className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                            <span>待澄清问题</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditReqTarget(currentRequirementView)}
                            className="text-[11px] text-primary hover:underline font-medium"
                          >
                            修订原文并解除澄清
                          </button>
                        </div>
                        <p className="text-body leading-relaxed">
                          {currentRequirementView.clarification_question}
                        </p>
                      </div>
                    )}
                </div>
              )}
            </div>

            {/* 右侧：约束条目精化与审核 (占比 7/12) */}
            <div className="lg:col-span-7 space-y-5">
              {/* 筛选与条目列表区 */}
              <div className="rounded-xl border border-hairline bg-surface-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline">
                  <div>
                    <h3 className="font-serif font-semibold text-sm text-ink flex items-center gap-2">
                      <Layers className="w-4 h-4 text-primary" aria-hidden="true" />
                      <span>精化当前需求的约束条目</span>
                    </h3>
                    <p className="text-xs text-muted mt-0.5">
                      选中需求：<strong className="font-mono text-ink">{selectedReqId || "未选择"}</strong>
                    </p>
                  </div>

                  {/* 类别筛选 Tab */}
                  <div className="flex items-center gap-1 bg-surface p-0.5 rounded-lg border border-hairline text-[11px]">
                    <button
                      type="button"
                      onClick={() => setCategoryFilter("all")}
                      className={`px-2 py-1 rounded-md font-medium transition-colors ${
                        categoryFilter === "all" ? "bg-canvas text-ink shadow-xs" : "text-muted hover:text-ink"
                      }`}
                    >
                      全部 ({itemsRefiningCurrentReq.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCategoryFilter("domains")}
                      className={`px-2 py-1 rounded-md font-medium transition-colors ${
                        categoryFilter === "domains" ? "bg-canvas text-ink shadow-xs" : "text-muted hover:text-ink"
                      }`}
                    >
                      字段域
                    </button>
                    <button
                      type="button"
                      onClick={() => setCategoryFilter("decision_tables")}
                      className={`px-2 py-1 rounded-md font-medium transition-colors ${
                        categoryFilter === "decision_tables" ? "bg-canvas text-ink shadow-xs" : "text-muted hover:text-ink"
                      }`}
                    >
                      判定表
                    </button>
                    <button
                      type="button"
                      onClick={() => setCategoryFilter("state_machines")}
                      className={`px-2 py-1 rounded-md font-medium transition-colors ${
                        categoryFilter === "state_machines" ? "bg-canvas text-ink shadow-xs" : "text-muted hover:text-ink"
                      }`}
                    >
                      状态机
                    </button>
                    <button
                      type="button"
                      onClick={() => setCategoryFilter("variables")}
                      className={`px-2 py-1 rounded-md font-medium transition-colors ${
                        categoryFilter === "variables" ? "bg-canvas text-ink shadow-xs" : "text-muted hover:text-ink"
                      }`}
                    >
                      变量
                    </button>
                  </div>
                </div>

                {/* 精化条目水平/网格选择 */}
                {itemsRefiningCurrentReq.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {itemsRefiningCurrentReq.map(({ item, category }) => {
                      const isSelected = activeItemEntry?.item.id === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedItemId(item.id)}
                          className={`text-left p-3 rounded-lg border transition-all space-y-2 ${
                            isSelected
                              ? "bg-surface-strong border-primary/50 ring-1 ring-primary/30"
                              : "bg-surface border-hairline hover:bg-surface/80"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono text-xs font-bold text-ink truncate">
                              {item.id}
                            </span>
                            <ReviewStatusBadge status={item.review?.status || "draft"} />
                          </div>

                          <div className="flex items-center gap-1.5 text-[11px] text-muted">
                            <span className="capitalize">{category.replace("_", " ")}</span>
                            {item.excerpt && (
                              <span className="truncate italic">· “{item.excerpt.slice(0, 20)}...”</span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="py-8 text-center text-xs text-muted">
                    当前需求尚未被任何已声明的约束条目精化。
                  </div>
                )}
              </div>

              {/* 选中的约束条目详情渲染区 */}
              {activeItemEntry && (
                <ConstraintItemDetail
                  item={activeItemEntry.item}
                  category={activeItemEntry.category}
                  onOpenReview={(item) =>
                    setReviewTarget({ item, category: activeItemEntry.category })
                  }
                  onOpenEdit={(item) =>
                    setEditItemTarget({ item, category: activeItemEntry.category })
                  }
                  onSelectRequirement={(reqId) => {
                    setSelectedReqId(reqId);
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* 弹窗集群 */}
      <ImportModelDialog
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onSuccess={handleImportSuccess}
      />

      {modelId && reviewTarget && (
        <ReviewDialog
          isOpen={Boolean(reviewTarget)}
          onClose={() => setReviewTarget(null)}
          modelId={modelId}
          itemId={reviewTarget.item.id}
          currentStatus={reviewTarget.item.review?.status}
          onSuccess={handleReviewSuccess}
        />
      )}

      {modelId && editItemTarget && modelData && (
        <EditItemDialog
          isOpen={Boolean(editItemTarget)}
          onClose={() => setEditItemTarget(null)}
          modelId={modelId}
          item={editItemTarget.item}
          category={editItemTarget.category}
          requirements={modelData.requirements}
          onSuccess={(res) => {
            setActionNotice(
              `条目 ${res.content.id} 已保存并退回「草稿 (${res.review_status})」，已有基线快照保持不变。`
            );
            void loadModel(modelId);
          }}
        />
      )}

      {modelId && clarifyTarget && (
        <ClarificationDialog
          isOpen={Boolean(clarifyTarget)}
          onClose={() => setClarifyTarget(null)}
          modelId={modelId}
          requirement={clarifyTarget}
          onSuccess={(updated) => {
            setRequirementViews((prev) =>
              prev.some((r) => r.id === updated.id)
                ? prev.map((r) => (r.id === updated.id ? updated : r))
                : [...prev, updated]
            );
            setActionNotice(`已将需求 ${updated.id} 标记为「需澄清」。`);
          }}
        />
      )}

      {modelId && editReqTarget && (
        <EditRequirementDialog
          isOpen={Boolean(editReqTarget)}
          onClose={() => setEditReqTarget(null)}
          modelId={modelId}
          requirement={editReqTarget}
          hasBaselines={modelBaselines.length > 0 || snapshotsStatus !== "ready"}
          isInBaseline={
            snapshotsStatus !== "ready" || baselinedReqIds.has(editReqTarget.id)
          }
          snapshotWarning={
            snapshotsError
              ? `基线快照加载失败（${snapshotsError}），在重试加载成功前所有需求均按已进入基线处理，修订原文必须先选择变更请求。`
              : snapshotsStatus === "loading"
              ? "正在加载基线快照核验需求归属，完成前暂按已进入基线处理，修订原文须先选择变更请求。"
              : snapshotsStatus !== "ready"
              ? "尚未核验全部基线快照，目前按已进入基线处理，修订原文须先选择变更请求。"
              : null
          }
          changeRequests={changeRequests}
          onOpenCreateChangeRequest={() => {
            setSelectedReqId(editReqTarget.id);
            setIsChangeRequestOpen(true);
          }}
          onSuccess={(updated) => {
            setActionNotice(`需求 ${updated.id} 原文已修订，状态已更新为「${updated.status}」。`);
            void loadModel(modelId);
          }}
        />
      )}

      {modelId && modelData && (
        <ChangeRequestDialog
          isOpen={isChangeRequestOpen}
          onClose={() => setIsChangeRequestOpen(false)}
          modelId={modelId}
          baselines={modelBaselines}
          requirements={modelData.requirements}
          defaultSelectedReqIds={selectedReqId ? [selectedReqId] : []}
          onSuccess={(created) => {
            setChangeRequests((prev) => [created, ...prev]);
            setShowChangeRequestsPanel(true);
            setActionNotice(`已登记变更请求 ${created.id}，可在修订已入基线需求或建立下一代基线时关联。`);
          }}
        />
      )}

      {modelId && (
        <CreateBaselineDialog
          isOpen={isBaselineOpen}
          onClose={() => setIsBaselineOpen(false)}
          modelId={modelId}
          isEligible={isBaselineEligible}
          ineligibilityReason={baselineDisabledReason}
          baselines={modelBaselines}
          changeRequests={changeRequests}
          changeRequestsError={changeRequestsError}
          onOpenCreateChangeRequest={() => setIsChangeRequestOpen(true)}
          onSuccess={(b) => {
            setCreatedBaseline(b);
            loadModel(modelId);
          }}
        />
      )}

      <BaselineDiffDialog
        isOpen={isDiffOpen}
        onClose={() => setIsDiffOpen(false)}
      />

      {modelId && modelData && definitionDialogState && (
        <DefinitionEditDialog
          isOpen={Boolean(definitionDialogState)}
          onClose={() => setDefinitionDialogState(null)}
          modelId={modelId}
          kind={definitionDialogState.kind}
          mode={definitionDialogState.mode}
          initialOutcome={definitionDialogState.outcome}
          initialObservation={definitionDialogState.observation}
          existingObservations={modelData.observations || []}
          defaultChangedBy={lastDefChangedBy}
          onSuccess={(res, changedBy) => {
            setLastDefChangedBy(changedBy);
            if (!res.change) {
              setActionNotice(
                `定义 ${res.content.id} 与当前工作版本内容一致，未产生变更记录。`
              );
            } else if (res.change.operation === "create") {
              setActionNotice(`已新增定义 ${res.content.id} 并记录修改历史。`);
            } else if (res.affected_item_ids.length > 0) {
              setActionNotice(
                `已保存定义 ${res.content.id}；受影响的 ${res.affected_item_ids.length} 条约束条目（${res.affected_item_ids.join(
                  "、"
                )}）已退回「草稿」，基线快照保持不变。`
              );
            } else {
              setActionNotice(`已保存定义 ${res.content.id} 并写入修改记录。`);
            }
            void loadModel(modelId);
          }}
        />
      )}
    </div>
  );
};
