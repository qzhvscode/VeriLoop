import React from "react";
import {
  Variable,
  FieldDomain,
  DecisionTable,
  StateMachine,
} from "@/api/models";
import { ReviewStatusBadge } from "./ReviewStatusBadge";
import { IntervalText } from "./IntervalText";
import {
  Tag,
  GitBranch,
  Cpu,
  Layers,
  ArrowRight,
  MessageSquare,
  Sparkles,
  UserCheck,
  Edit3,
} from "lucide-react";

type AnyConstraintItem = Variable | FieldDomain | DecisionTable | StateMachine;

interface ConstraintItemDetailProps {
  item: AnyConstraintItem;
  category: "variables" | "domains" | "decision_tables" | "state_machines";
  onOpenReview: (item: AnyConstraintItem) => void;
  onOpenEdit?: (item: AnyConstraintItem) => void;
  onSelectRequirement?: (reqId: string) => void;
}

export const ConstraintItemDetail: React.FC<ConstraintItemDetailProps> = ({
  item,
  category,
  onOpenReview,
  onOpenEdit,
  onSelectRequirement,
}) => {
  const isFieldDomain = (_x: AnyConstraintItem): _x is FieldDomain => category === "domains";
  const isDecisionTable = (_x: AnyConstraintItem): _x is DecisionTable => category === "decision_tables";
  const isStateMachine = (_x: AnyConstraintItem): _x is StateMachine => category === "state_machines";
  const isVariable = (_x: AnyConstraintItem): _x is Variable => category === "variables";

  const getCategoryLabel = () => {
    switch (category) {
      case "domains":
        return "字段域 (Domain)";
      case "decision_tables":
        return "判定表 (Decision Table)";
      case "state_machines":
        return "状态机 (State Machine)";
      case "variables":
        return "变量 (Variable)";
    }
  };

  return (
    <div className="space-y-6">
      {/* 头部元信息 */}
      <div className="rounded-xl border border-hairline bg-surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface text-muted border border-hairline">
                {getCategoryLabel()}
              </span>
              <h3 className="font-mono text-base font-semibold text-ink tracking-tight">
                {item.id}
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <ReviewStatusBadge
              status={item.review?.status || "draft"}
              reviewer={item.review?.reviewer}
              showReviewer
            />
            {onOpenEdit && (
              <button
                type="button"
                onClick={() => onOpenEdit(item)}
                aria-label={`编辑条目 ${item.id}`}
                className="h-8 px-3 rounded-md bg-canvas border border-hairline text-ink text-xs font-medium hover:bg-surface-strong focus:outline-none focus:ring-2 focus:ring-focus-ring flex items-center gap-1.5 transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
                <span>编辑此项</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenReview(item)}
              className="h-8 px-3 rounded-md bg-canvas border border-hairline text-ink text-xs font-medium hover:bg-surface-strong focus:outline-none focus:ring-2 focus:ring-focus-ring flex items-center gap-1.5 transition-colors"
            >
              <MessageSquare className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
              <span>评审此项</span>
            </button>
          </div>
        </div>

        {/* 精化的需求与来源 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-hairline text-xs">
          <div>
            <span className="text-muted block mb-1">精化需求 (refines)：</span>
            <div className="flex flex-wrap gap-1.5">
              {item.refines?.map((reqId) => (
                <button
                  key={reqId}
                  type="button"
                  onClick={() => onSelectRequirement?.(reqId)}
                  className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface hover:bg-surface-strong text-primary border border-hairline hover:border-primary/40 transition-colors"
                  title={`点击查看需求 ${reqId}`}
                >
                  {reqId}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="text-muted block mb-1">条目来源 (origin)：</span>
            <div className="flex items-center gap-1.5 text-muted">
              {item.origin?.kind === "llm" ? (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                  <span>大模型生成</span>
                  {item.origin.model && (
                    <span className="font-mono text-[11px] px-1.5 py-0.2 rounded bg-surface border border-hairline text-ink">
                      {item.origin.model}
                    </span>
                  )}
                  {item.origin.prompt_version && (
                    <span className="text-[11px]">v{item.origin.prompt_version}</span>
                  )}
                </>
              ) : (
                <>
                  <UserCheck className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
                  <span>人工建立 (manual)</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* 评审记录附言 */}
        {item.review?.comment && (
          <div className="p-3 rounded-lg bg-surface border border-hairline text-xs space-y-1">
            <div className="flex items-center justify-between text-muted text-[11px]">
              <span>最新评审意见</span>
              {item.review.at && (
                <span className="font-mono">{new Date(item.review.at).toLocaleString()}</span>
              )}
            </div>
            <p className="text-ink leading-relaxed font-sans">{item.review.comment}</p>
          </div>
        )}
      </div>

      {/* 核心内容区 */}
      {isFieldDomain(item) && (
        <div className="space-y-4">
          <div className="rounded-xl border border-hairline bg-surface-card p-5 space-y-3">
            <h4 className="font-serif font-semibold text-sm text-ink flex items-center gap-2">
              <Tag className="w-4 h-4 text-primary" aria-hidden="true" />
              <span>关联变量与默认预期</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-surface border border-hairline">
                <span className="text-muted block mb-1">绑定变量</span>
                <span className="font-mono font-medium text-ink">{item.variable}</span>
              </div>
              <div className="p-3 rounded-lg bg-surface border border-hairline">
                <span className="text-muted block mb-1">越界/无效预期 (on_invalid)</span>
                <span className="font-mono font-medium text-ink">{item.on_invalid}</span>
              </div>
              <div className="p-3 rounded-lg bg-surface border border-hairline">
                <span className="text-muted block mb-1">有效默认预期 (on_valid)</span>
                <span className="font-mono font-medium text-ink">{item.on_valid || "未声明"}</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-hairline bg-surface-card p-5 space-y-3">
            <h4 className="font-serif font-semibold text-sm text-ink flex items-center gap-2">
              <Layers className="w-4 h-4 text-primary" aria-hidden="true" />
              <span>等价类划分清单 ({item.partitions?.length || 0} 项)</span>
            </h4>
            <div className="overflow-x-auto rounded-lg border border-hairline">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-surface border-b border-hairline text-muted">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">划分标识 (Name)</th>
                    <th className="py-2.5 px-3 font-medium">类别</th>
                    <th className="py-2.5 px-3 font-medium">取值区间 / 成员</th>
                    <th className="py-2.5 px-3 font-medium">预期结果 (Outcome)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {item.partitions?.map((p, idx) => (
                    <tr key={idx} className="hover:bg-surface/50">
                      <td className="py-2.5 px-3 font-mono font-semibold text-ink">{p.name}</td>
                      <td className="py-2.5 px-3">
                        {p.valid ? (
                          <span className="px-1.5 py-0.5 rounded text-[11px] font-medium bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                            有效划分
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded text-[11px] font-medium bg-surface text-muted border border-hairline">
                            无效划分
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {p.interval ? (
                          <IntervalText interval={p.interval} />
                        ) : p.members ? (
                          <div className="flex flex-wrap gap-1">
                            {p.members.map((m, mIdx) => (
                              <span
                                key={mIdx}
                                className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-surface border border-hairline"
                              >
                                {m}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-muted">
                        {p.outcome || item.on_valid || <span className="italic text-muted">继承默认</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {isDecisionTable(item) && (
        <div className="space-y-4">
          <div className="rounded-xl border border-hairline bg-surface-card p-5 space-y-3">
            <h4 className="font-serif font-semibold text-sm text-ink flex items-center gap-2">
              <Cpu className="w-4 h-4 text-primary" aria-hidden="true" />
              <span>输入条件列表 ({item.conditions?.length || 0})</span>
            </h4>
            <div className="overflow-x-auto rounded-lg border border-hairline">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-surface border-b border-hairline text-muted">
                  <tr>
                    <th className="py-2 px-3 font-medium w-16">条件 ID</th>
                    <th className="py-2 px-3 font-medium">条件描述</th>
                    <th className="py-2 px-3 font-medium">允许取值集 (Values)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {item.conditions?.map((c) => (
                    <tr key={c.id} className="hover:bg-surface/50">
                      <td className="py-2 px-3 font-mono font-bold text-ink">{c.id}</td>
                      <td className="py-2 px-3 text-ink">{c.text}</td>
                      <td className="py-2 px-3">
                        <div className="flex flex-wrap gap-1 font-mono text-[11px]">
                          {c.values?.map((val, vIdx) => (
                            <span key={vIdx} className="px-1.5 py-0.2 rounded bg-surface border border-hairline">
                              {val}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-hairline bg-surface-card p-5 space-y-3">
            <h4 className="font-serif font-semibold text-sm text-ink flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-primary" aria-hidden="true" />
              <span>决策规则矩阵 ({item.rules?.length || 0} 条规则)</span>
            </h4>
            <div className="overflow-x-auto rounded-lg border border-hairline">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-surface border-b border-hairline text-muted">
                  <tr>
                    <th className="py-2 px-3 font-medium w-16">规则 ID</th>
                    <th className="py-2 px-3 font-medium">前提条件 (WHEN)</th>
                    <th className="py-2 px-3 font-medium">触发动作 (THEN)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {item.rules?.map((r) => (
                    <tr key={r.id} className="hover:bg-surface/50">
                      <td className="py-2.5 px-3 font-mono font-bold text-ink">{r.id}</td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap gap-1.5">
                          {Object.entries(r.when || {}).map(([condId, val]) => (
                            <span
                              key={condId}
                              className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-surface border border-hairline text-ink"
                            >
                              <strong className="text-primary">{condId}:</strong>{" "}
                              {Array.isArray(val) ? val.join(" | ") : String(val)}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap gap-1 font-mono text-[11px] text-muted">
                          {r.then?.map((act, aIdx) => (
                            <span
                              key={aIdx}
                              className="px-2 py-0.5 rounded bg-surface border border-hairline text-ink font-semibold"
                            >
                              {act}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {isStateMachine(item) && (
        <div className="space-y-4">
          <div className="rounded-xl border border-hairline bg-surface-card p-5 space-y-3">
            <h4 className="font-serif font-semibold text-sm text-ink flex items-center gap-2">
              <Layers className="w-4 h-4 text-primary" aria-hidden="true" />
              <span>实体与状态列表 (实体: {item.entity})</span>
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {item.states?.map((st) => (
                <div
                  key={st.name}
                  className="p-3 rounded-lg bg-surface border border-hairline space-y-1 text-xs"
                >
                  <span className="font-mono font-semibold text-ink block">{st.name}</span>
                  <div className="flex flex-wrap gap-1 text-[10px]">
                    {st.initial && (
                      <span className="px-1 py-0.2 rounded bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                        初始态
                      </span>
                    )}
                    {st.final && (
                      <span className="px-1 py-0.2 rounded bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 border border-zinc-300">
                        终态
                      </span>
                    )}
                    {st.observable === false && (
                      <span className="px-1 py-0.2 rounded bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200">
                        不可外部观察
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-hairline bg-surface-card p-5 space-y-3">
            <h4 className="font-serif font-semibold text-sm text-ink flex items-center gap-2">
              <ArrowRight className="w-4 h-4 text-primary" aria-hidden="true" />
              <span>状态迁移表 ({item.transitions?.length || 0} 组迁移)</span>
            </h4>
            <div className="overflow-x-auto rounded-lg border border-hairline">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-surface border-b border-hairline text-muted">
                  <tr>
                    <th className="py-2.5 px-3 font-medium w-16">迁移 ID</th>
                    <th className="py-2.5 px-3 font-medium">源状态</th>
                    <th className="py-2.5 px-3 font-medium">触发事件</th>
                    <th className="py-2.5 px-3 font-medium">守卫条件 (Guard)</th>
                    <th className="py-2.5 px-3 font-medium">目标状态</th>
                    <th className="py-2.5 px-3 font-medium">预期结果</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline font-mono">
                  {item.transitions?.map((tr) => (
                    <tr key={tr.id} className="hover:bg-surface/50">
                      <td className="py-2.5 px-3 font-bold text-ink">{tr.id}</td>
                      <td className="py-2.5 px-3 text-muted">{tr.source}</td>
                      <td className="py-2.5 px-3 font-sans font-medium text-ink">{tr.event}</td>
                      <td className="py-2.5 px-3 font-sans text-muted">{tr.guard || "—"}</td>
                      <td className="py-2.5 px-3 text-primary font-semibold">{tr.target}</td>
                      <td className="py-2.5 px-3 text-muted">{tr.outcome}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {isVariable(item) && (
        <div className="rounded-xl border border-hairline bg-surface-card p-5 space-y-4">
          <h4 className="font-serif font-semibold text-sm text-ink flex items-center gap-2">
            <Tag className="w-4 h-4 text-primary" aria-hidden="true" />
            <span>变量规格属性</span>
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-surface border border-hairline">
              <span className="text-muted block mb-1">变量类型 (Type)</span>
              <span className="font-mono font-medium text-ink">{item.type}</span>
            </div>
            <div className="p-3 rounded-lg bg-surface border border-hairline">
              <span className="text-muted block mb-1">物理单位 (Unit)</span>
              <span className="font-sans font-medium text-ink">{item.unit || "无单位"}</span>
            </div>
            <div className="p-3 rounded-lg bg-surface border border-hairline">
              <span className="text-muted block mb-1">最小步长 (Step)</span>
              <span className="font-mono font-medium text-ink">{String(item.step ?? "—")}</span>
            </div>
            <div className="p-3 rounded-lg bg-surface border border-hairline">
              <span className="text-muted block mb-1">允许范围边界 (Bounds)</span>
              <IntervalText interval={item.bounds} />
            </div>
            <div className="p-3 rounded-lg bg-surface border border-hairline">
              <span className="text-muted block mb-1">控制途径 (Control)</span>
              <span className="font-mono font-medium text-ink">{item.control}</span>
            </div>
            <div className="p-3 rounded-lg bg-surface border border-hairline sm:col-span-2 md:col-span-3">
              <span className="text-muted block mb-1">业务定义</span>
              <span className="font-sans text-ink leading-relaxed">{item.definition}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
