import React, { useState, useMemo } from "react";
import {
  ListChecks,
  Eye,
  History,
  Plus,
  Edit3,
  ChevronDown,
  Search,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import {
  type Outcome,
  type Observation,
  type ModelDefinitionChange,
} from "@/api/models";
import { cn } from "@/lib/utils";

type DefinitionsTab = "outcomes" | "observations" | "changes";

export interface DefinitionsPanelProps {
  outcomes: Outcome[];
  observations: Observation[];
  definitionChanges: ModelDefinitionChange[];
  changesError: string | null;
  isLoadingChanges: boolean;
  onRetryChanges: () => void;
  onCreateOutcome: () => void;
  onEditOutcome: (outcome: Outcome) => void;
  onCreateObservation: () => void;
  onEditObservation: (observation: Observation) => void;
  defaultExpanded?: boolean;
}

/**
 * 工作版本预期结果、观察量及修改记录管理面板（T16.6 第 1 条 / T16.3）
 */
export const DefinitionsPanel: React.FC<DefinitionsPanelProps> = ({
  outcomes,
  observations,
  definitionChanges,
  changesError,
  isLoadingChanges,
  onRetryChanges,
  onCreateOutcome,
  onEditOutcome,
  onCreateObservation,
  onEditObservation,
  defaultExpanded = false,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [activeTab, setActiveTab] = useState<DefinitionsTab>("outcomes");
  const [searchText, setSearchText] = useState("");
  const [targetFilter, setTargetFilter] = useState<string | null>(null);

  const filteredOutcomes = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return outcomes;
    return outcomes.filter((o) => {
      const idMatch = o.id.toLowerCase().includes(q);
      const codeMatch = (o.error_code ?? "").toLowerCase().includes(q);
      const astMatch = (o.assertions ?? []).some(
        (a) =>
          a.target.toLowerCase().includes(q) || a.expr.toLowerCase().includes(q)
      );
      return idMatch || codeMatch || astMatch;
    });
  }, [outcomes, searchText]);

  const filteredObservations = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return observations;
    return observations.filter(
      (obs) =>
        obs.id.toLowerCase().includes(q) ||
        obs.definition.toLowerCase().includes(q) ||
        obs.type.toLowerCase().includes(q)
    );
  }, [observations, searchText]);

  const filteredChanges = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return definitionChanges.filter((chg) => {
      if (targetFilter && chg.target_id !== targetFilter) return false;
      if (q) {
        return (
          chg.target_id.toLowerCase().includes(q) ||
          chg.changed_by.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [definitionChanges, targetFilter, searchText]);

  const handleInspectTargetChanges = (targetId: string) => {
    setExpanded(true);
    setTargetFilter(targetId);
    setActiveTab("changes");
  };

  return (
    <section
      aria-label="预期结果与观察量定义面板"
      className="rounded-xl border border-hairline bg-surface-card p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 font-serif font-semibold text-ink">
            <ListChecks className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <span>预期结果与观察量定义</span>
          </div>

          <span className="font-mono text-muted">
            预期结果 <strong className="text-ink">{outcomes.length}</strong> 项
          </span>
          <span className="text-hairline">|</span>
          <span className="font-mono text-muted">
            观察量 <strong className="text-ink">{observations.length}</strong> 项
          </span>
          <span className="text-hairline">|</span>
          {changesError ? (
            <span className="inline-flex items-center gap-1.5 text-[#a1202d] dark:text-[#ff9b9b]">
              <span>修改记录加载失败</span>
              <button
                type="button"
                onClick={onRetryChanges}
                className="underline font-semibold text-ink"
              >
                重试
              </button>
            </span>
          ) : isLoadingChanges ? (
            <span className="text-muted font-mono">修改记录加载中...</span>
          ) : (
            <span className="font-mono text-muted">
              修改记录 <strong className="text-ink">{definitionChanges.length}</strong> 条
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setExpanded(true);
              setActiveTab("outcomes");
              onCreateOutcome();
            }}
            aria-label="新增预期结果"
            className="h-7 px-2.5 rounded border border-hairline bg-canvas text-[11px] font-medium text-ink hover:bg-surface-strong inline-flex items-center gap-1"
          >
            <Plus className="w-3 h-3 text-primary" aria-hidden="true" />
            <span>新增预期结果</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setExpanded(true);
              setActiveTab("observations");
              onCreateObservation();
            }}
            aria-label="新增观察量"
            className="h-7 px-2.5 rounded border border-hairline bg-canvas text-[11px] font-medium text-ink hover:bg-surface-strong inline-flex items-center gap-1"
          >
            <Plus className="w-3 h-3 text-primary" aria-hidden="true" />
            <span>新增观察量</span>
          </button>

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="h-7 px-2.5 rounded border border-hairline bg-canvas text-[11px] font-medium text-ink hover:bg-surface-strong inline-flex items-center gap-1"
          >
            <span>{expanded ? "收起定义管理" : "展开管理预期结果与观察量"}</span>
            <ChevronDown
              className={cn("w-3.5 h-3.5 transition-transform", expanded && "rotate-180")}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="pt-3 border-t border-hairline space-y-3">
          {/* 页签与检索栏 */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-md border border-hairline bg-canvas p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab("outcomes")}
                className={cn(
                  "px-2.5 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 transition-colors",
                  activeTab === "outcomes"
                    ? "bg-surface-strong text-ink font-semibold"
                    : "text-muted hover:text-ink"
                )}
              >
                <ListChecks className="w-3 h-3" aria-hidden="true" />
                <span>预期结果 ({outcomes.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("observations")}
                className={cn(
                  "px-2.5 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 transition-colors",
                  activeTab === "observations"
                    ? "bg-surface-strong text-ink font-semibold"
                    : "text-muted hover:text-ink"
                )}
              >
                <Eye className="w-3 h-3" aria-hidden="true" />
                <span>观察量 ({observations.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("changes")}
                className={cn(
                  "px-2.5 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 transition-colors",
                  activeTab === "changes"
                    ? "bg-surface-strong text-ink font-semibold"
                    : "text-muted hover:text-ink"
                )}
              >
                <History className="w-3 h-3" aria-hidden="true" />
                <span>
                  {changesError ? "修改记录 (加载失败)" : `修改记录 (${definitionChanges.length})`}
                </span>
              </button>
            </div>

            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-muted absolute left-2.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="筛选编号、错误码或关键字..."
                className="h-8 pl-8 pr-3 rounded-md border border-hairline bg-canvas text-xs font-mono text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-focus-ring w-52 sm:w-64"
              />
            </div>
          </div>

          {/* 1. 预期结果页签 */}
          {activeTab === "outcomes" && (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {filteredOutcomes.length === 0 ? (
                <div className="p-4 rounded-lg border border-dashed border-hairline bg-surface text-xs text-muted text-center">
                  当前条件下无匹配的预期结果定义。
                </div>
              ) : (
                filteredOutcomes.map((out) => (
                  <div
                    key={out.id}
                    className="p-3 rounded-lg border border-hairline bg-canvas text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-ink">{out.id}</span>
                        <span
                          className={cn(
                            "px-2 py-0.5 rounded-full border text-[10px] font-mono font-medium",
                            out.kind === "accept"
                              ? "bg-[#e1eee3] text-[#2e7346] border-[#b8d7be] dark:bg-[#1f3326] dark:text-[#86d19f] dark:border-[#2d4d38]"
                              : "bg-[#f5e9cc] text-[#835600] border-[#d6bc82] dark:bg-[#3a2e14] dark:text-[#efc46b] dark:border-[#634f25]"
                          )}
                        >
                          {out.kind}
                        </span>
                        {out.http_status !== null && out.http_status !== undefined && (
                          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-surface border border-hairline text-ink">
                            HTTP {out.http_status}
                          </span>
                        )}
                        {out.error_code && (
                          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-surface border border-hairline text-muted">
                            {out.error_code}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleInspectTargetChanges(out.id)}
                          aria-label={`查看预期结果 ${out.id} 修改记录`}
                          className="h-7 px-2 rounded border border-hairline bg-surface text-[11px] text-muted hover:text-ink inline-flex items-center gap-1"
                        >
                          <History className="w-3 h-3" aria-hidden="true" />
                          <span>记录</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditOutcome(out)}
                          aria-label={`编辑预期结果 ${out.id}`}
                          className="h-7 px-2.5 rounded border border-hairline bg-surface text-[11px] font-medium text-ink hover:bg-surface-strong inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-3 h-3 text-primary" aria-hidden="true" />
                          <span>编辑</span>
                        </button>
                      </div>
                    </div>

                    {out.assertions && out.assertions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {out.assertions.map((ast, idx) => (
                          <span
                            key={idx}
                            className="px-2 py-0.5 rounded bg-surface border border-hairline font-mono text-[11px] text-ink"
                          >
                            {ast.target} {ast.op} {ast.expr}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* 2. 观察量页签 */}
          {activeTab === "observations" && (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {filteredObservations.length === 0 ? (
                <div className="p-4 rounded-lg border border-dashed border-hairline bg-surface text-xs text-muted text-center">
                  当前条件下无匹配的观察量定义。
                </div>
              ) : (
                filteredObservations.map((obs) => (
                  <div
                    key={obs.id}
                    className="p-3 rounded-lg border border-hairline bg-canvas text-xs space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-ink">{obs.id}</span>
                        <span className="px-2 py-0.5 rounded bg-surface border border-hairline font-mono text-[11px] text-muted">
                          {obs.type}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleInspectTargetChanges(obs.id)}
                          aria-label={`查看观察量 ${obs.id} 修改记录`}
                          className="h-7 px-2 rounded border border-hairline bg-surface text-[11px] text-muted hover:text-ink inline-flex items-center gap-1"
                        >
                          <History className="w-3 h-3" aria-hidden="true" />
                          <span>记录</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditObservation(obs)}
                          aria-label={`编辑观察量 ${obs.id}`}
                          className="h-7 px-2.5 rounded border border-hairline bg-surface text-[11px] font-medium text-ink hover:bg-surface-strong inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-3 h-3 text-primary" aria-hidden="true" />
                          <span>编辑</span>
                        </button>
                      </div>
                    </div>
                    <p className="text-body leading-relaxed">{obs.definition}</p>
                  </div>
                ))
              )}
            </div>
          )}

          {/* 3. 修改记录审计列表 */}
          {activeTab === "changes" && (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {targetFilter && (
                <div className="flex items-center justify-between px-3 py-2 rounded-md border border-hairline bg-surface text-xs">
                  <span className="font-mono text-muted">
                    当前筛选目标: <strong className="text-ink">{targetFilter}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setTargetFilter(null)}
                    className="text-xs font-medium text-ink hover:underline"
                  >
                    显示全部记录
                  </button>
                </div>
              )}

              {changesError ? (
                <div
                  role="alert"
                  className="p-3.5 rounded-lg border border-[#a1202d]/40 dark:border-[#ff9b9b]/40 bg-[#f7dcdc]/50 dark:bg-[#45191d]/50 flex flex-wrap items-center justify-between gap-2 text-xs text-[#a1202d] dark:text-[#ff9b9b]"
                >
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>修改记录加载失败：{changesError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={onRetryChanges}
                    className="h-7 px-2.5 rounded border border-hairline bg-canvas text-ink font-medium inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" aria-hidden="true" />
                    <span>重试加载记录</span>
                  </button>
                </div>
              ) : filteredChanges.length === 0 ? (
                <div className="p-4 rounded-lg border border-dashed border-hairline bg-surface text-xs text-muted text-center">
                  暂无符合条件的预期结果或观察量修改记录。
                </div>
              ) : (
                filteredChanges.map((chg) => (
                  <div
                    key={chg.id}
                    className="p-3 rounded-lg border border-hairline bg-canvas text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-surface border border-hairline font-mono text-[11px] font-semibold text-ink">
                          {chg.operation === "create" ? "新增" : "修改"}
                        </span>
                        <span className="font-mono font-bold text-ink">{chg.target_id}</span>
                        <span className="text-[11px] text-muted">
                          ({chg.kind === "outcome" ? "预期结果" : "观察量"})
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-muted">
                        操作人: <strong className="text-ink">{chg.changed_by}</strong> ·{" "}
                        {new Date(chg.changed_at).toLocaleString()}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] font-mono">
                      <div className="p-2 rounded bg-surface border border-hairline overflow-x-auto">
                        <span className="text-muted block mb-1">修改前 (before):</span>
                        <pre className="whitespace-pre-wrap break-all text-ink">
                          {chg.before ? JSON.stringify(chg.before, null, 2) : "null（新增）"}
                        </pre>
                      </div>
                      <div className="p-2 rounded bg-surface border border-hairline overflow-x-auto">
                        <span className="text-muted block mb-1">修改后 (after):</span>
                        <pre className="whitespace-pre-wrap break-all text-ink">
                          {JSON.stringify(chg.after, null, 2)}
                        </pre>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
