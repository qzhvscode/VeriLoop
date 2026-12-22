import { useMemo, useState } from "react";
import { listDefects } from "../api/defects";
import { getBaseline } from "../api/models";
import { getBaselineCoverageGaps, getBaselineTrace, type TraceNode, type TraceNodeKind } from "../api/trace";
import { KIND_HEX, VERDICT_HEX } from "../lib/useStats";
import { mergeTrace, shortId, TRACE_KINDS } from "../lib/trace";
import { useLoad } from "../lib/workbench";
import { ErrorNote, Loading, VERDICT_CN } from "../pages/work/shared";
import { Empty, inputCls } from "./ui";

const ROW = 62;
const NODE_H = 50;
const COL_W = 17;
const COL_STEP = (100 - COL_W) / 4;
const MAX_ROWS = 40;

/** 单点追溯：从任意一个节点出发，向左查到需求，向右查到缺陷；点别的节点改从它出发。 */
export function TraceExplorer({ baselineId, cases, node, onSelect }: {
  baselineId: string;
  cases: { test_case: { id: string; constraint: string } }[];
  node: string | null;
  onSelect: (id: string | null) => void;
}) {
  const [q, setQ] = useState("");
  const defects = useLoad(() => listDefects({ baseline_id: baselineId }), [baselineId]);
  const baseline = useLoad(() => getBaseline(baselineId), [baselineId]);
  const gaps = useLoad(() => getBaselineCoverageGaps(baselineId), [baselineId]);
  const trace = useLoad(
    node
      ? async () => {
          const [b, f] = await Promise.all([
            getBaselineTrace(baselineId, { node, direction: "backward" }),
            getBaselineTrace(baselineId, { node, direction: "forward" }),
          ]);
          return mergeTrace(b, f);
        }
      : null,
    [baselineId, node],
  );

  const options = useMemo(() => {
    const all = new Map<string, TraceNodeKind>();
    baseline.data?.snapshot.requirements.forEach((r) => all.set(r.id, "requirement"));
    cases.forEach((c) => all.set(c.test_case.constraint, "constraint"));
    gaps.data?.constraints_without_cases.forEach((id) => all.set(id, "constraint"));
    cases.forEach((c) => all.set(c.test_case.id, "test_case"));
    defects.data?.forEach((d) => all.set(d.id, "defect"));
    return [...all].map(([id, kind]) => ({ id, kind }));
  }, [cases, baseline.data, gaps.data, defects.data]);
  const key = q.trim().toLowerCase();
  const matches = key ? options.filter((o) => o.id.toLowerCase().includes(key)).slice(0, 12) : options.filter((o) => o.kind === "requirement").slice(0, 12);
  const chain = trace.data && trace.data.start === node ? trace.data : null;

  return (
    <div className="space-y-6">
      <div className="card p-5">
        <div className="flex flex-wrap items-center gap-3">
          <input className={`${inputCls} !w-72 !rounded-full`} placeholder="搜索需求、约束、用例或缺陷编号" aria-label="追溯起点" value={q} onChange={(e) => setQ(e.target.value)} />
          <span className="note text-sm">选一个起点。执行记录的入口在「05 执行判定」的详情里。</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {matches.map((o) => (
            <button key={o.id} type="button" onClick={() => { onSelect(o.id); setQ(""); }} className={`code rounded-full border px-2.5 py-1 transition hover:border-ink/40 ${o.id === node ? "border-ink bg-ink text-paper" : "border-line bg-panel"}`} style={o.id === node ? undefined : { color: KIND_HEX[o.kind] }}>
              {shortId(o)}
            </button>
          ))}
          {matches.length === 0 && <span className="note text-sm">没有匹配的编号。</span>}
        </div>
      </div>

      <ErrorNote error={trace.error} />
      {!node ? <Empty>还没有选择起点。</Empty> : chain ? <ChainView chain={chain} onSelect={onSelect} /> : trace.loading ? <Loading label="正在查询追溯链" /> : null}
    </div>
  );
}

function ChainView({ chain, onSelect }: { chain: ReturnType<typeof mergeTrace>; onSelect: (id: string) => void }) {
  const pos = new Map<string, { col: number; y: number }>();
  TRACE_KINDS.forEach(({ kind }, col) => chain.columns[kind].slice(0, MAX_ROWS).forEach((n, i) => pos.set(n.id, { col, y: i * ROW })));
  const rows = Math.max(1, ...TRACE_KINDS.map(({ kind }) => Math.min(MAX_ROWS, chain.columns[kind].length)));
  const height = rows * ROW;

  return (
    <div className="card overflow-x-auto p-5">
      <div className="min-w-[900px]">
        <div className="relative h-12">
          {TRACE_KINDS.map(({ kind, title, en }, i) => (
            <div key={kind} className="absolute flex items-baseline gap-2" style={{ left: `${i * COL_STEP}%`, width: `${COL_W}%` }}>
              <span className="font-display text-lg font-bold">{title}</span>
              <span className="num text-xl" style={{ color: KIND_HEX[kind] }}>{chain.columns[kind].length}</span>
              <span className="eyebrow truncate !text-sm">{en}</span>
            </div>
          ))}
        </div>
        <div className="relative" style={{ height }}>
          <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" fill="none" aria-hidden="true">
            {chain.edges.map((e) => {
              const s = pos.get(e.source);
              const t = pos.get(e.target);
              if (!s || !t) return null;
              const x1 = s.col * COL_STEP + COL_W;
              const x2 = t.col * COL_STEP;
              const y1 = s.y + NODE_H / 2;
              const y2 = t.y + NODE_H / 2;
              const mid = (x1 + x2) / 2;
              return <path key={`${e.kind}${e.source}${e.target}`} d={`M${x1} ${y1}C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`} stroke={KIND_HEX[TRACE_KINDS[t.col].kind]} strokeOpacity="0.45" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />;
            })}
          </svg>
          {TRACE_KINDS.flatMap(({ kind }) => chain.columns[kind].slice(0, MAX_ROWS).map((n) => {
            const p = pos.get(n.id)!;
            return <NodeButton key={n.id} n={n} active={n.id === chain.start} left={p.col * COL_STEP} top={p.y} onClick={() => onSelect(n.id)} />;
          }))}
        </div>
        {TRACE_KINDS.filter(({ kind }) => chain.columns[kind].length > MAX_ROWS).map(({ kind, title }) => (
          <p key={kind} className="note mt-2 text-sm">{title}只显示前 {MAX_ROWS} 个，共 {chain.columns[kind].length} 个。</p>
        ))}
      </div>
    </div>
  );
}

function NodeButton({ n, active, left, top, onClick }: { n: TraceNode; active: boolean; left: number; top: number; onClick: () => void }) {
  const label = n.label ? VERDICT_CN[n.label] ?? n.label : "";
  const hex = KIND_HEX[n.kind];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active || undefined}
      title={`${n.id}${label ? `\n${label}` : ""}`}
      className={`absolute overflow-hidden rounded-xl border bg-panel px-3 text-left transition hover:border-ink/40 ${active ? "border-2" : "border-line"}`}
      style={{ left: `${left}%`, top, width: `${COL_W}%`, height: NODE_H, borderColor: active ? hex : undefined }}
    >
      <span className="code block truncate" style={{ color: hex }}>{shortId(n)}</span>
      {label && label !== n.id && <span className="block truncate text-xs" style={{ color: n.kind === "execution" && n.label ? VERDICT_HEX[n.label] : undefined }}>{label}</span>}
    </button>
  );
}
