import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import {
  FileText,
  SlidersHorizontal,
  FlaskConical,
  PlaySquare,
  Bug,
  ArrowRight,
  ArrowLeft,
  ArrowUpRight,
  GitBranch,
  ChevronRight,
} from "lucide-react";
import {
  type TraceResult,
  type TraceNode,
  type TraceNodeKind,
  type TraceEdgeKind,
  type TraceDirection,
} from "@/api/trace";
import { type DefectStatus } from "@/api/runs";
import { type VerdictCode } from "@/design-tokens/tokens";
import { VerdictBadge } from "@/components/common/VerdictBadge";
import { DefectStatusBadge } from "@/components/execution/DefectStatusBadge";
import { cn } from "@/lib/utils";

export interface TraceGraphViewProps {
  result: TraceResult;
  modelId?: string | null;
  baselineId: string;
  selectedNodeId: string | null;
  onSelectNode: (node: TraceNode) => void;
  onTraceFromNode: (nodeId: string, direction: TraceDirection) => void;
}

const LAYER_ORDER: TraceNodeKind[] = [
  "requirement",
  "constraint",
  "test_case",
  "execution",
  "defect",
];

const LAYER_OUTGOING_EDGE: Partial<Record<TraceNodeKind, TraceEdgeKind>> = {
  requirement: "refines",
  constraint: "derives",
  test_case: "verifies",
  execution: "detects",
};

const NODE_KIND_META: Record<
  TraceNodeKind,
  {
    title: string;
    shortTag: string;
    icon: typeof FileText;
    shapeClass: string;
  }
> = {
  requirement: {
    title: "需求",
    shortTag: "REQ",
    icon: FileText,
    shapeClass: "rounded-sm",
  },
  constraint: {
    title: "约束条目",
    shortTag: "CON",
    icon: SlidersHorizontal,
    shapeClass: "rounded-md",
  },
  test_case: {
    title: "测试用例",
    shortTag: "TC",
    icon: FlaskConical,
    shapeClass: "rounded-md",
  },
  execution: {
    title: "执行记录",
    shortTag: "EXE",
    icon: PlaySquare,
    shapeClass: "rounded-full",
  },
  defect: {
    title: "缺陷",
    shortTag: "BUG",
    icon: Bug,
    shapeClass: "rounded-full",
  },
};

const EDGE_KIND_LABELS: Record<TraceEdgeKind, string> = {
  refines: "精化 refines",
  derives: "推导 derives",
  verifies: "验证 verifies",
  detects: "检出 detects",
};

const VERDICT_CODES = new Set<string>([
  "PASS",
  "FAIL",
  "ERROR",
  "BLOCKED",
  "INCONCLUSIVE",
  "SKIPPED",
]);

const DEFECT_STATUS_SET = new Set<string>([
  "待确认",
  "已确认",
  "已撤销",
  "已关闭",
]);

function formatNodeShortId(node: TraceNode): string {
  if (
    (node.kind === "execution" || node.kind === "defect") &&
    node.id.length > 16
  ) {
    return `${node.id.slice(0, 8)}...`;
  }
  return node.id;
}

/**
 * 五层全链路追溯图谱视口（严格对齐 SPEC-004 与 web/DESIGN.md §7 / §11.4）
 * - 固定五列：需求 -> 约束条目 -> 测试用例 -> 执行记录 -> 缺陷
 * - 节点卡片标明类型与不同图标；颜色只用于判定结论（Execution 节点的 VerdictBadge）
 * - 选中节点时用 accent 描边高亮当前节点及其直接上下游节点，并在下方展示完整有向边列表与关系脉络
 */
