import { sankey, sankeyLinkHorizontal, type SankeyLink, type SankeyNode } from "d3-sankey";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PageHead } from "../App";
import { PageState } from "../components/PageState";
import { TraceExplorer } from "../components/TraceExplorer";
import { Loader } from "../components/uiverse/Loader";
import { api } from "../lib/api";
import { VERDICT_TEXT } from "../lib/format";
import { KIND_HEX, VERDICT_HEX, useStats } from "../lib/useStats";
import { useQuery, type Source } from "../lib/useSource";
import { Tabs } from "./work/shared";

/**
 * 两个视图：流向图看整体，单点追溯看一个节点的上下游（地址参数 view、node）。
 * 流向：用桑基图看一条基线里的用例从哪里来、到哪里去。
 * 需求 → 约束 → 推导方法 → 最近一次运行的结论，带宽 = 用例数。
 * 一条用例关联多条需求时，按需求数平分它的宽度，保证每一列总量都等于用例总数。
 */

type Col = "req" | "con" | "method" | "verdict";
interface N { id: string; col: Col; label: string; hex: string }
interface L { source: string; target: string; value: number }
type SN = SankeyNode<N, L>;
type SL = SankeyLink<N, L>;

const METHOD_TEXT: Record<string, string> = { ECP: "等价类", BVA: "边界值", DT: "判定表", ST: "状态转换" };
const METHOD_HEX: Record<string, string> = { ECP: "#0C9CC4", BVA: "#3D7FE0", DT: "#7B61E8", ST: "#2BB3A3" };
const COLS: { col: Col; title: string; en: string }[] = [
  { col: "req", title: "需求", en: "requirement" },
  { col: "con", title: "约束", en: "constraint" },
  { col: "method", title: "方法", en: "technique" },
  { col: "verdict", title: "结论", en: "verdict" },
];

const VW = 1200;
const VH = 760;

