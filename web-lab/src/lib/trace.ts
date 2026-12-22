import type { TraceEdge, TraceNode, TraceNodeKind, TraceResult } from "../api/trace";

export const TRACE_KINDS: { kind: TraceNodeKind; title: string; en: string }[] = [
  { kind: "requirement", title: "需求", en: "requirement" },
  { kind: "constraint", title: "约束", en: "constraint" },
  { kind: "test_case", title: "用例", en: "test case" },
  { kind: "execution", title: "执行", en: "execution" },
  { kind: "defect", title: "缺陷", en: "defect" },
];

export interface TraceChain {
  start: string;
  columns: Record<TraceNodeKind, TraceNode[]>;
  edges: TraceEdge[];
}

/** 把同一起点的反向与正向结果合成一条链，按节点类别分列，去掉重复的节点和边；每列按左侧相连节点的次序排，减少连线交叉。 */
export function mergeTrace(backward: TraceResult, forward: TraceResult): TraceChain {
  const columns: TraceChain["columns"] = { requirement: [], constraint: [], test_case: [], execution: [], defect: [] };
  const seen = new Set<string>();
  for (const n of [...backward.nodes, ...forward.nodes]) {
    if (seen.has(n.id)) continue;
    seen.add(n.id);
    columns[n.kind].push(n);
  }
  const edges = new Map<string, TraceEdge>();
  for (const e of [...backward.edges, ...forward.edges]) edges.set(`${e.kind}|${e.source}|${e.target}`, e);
  for (let i = 1; i < TRACE_KINDS.length; i++) {
    const left = new Map(columns[TRACE_KINDS[i - 1].kind].map((n, index) => [n.id, index]));
    const rank = new Map<string, number>();
    for (const e of edges.values()) {
      const index = left.get(e.source);
      if (index !== undefined) rank.set(e.target, Math.min(rank.get(e.target) ?? Infinity, index));
    }
    const last = left.size;
    columns[TRACE_KINDS[i].kind].sort((a, b) => (rank.get(a.id) ?? last) - (rank.get(b.id) ?? last));
  }
  return { start: forward.start, columns, edges: [...edges.values()] };
}

/** 执行和缺陷用内部编号，只显示前 8 位；其余类别显示完整业务编号。 */
export function shortId(node: { kind: TraceNodeKind; id: string }): string {
  return node.kind === "execution" || node.kind === "defect" ? node.id.slice(0, 8) : node.id;
}