export const TraceGraphView: React.FC<TraceGraphViewProps> = ({
  result,
  modelId,
  baselineId,
  selectedNodeId,
  onSelectNode,
  onTraceFromNode,
}) => {
  const prefersReduced = useReducedMotion();

  const groupedNodes = useMemo(() => {
    const groups: Record<TraceNodeKind, TraceNode[]> = {
      requirement: [],
      constraint: [],
      test_case: [],
      execution: [],
      defect: [],
    };
    for (const node of result.nodes) {
      groups[node.kind].push(node);
    }
    return groups;
  }, [result.nodes]);

  const focusedId = selectedNodeId || result.start;

  const focusedNode = useMemo(
    () => result.nodes.find((n) => n.id === focusedId) || result.nodes[0] || null,
    [result.nodes, focusedId]
  );

  const nodeLookup = useMemo(() => {
    const map = new Map<string, TraceNode>();
    for (const n of result.nodes) {
      map.set(n.id, n);
    }
    return map;
  }, [result.nodes]);

  // 与当前选中节点直接相连的节点集合及关系说明
  const { highlightedIds, incomingCountMap, outgoingCountMap } = useMemo(() => {
    const hl = new Set<string>();
    const inCount = new Map<string, number>();
    const outCount = new Map<string, number>();
    if (focusedNode) hl.add(focusedNode.id);

    for (const edge of result.edges) {
      outCount.set(edge.source, (outCount.get(edge.source) || 0) + 1);
      inCount.set(edge.target, (inCount.get(edge.target) || 0) + 1);
      if (focusedNode) {
        if (edge.source === focusedNode.id) hl.add(edge.target);
        if (edge.target === focusedNode.id) hl.add(edge.source);
      }
    }
    return { highlightedIds: hl, incomingCountMap: inCount, outgoingCountMap: outCount };
  }, [focusedNode, result.edges]);

  const activeEdgeKinds = useMemo(() => {
    const kinds = new Set<TraceEdgeKind>();
    for (const edge of result.edges) {
      kinds.add(edge.kind);
    }
    return kinds;
  }, [result.edges]);

  const directIncoming = useMemo(
    () =>
      focusedNode
        ? result.edges.filter((e) => e.target === focusedNode.id)
        : [],
    [focusedNode, result.edges]
  );

  const directOutgoing = useMemo(
    () =>
      focusedNode
        ? result.edges.filter((e) => e.source === focusedNode.id)
        : [],
    [focusedNode, result.edges]
  );

  const renderNodeLabel = (node: TraceNode) => {
    if (!node.label) {
      return (
        <span className="text-[11px] italic text-muted">
          {node.kind === "execution" ? "待判定（尚无有效结论）" : "—"}
        </span>
      );
    }
    if (node.kind === "execution" && VERDICT_CODES.has(node.label)) {
      return <VerdictBadge code={node.label as VerdictCode} size="sm" />;
    }
    if (node.kind === "defect" && DEFECT_STATUS_SET.has(node.label)) {
      return <DefectStatusBadge status={node.label as DefectStatus} />;
    }
    return (
      <p className="text-[11px] text-body leading-snug line-clamp-2 break-words">
        {node.label}
      </p>
    );
  };

  const renderWorkbenchLink = (node: TraceNode) => {
    const baseQuery = new URLSearchParams({
      ...(modelId ? { model_id: modelId } : {}),
      baseline: baselineId,
    });
    if (node.kind === "requirement" || node.kind === "constraint") {
      return (
        <Link
          to={`/requirements?${modelId ? `id=${modelId}` : ""}`}
          className="h-7 px-2.5 rounded-md border border-hairline bg-canvas text-[11px] text-ink hover:bg-surface-strong inline-flex items-center gap-1"
        >
          <span>在需求评审页查看</span>
          <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
        </Link>
      );
    }
    if (node.kind === "test_case") {
      return (
        <Link
          to={`/test-design?${baseQuery.toString()}`}
          className="h-7 px-2.5 rounded-md border border-hairline bg-canvas text-[11px] text-ink hover:bg-surface-strong inline-flex items-center gap-1"
        >
          <span>在测试设计页查看</span>
          <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
        </Link>
      );
    }
    if (node.kind === "execution" || node.kind === "defect") {
      return (
        <Link
          to={`/execution?${baseQuery.toString()}`}
          className="h-7 px-2.5 rounded-md border border-hairline bg-canvas text-[11px] text-ink hover:bg-surface-strong inline-flex items-center gap-1"
        >
          <span>在执行与判定页查看</span>
          <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
        </Link>
      );
    }
    return null;
  };

  return (
    <div className="space-y-5">
      {/* 命中概览与层间边流向指示 */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <div className="flex items-center gap-2 flex-wrap">
          <GitBranch className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
          <span>
            起点 <strong className="font-mono text-ink">{result.start}</strong>（
            {result.direction === "forward" ? "正向追踪：需求 → 缺陷" : "反向溯源：缺陷 → 需求"}）
          </span>
        </div>
        <div className="font-mono text-[11px]">
          命中节点 <strong className="text-ink">{result.nodes.length}</strong> 个 · 有向边{" "}
          <strong className="text-ink">{result.edges.length}</strong> 条
        </div>
      </div>

      {/* 五层分层图谱容器（无重叠错位，节点卡片自带边数角标与选中直连高亮） */}
      <div className="rounded-xl border border-hairline bg-canvas p-4 sm:p-5 space-y-4">
        {/* 五层脉络进度指示条 */}
        <div className="hidden xl:flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-hairline bg-surface/60 text-[11px] font-mono">
          {LAYER_ORDER.map((kind, idx) => {
            const meta = NODE_KIND_META[kind];
            const outgoingEdge = LAYER_OUTGOING_EDGE[kind];
            const isEdgeActive = outgoingEdge ? activeEdgeKinds.has(outgoingEdge) : false;
            return (
              <React.Fragment key={`rail-${kind}`}>
                <span
                  className={cn(
                    "px-2 py-0.5 rounded border",
                    groupedNodes[kind].length > 0
                      ? "border-accent/60 bg-surface text-ink font-semibold"
                      : "border-hairline bg-canvas text-muted opacity-60"
                  )}
                >
                  {meta.title} ({groupedNodes[kind].length})
                </span>
                {idx < LAYER_ORDER.length - 1 && outgoingEdge && (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 flex-1 justify-center",
                      isEdgeActive ? "text-ink font-medium" : "text-muted opacity-45"
                    )}
                  >
                    <span className="h-px flex-1 bg-current opacity-40" />
                    <span className="px-1.5 py-0.5 rounded bg-canvas border border-hairline text-[10px]">
                      {outgoingEdge}
                    </span>
                    <ChevronRight className="w-3 h-3 shrink-0" aria-hidden="true" />
                  </span>
                )}
              </React.Fragment>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
          {LAYER_ORDER.map((kind, layerIdx) => {
            const meta = NODE_KIND_META[kind];
            const KindIcon = meta.icon;
            const nodes = groupedNodes[kind];

            return (
              <section
                key={kind}
                aria-label={`${meta.title}层级 (${nodes.length})`}
                className="flex flex-col gap-2.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-hairline bg-surface-card">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={cn(
                        "w-5 h-5 inline-flex items-center justify-center border border-hairline bg-surface text-ink shrink-0",
                        meta.shapeClass
                      )}
                    >
                      <KindIcon className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <span className="text-xs font-serif font-semibold text-ink truncate">
                      {layerIdx + 1}. {meta.title}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-muted shrink-0">
                    {nodes.length}
                  </span>
                </div>

                {nodes.length === 0 ? (
                  <div className="p-3 rounded-lg border border-dashed border-hairline bg-surface/40 text-[11px] text-muted text-center">
                    当前查询未经过此层
                  </div>
                ) : (
                  <div role="list" aria-label={`${meta.title}命中节点`} className="space-y-2.5">
                    {nodes.map((node, nodeIdx) => {
                      const isStart = node.id === result.start;
                      const isFocused = focusedNode?.id === node.id;
                      const isRelated = highlightedIds.has(node.id);
                      const isDimmed = Boolean(focusedNode && !isRelated);
                      const inCnt = incomingCountMap.get(node.id) || 0;
                      const outCnt = outgoingCountMap.get(node.id) || 0;

                      return (
                        <motion.button
                          key={node.id}
                          type="button"
                          role="listitem"
                          onClick={() => onSelectNode(node)}
                          aria-current={isFocused ? "true" : undefined}
                          aria-label={`选择追溯节点 ${meta.title} ${node.id}`}
                          title={node.id}
                          initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                          animate={{ opacity: isDimmed ? 0.58 : 1, y: 0 }}
                          transition={{
                            duration: prefersReduced ? 0 : 0.24,
                            delay: prefersReduced ? 0 : Math.min(nodeIdx, 8) * 0.03,
                            ease: [0.2, 0, 0, 1],
                          }}
                          className={cn(
                            "w-full text-left p-3 rounded-[8px] border transition-colors space-y-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                            isFocused
                              ? "border-2 border-accent bg-surface-strong"
                              : isRelated && !isStart
                              ? "border-accent/70 bg-surface-card"
                              : isStart
                              ? "border-accent/80 bg-surface-card"
                              : "border-hairline bg-surface hover:bg-surface-card",
                            isDimmed && "hover:opacity-100"
                          )}
                        >
                          <div className="flex items-center justify-between gap-1.5 flex-wrap">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 px-1.5 py-0.5 border border-hairline bg-canvas text-[10px] font-mono text-ink",
                                meta.shapeClass
                              )}
                            >
                              <KindIcon className="w-2.5 h-2.5" aria-hidden="true" />
                              <span>{meta.title}</span>
                            </span>
                            <span className="text-[10px] font-mono text-muted">
                              {isStart ? "起点 · D0" : `深度 ${node.depth}`}
                            </span>
                          </div>

                          <div className="font-mono text-xs font-semibold text-ink break-all">
                            {formatNodeShortId(node)}
                          </div>

                          <div>{renderNodeLabel(node)}</div>

                          {(inCnt > 0 || outCnt > 0) && (
                            <div className="pt-1.5 border-t border-hairline/70 flex items-center justify-between text-[10px] font-mono text-muted">
                              <span>入边 {inCnt}</span>
                              <span>出边 {outCnt}</span>
                            </div>
                          )}
                        </motion.button>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>

      {/* 选中节点详查与有向边上下文 */}
      {focusedNode && (
        <section
          aria-label="选中节点追溯关联详情"
          className="rounded-xl border border-hairline bg-surface-card p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-hairline">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2 py-0.5 rounded border border-hairline bg-surface text-[11px] font-mono text-ink">
                  {NODE_KIND_META[focusedNode.kind].title}
                </span>
                <h3 className="font-mono text-sm font-bold text-ink break-all">
                  {focusedNode.id}
                </h3>
                <span className="font-mono text-[11px] text-muted">
                  深度 {focusedNode.depth}
                </span>
              </div>
              <div className="pt-1">{renderNodeLabel(focusedNode)}</div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => onTraceFromNode(focusedNode.id, "forward")}
                aria-label={`以 ${focusedNode.id} 为起点正向查询`}
                className="h-7 px-2.5 rounded-md border border-hairline bg-canvas text-[11px] font-medium text-ink hover:bg-surface-strong inline-flex items-center gap-1"
              >
                <span>以此节点正向查询</span>
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onTraceFromNode(focusedNode.id, "backward")}
                aria-label={`以 ${focusedNode.id} 为起点反向溯源`}
                className="h-7 px-2.5 rounded-md border border-hairline bg-canvas text-[11px] font-medium text-ink hover:bg-surface-strong inline-flex items-center gap-1"
              >
                <ArrowLeft className="w-3 h-3" aria-hidden="true" />
                <span>以此节点反向溯源</span>
              </button>
              {renderWorkbenchLink(focusedNode)}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="space-y-2">
              <div className="font-serif font-semibold text-ink">
                上游来源边 ({directIncoming.length})
              </div>
              {directIncoming.length === 0 ? (
                <p className="text-muted text-[11px]">当前查询结果中无上游入边。</p>
              ) : (
                <ul className="space-y-1.5">
                  {directIncoming.map((edge) => {
                    const srcNode = nodeLookup.get(edge.source);
                    return (
                      <li key={`in-${edge.kind}-${edge.source}`}>
                        <button
                          type="button"
                          onClick={() => srcNode && onSelectNode(srcNode)}
                          className="w-full text-left px-2.5 py-1.5 rounded-md border border-hairline bg-surface hover:bg-surface-strong flex items-center justify-between gap-2 font-mono text-[11px]"
                        >
                          <span className="text-ink truncate">
                            {srcNode ? formatNodeShortId(srcNode) : edge.source}
                          </span>
                          <span className="text-muted shrink-0">
                            {EDGE_KIND_LABELS[edge.kind]} →
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="space-y-2">
              <div className="font-serif font-semibold text-ink">
                下游去向边 ({directOutgoing.length})
              </div>
              {directOutgoing.length === 0 ? (
                <p className="text-muted text-[11px]">当前查询结果中无下游出边。</p>
              ) : (
                <ul className="space-y-1.5">
                  {directOutgoing.map((edge) => {
                    const tgtNode = nodeLookup.get(edge.target);
                    return (
                      <li key={`out-${edge.kind}-${edge.target}`}>
                        <button
                          type="button"
                          onClick={() => tgtNode && onSelectNode(tgtNode)}
                          className="w-full text-left px-2.5 py-1.5 rounded-md border border-hairline bg-surface hover:bg-surface-strong flex items-center justify-between gap-2 font-mono text-[11px]"
                        >
                          <span className="text-muted shrink-0">
                            → {EDGE_KIND_LABELS[edge.kind]}
                          </span>
                          <span className="text-ink truncate">
                            {tgtNode ? formatNodeShortId(tgtNode) : edge.target}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