export function TracePage({ source }: { source: Source }) {
  const baselineId = source.baselineId;
  const stats = useStats(baselineId);
  const runId = stats.latest?.id ?? null;
  const execs = useQuery(runId ? () => api.executions(runId) : null, [runId]);
  const [focus, setFocus] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const node = params.get("node");
  const view = node || params.get("view") === "node" ? "node" : "flow";

  const graph = useMemo(() => {
    if (!stats.cases) return null;
    const verdictOf = new Map<string, string>();
    execs.data?.forEach((e) => verdictOf.set(e.case_id, e.corrected_verdict ?? e.verdict));
    const nodes = new Map<string, N>();
    const links = new Map<string, L>();
    const add = (s: string, t: string, v: number) => {
      const k = `${s}>${t}`;
      const cur = links.get(k);
      if (cur) cur.value += v;
      else links.set(k, { source: s, target: t, value: v });
    };
    stats.cases.forEach(({ test_case: c }) => {
      const reqs = c.requirements.length ? c.requirements : ["(无需求)"];
      const con = `c:${c.constraint}`;
      const m = `m:${c.method}`;
      const vKey = runId ? verdictOf.get(c.id) ?? "SKIPPED" : "pending";
      const v = `v:${vKey}`;
      nodes.set(con, { id: con, col: "con", label: c.constraint, hex: KIND_HEX.constraint });
      nodes.set(m, { id: m, col: "method", label: `${c.method} ${METHOD_TEXT[c.method] ?? ""}`, hex: METHOD_HEX[c.method] ?? KIND_HEX.test_case });
      nodes.set(v, {
        id: v,
        col: "verdict",
        label: vKey === "pending" ? "尚未执行" : `${VERDICT_TEXT[vKey as keyof typeof VERDICT_TEXT] ?? vKey}`,
        hex: VERDICT_HEX[vKey] ?? "#C3C6D6",
      });
      reqs.forEach((r) => {
        const rid = `r:${r}`;
        nodes.set(rid, { id: rid, col: "req", label: r, hex: KIND_HEX.requirement });
        add(rid, con, 1 / reqs.length);
      });
      add(con, m, 1);
      add(m, v, 1);
    });
    const layout = sankey<N, L>()
      .nodeId((d) => d.id)
      .nodeWidth(12)
      .nodePadding(5)
      .nodeSort(null)
      .extent([[150, 40], [VW - 170, VH - 20]]);
    return layout({ nodes: [...nodes.values()].map((d) => ({ ...d })), links: [...links.values()].map((d) => ({ ...d })) });
  }, [stats.cases, execs.data, runId]);

  // 与焦点节点相连的整条链
  const chain = useMemo(() => {
    const set = new Set<string>();
    if (!focus || !graph) return set;
    set.add(focus);
    const walk = (id: string, dir: "f" | "b") => {
      graph.links.forEach((l) => {
        const s = (l.source as SN).id;
        const t = (l.target as SN).id;
        const [from, to] = dir === "f" ? [s, t] : [t, s];
        if (from === id && !set.has(to)) {
          set.add(to);
          walk(to, dir);
        }
      });
    };
    walk(focus, "f");
    walk(focus, "b");
    return set;
  }, [focus, graph]);

  if (!baselineId) return <PageState source={source} />;
  const focused = focus ? graph?.nodes.find((n) => n.id === focus) : null;

  return (
    <>
      <PageHead
        no="III"
        title="追溯流向"
        en="Trace flow"
        lead="带宽就是用例数。从左往右读：需求精化为约束，约束推导出用例，用例在最近一次运行里落到某个结论。点任意一个节点，只看经过它的那几股流。要从某条用例、执行或缺陷逐级查，切到「单点追溯」。"
      />

      <div className="mb-6 w-fit">
        <Tabs value={view} onChange={(v) => setParams(v === "node" ? { view: "node" } : {})} items={[{ key: "flow", label: "流向图" }, { key: "node", label: "单点追溯" }]} />
      </div>

      {view === "node" && <TraceExplorer baselineId={baselineId} cases={stats.cases ?? []} node={node} onSelect={(id) => setParams(id ? { node: id } : { view: "node" })} />}
      {view === "flow" && !graph && <Loader label="正在汇总用例" />}
      {view === "flow" && graph && (
        <div className="card p-4">
          <svg viewBox={`0 0 ${VW} ${VH}`} className="w-full" role="img" aria-label="需求到结论的桑基图">
            {COLS.map((c, i) => {
              const xs = graph.nodes.filter((n) => n.col === c.col).map((n) => n.x0 ?? 0);
              const x = xs.length ? Math.min(...xs) : 0;
              return (
                <g key={c.col}>
                  <text x={i === 0 ? x - 10 : x + 6} y={24} textAnchor={i === 0 ? "end" : "start"} fontSize="20" fontWeight="800" fill="rgb(30 34 72)" fontFamily="'Noto Serif SC Variable'">
                    {c.title}
                  </text>
                  <text x={i === 0 ? x - 10 : x + 6 + c.title.length * 21} y={24} textAnchor={i === 0 ? "end" : "start"} dx={i === 0 ? -48 : 6} fontSize="16" fontStyle="italic" fill="rgb(72 78 120)" fontFamily="'Instrument Serif'">
                    {c.en}
                  </text>
                </g>
              );
            })}

            <g fill="none">
              {graph.links.map((l, i) => {
                const s = l.source as SN;
                const t = l.target as SN;
                const on = !focus || (chain.has(s.id) && chain.has(t.id));
                return (
                  <motion.path
                    key={i}
                    d={sankeyLinkHorizontal()(l as SL) ?? ""}
                    stroke={t.col === "verdict" ? t.hex : s.hex}
                    strokeWidth={Math.max(1, l.width ?? 1)}
                    initial={{ pathLength: 0, opacity: 0 }}
                    animate={{ pathLength: 1, opacity: on ? 0.38 : 0.05 }}
                    transition={{ pathLength: { duration: 1, delay: 0.15 * (["req", "con", "method"].indexOf(s.col)) }, opacity: { duration: 0.25 } }}
                  >
                    <title>{`${s.label} → ${t.label}：${(l.value as number).toFixed(1)} 条用例`}</title>
                  </motion.path>
                );
              })}
            </g>

            {graph.nodes.map((n) => {
              const on = !focus || chain.has(n.id);
              const h = (n.y1 ?? 0) - (n.y0 ?? 0);
              const left = n.col === "req";
              const big = n.col === "method" || n.col === "verdict";
              return (
                <g
                  key={n.id}
                  opacity={on ? 1 : 0.2}
                  style={{ cursor: "pointer", transition: "opacity .25s" }}
                  onClick={() => setFocus((f) => (f === n.id ? null : n.id))}
                  role="button"
                  tabIndex={0}
                  aria-label={`${n.label} ${Math.round(n.value ?? 0)} 条用例`}
                  onKeyDown={(e) => e.key === "Enter" && setFocus((f) => (f === n.id ? null : n.id))}
                >
                  <rect x={n.x0} y={n.y0} width={(n.x1 ?? 0) - (n.x0 ?? 0)} height={Math.max(1, h)} rx={3} fill={n.hex} />
                  {(h > 9 || big) && (
                    <text
                      x={left ? (n.x0 ?? 0) - 8 : (n.x1 ?? 0) + 8}
                      y={((n.y0 ?? 0) + (n.y1 ?? 0)) / 2}
                      dy="0.35em"
                      textAnchor={left ? "end" : "start"}
                      fontSize={big ? 17 : 11}
                      fontWeight={big ? 600 : 400}
                      fill="rgb(30 34 72)"
                      fontFamily={big ? "'Noto Sans SC Variable'" : "'JetBrains Mono Variable'"}
                    >
                      {n.label}
                      {big && (
                        <tspan dx="8" fontFamily="'Fraunces Variable'" fontStyle="italic" fill={n.hex}>
                          {Math.round(n.value ?? 0)}
                        </tspan>
                      )}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {view === "flow" && <div className="mt-6 grid gap-6 md:grid-cols-3">
        <div className="card p-6">
          <p className="eyebrow">reading</p>
          <p className="note mt-2">
            {runId ? "结论列取最近一次运行；已修正的结论按修正后计。" : "这条基线还没有运行，结论列全部是“尚未执行”。"}
          </p>
        </div>
        <div className="card p-6 md:col-span-2">
          <p className="eyebrow">{focused ? "focused" : "tip"}</p>
          {focused ? (
            <p className="mt-2">
              <span className="font-mono" style={{ color: focused.hex }}>{focused.label}</span>
              <span className="note ml-3">经过它的用例共</span>
              <span className="num ml-2 text-3xl" style={{ color: focused.hex }}>{Math.round(focused.value ?? 0)}</span>
              <span className="note ml-1">条。再点一次取消。</span>
            </p>
          ) : (
            <p className="note mt-2">点一条需求，看它最终落到哪些结论；点“前置未满足”，反查是哪些约束的用例卡住了。</p>
          )}
        </div>
      </div>}
    </>
  );
}
