import React, { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  Bug,
  CheckCircle2,
  GitBranch,
  Loader2,
  FileText,
  ArrowUpRight,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { type Defect } from "@/api/defects";
import { type DefectStatus } from "@/api/runs";
import { DefectStatusBadge } from "./DefectStatusBadge";
import { cn } from "@/lib/utils";

export interface RunDefectsPanelProps {
  runId: string;
  baselineId: string;
  modelId?: string | null;
  defects: Defect[];
  isLoading?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
  onConfirmDefect: (defectId: string, description: string) => Promise<void>;
  onSelectExecution?: (executionId: string) => void;
}

const DEFECT_STATUS_OPTIONS: Array<"ALL" | DefectStatus> = [
  "ALL",
  "待确认",
  "已确认",
  "已撤销",
  "已关闭",
];

/**
 * 本次运行及基线缺陷管理面板（T14.5 第 1 条）
 * - 默认展示当前运行新发现/关联的缺陷，可切换查看当前基线全部缺陷并按状态筛选
 * - 仅允许对「待确认」缺陷填写确认说明后提交确认
 * - 缺陷状态与六类判定结论严格区分，不复用判定颜色
 */
export const RunDefectsPanel: React.FC<RunDefectsPanelProps> = ({
  runId,
  baselineId,
  modelId,
  defects,
  isLoading = false,
  errorMessage = null,
  onRetry,
  onConfirmDefect,
  onSelectExecution,
}) => {
  const [scope, setScope] = useState<"run" | "baseline">("run");
  const [statusFilter, setStatusFilter] = useState<"ALL" | DefectStatus>("ALL");
  const [confirmingDefectId, setConfirmingDefectId] = useState<string | null>(null);
  const [descriptionInput, setDescriptionInput] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const runDefects = useMemo(
    () => defects.filter((d) => d.run_id === runId),
    [defects, runId]
  );

  const scopedDefects = scope === "run" ? runDefects : defects;

  const filteredDefects = useMemo(() => {
    if (statusFilter === "ALL") return scopedDefects;
    return scopedDefects.filter((d) => d.status === statusFilter);
  }, [scopedDefects, statusFilter]);

  const openConfirmForm = (defectId: string) => {
    setConfirmingDefectId(defectId);
    setDescriptionInput("");
    setValidationError(null);
    setSubmitError(null);
  };

  const handleConfirmSubmit = async (e: React.FormEvent, defectId: string) => {
    e.preventDefault();
    const trimmed = descriptionInput.trim();
    if (!trimmed) {
      setValidationError("请填写缺陷确认说明（不能为空）");
      return;
    }
    try {
      setSubmittingId(defectId);
      setValidationError(null);
      setSubmitError(null);
      await onConfirmDefect(defectId, trimmed);
      setConfirmingDefectId(null);
      setDescriptionInput("");
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : "确认缺陷失败");
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* 顶部作用域与状态过滤控制条 */}
      <div className="p-3.5 rounded-xl border border-hairline bg-surface flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setScope("run")}
            aria-pressed={scope === "run"}
            className={cn(
              "px-2.5 py-1 rounded-md text-xs font-medium border transition-colors",
              scope === "run"
                ? "bg-surface-strong border-ink/40 text-ink font-semibold"
                : "bg-canvas border-hairline text-muted hover:text-ink"
            )}
          >
            {errorMessage || isLoading ? "本次运行缺陷" : `本次运行缺陷 (${runDefects.length})`}
          </button>
          <button
            type="button"
            onClick={() => setScope("baseline")}
            aria-pressed={scope === "baseline"}
            className={cn(
              "px-2.5 py-1 rounded-md text-xs font-medium border transition-colors",
              scope === "baseline"
                ? "bg-surface-strong border-ink/40 text-ink font-semibold"
                : "bg-canvas border-hairline text-muted hover:text-ink"
            )}
          >
            {errorMessage || isLoading
              ? `基线 ${baselineId} 全部缺陷`
              : `基线 ${baselineId} 全部缺陷 (${defects.length})`}
          </button>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {DEFECT_STATUS_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setStatusFilter(opt)}
              aria-pressed={statusFilter === opt}
              className={cn(
                "px-2 py-0.5 rounded text-[11px] border transition-colors",
                statusFilter === opt
                  ? "bg-surface-strong border-ink/40 text-ink font-semibold"
                  : "bg-canvas border-hairline text-muted hover:text-ink"
              )}
            >
              {opt === "ALL" ? "全部状态" : opt}
            </button>
          ))}
        </div>
      </div>

      <p className="text-[11px] text-muted">
        说明：缺陷仅在执行结论为 <code className="font-mono">FAIL</code> 或将非 <code className="font-mono">FAIL</code> 更正为{" "}
        <code className="font-mono">FAIL</code> 时自动生成（同基线同用例存在活动缺陷时不重复新建）。缺陷状态使用独立中性标识，不复用六类判定结论色彩。
      </p>

      {isLoading ? (
        <div className="p-6 text-xs text-muted font-mono flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          <span>正在加载缺陷列表...</span>
        </div>
      ) : errorMessage ? (
        <div
          role="alert"
          className="p-6 rounded-xl border border-hairline bg-surface/60 text-center space-y-3"
        >
          <AlertCircle
            className="w-7 h-7 text-[#a1202d] dark:text-[#ff9b9b] mx-auto"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <div className="space-y-1">
            <p className="font-serif text-sm font-semibold text-ink">
              缺陷列表加载失败
            </p>
            <p className="text-xs text-body max-w-md mx-auto leading-relaxed">
              未能从后端取得基线 [{baselineId}] 的缺陷列表（{errorMessage}）。系统不会将接口失败误显示为「无缺陷」。
            </p>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md border border-hairline bg-canvas text-xs font-semibold text-ink hover:bg-surface-strong"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>重试加载缺陷</span>
            </button>
          )}
        </div>
      ) : filteredDefects.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-hairline bg-surface/40 text-center space-y-2">
          <Bug className="w-7 h-7 text-muted mx-auto" strokeWidth={1.5} aria-hidden="true" />
          <p className="font-serif text-sm font-semibold text-ink">
            {scope === "run" ? "本次运行暂无符合条件的缺陷" : "当前基线暂无符合条件的缺陷"}
          </p>
          <p className="text-xs text-muted max-w-md mx-auto leading-relaxed">
            仅当存在未覆盖活动缺陷的 <code className="font-mono">FAIL</code> 用例时，系统才会记录新的「待确认」缺陷。
          </p>
        </div>
      ) : (
        <div role="list" aria-label="缺陷列表" className="space-y-3">
          {filteredDefects.map((defect) => {
            const isConfirmOpen = confirmingDefectId === defect.id;
            const isSubmitting = submittingId === defect.id;
            const traceHref = `/traceability?${new URLSearchParams({
              ...(modelId ? { model_id: modelId } : {}),
              baseline: baselineId,
              node: defect.id,
              direction: "backward",
            }).toString()}`;

            return (
              <div
                key={defect.id}
                role="listitem"
                className="rounded-xl border border-hairline bg-surface p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Bug className="w-3.5 h-3.5 text-ink shrink-0" aria-hidden="true" />
                      <span className="font-mono text-xs font-bold text-ink">
                        缺陷 #{defect.id.slice(0, 8)}
                      </span>
                      <DefectStatusBadge status={defect.status} />
                    </div>
                    <div className="flex items-center gap-2 text-[11px] font-mono text-muted flex-wrap">
                      <span>用例: {defect.case_id}</span>
                      <span>·</span>
                      <span>执行: {defect.execution_id.slice(0, 8)}</span>
                      <span>·</span>
                      <span>运行: #{defect.run_id.slice(0, 8)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {onSelectExecution && defect.run_id === runId && (
                      <button
                        type="button"
                        onClick={() => onSelectExecution(defect.execution_id)}
                        aria-label={`查看缺陷 ${defect.id.slice(0, 8)} 关联的执行证据`}
                        className="h-7 px-2.5 rounded-md border border-hairline bg-canvas text-[11px] font-medium text-ink hover:bg-surface-strong inline-flex items-center gap-1"
                      >
                        <FileText className="w-3 h-3" aria-hidden="true" />
                        <span>查看执行证据</span>
                      </button>
                    )}

                    <Link
                      to={traceHref}
                      aria-label={`在追溯页从缺陷 ${defect.id.slice(0, 8)} 反向溯源`}
                      className="h-7 px-2.5 rounded-md border border-hairline bg-canvas text-[11px] font-medium text-ink hover:bg-surface-strong inline-flex items-center gap-1"
                    >
                      <GitBranch className="w-3 h-3" aria-hidden="true" />
                      <span>反向溯源</span>
                      <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                    </Link>

                    {defect.status === "待确认" && !isConfirmOpen && (
                      <button
                        type="button"
                        onClick={() => openConfirmForm(defect.id)}
                        aria-label={`确认缺陷 ${defect.id.slice(0, 8)}`}
                        className="h-7 px-3 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        <span>确认缺陷</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* 状态元数据：确认说明、撤销原因或关闭时间 */}
                <div className="text-xs space-y-1 text-body">
                  {defect.description && (
                    <div className="p-2.5 rounded-md border border-hairline bg-canvas text-ink">
                      <span className="text-[11px] text-muted mr-1.5">确认说明:</span>
                      <span>{defect.description}</span>
                    </div>
                  )}
                  {defect.reason && (
                    <div className="p-2.5 rounded-md border border-hairline bg-canvas text-muted">
                      <span className="text-[11px] mr-1.5">撤销原因:</span>
                      <span>{defect.reason}</span>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-3 text-[11px] font-mono text-muted">
                    <span>发现时间: {new Date(defect.created_at).toLocaleString()}</span>
                    {defect.confirmed_at && (
                      <span>确认时间: {new Date(defect.confirmed_at).toLocaleString()}</span>
                    )}
                    {defect.closed_at && (
                      <span>回归关闭: {new Date(defect.closed_at).toLocaleString()}</span>
                    )}
                  </div>
                </div>

                {/* 确认缺陷内联表单 */}
                {isConfirmOpen && defect.status === "待确认" && (
                  <form
                    onSubmit={(e) => handleConfirmSubmit(e, defect.id)}
                    className="p-3.5 rounded-lg border border-hairline bg-canvas space-y-3"
                    aria-label={`确认缺陷 ${defect.id.slice(0, 8)} 表单`}
                  >
                    <div className="space-y-1.5">
                      <label
                        htmlFor={`defect-confirm-desc-${defect.id}`}
                        className="block text-xs font-medium text-ink"
                      >
                        缺陷确认说明 <span className="text-muted">(必填)</span>
                      </label>
                      <textarea
                        id={`defect-confirm-desc-${defect.id}`}
                        rows={2}
                        value={descriptionInput}
                        onChange={(e) => {
                          setDescriptionInput(e.target.value);
                          if (validationError) setValidationError(null);
                        }}
                        placeholder="请说明确认该软件缺陷的复现表现或定位依据..."
                        className="w-full px-3 py-2 rounded-md border border-hairline bg-surface text-xs text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring"
                      />
                      {validationError && (
                        <p role="alert" className="text-[11px] text-[#a1202d] dark:text-[#ff9b9b]">
                          {validationError}
                        </p>
                      )}
                      {submitError && (
                        <p role="alert" className="text-[11px] text-[#a1202d] dark:text-[#ff9b9b]">
                          提交失败：{submitError}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmingDefectId(null);
                          setValidationError(null);
                          setSubmitError(null);
                        }}
                        className="h-8 px-3 rounded-md border border-hairline bg-surface text-xs text-ink hover:bg-surface-strong"
                      >
                        取消
                      </button>
                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="h-8 px-3.5 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold disabled:opacity-50 inline-flex items-center gap-1.5"
                      >
                        {isSubmitting && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        )}
                        <span>提交确认</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
