import { useEffect, useMemo, useRef, useState } from "react";
import ForceGraph2D, { type ForceGraphMethods } from "react-force-graph-2d";
import { Loader } from "../components/uiverse/Loader";
import { api, type TraceKind, type TraceNode } from "../lib/api";
import { KIND_HEX } from "../lib/useStats";
import { useQuery, type Source } from "../lib/useSource";
import { PageState } from "./BoardPage";

/**
 * 追溯星图：把基线里每条需求的正向追溯合成一张力导向图。
 * 节点颜色是五类对象的语义色，连线上流动的光点方向即追溯方向（需求 → 缺陷）。
 */

interface GNode {
  id: string;
  kind: TraceKind;
  label: string | null;
  x?: number;
  y?: number;
}
interface GLink {
  source: string | GNode;
  target: string | GNode;
  kind: string;
}

const KIND_TEXT: Record<TraceKind, string> = {
  requirement: "需求",
  constraint: "约束",
  test_case: "用例",
  execution: "执行记录",
  defect: "缺陷",
};
const SIZE: Record<TraceKind, number> = { requirement: 7, constraint: 5, test_case: 3, execution: 2.4, defect: 6 };
const EDGE_TEXT: Record<string, string> = { refines: "精化", derives: "推导", verifies: "验证", detects: "检出" };

const nodeId = (n: string | GNode) => (typeof n === "string" ? n : n.id);

export function GraphPage({ source }: { source: Source }) {
  const baselineId = source.baselineId;
  const baseline = useQuery(baselineId ? () => api.baseline(baselineId) : null, [baselineId]);
  const [graph, setGraph] = useState<{ nodes: GNode[]; links: GLink[] } | null>(null);
  const [progress, setProgress] = useState(0);
  const [selected, setSelected] = useState<GNode | null>(null);
  const [hidden, setHidden] = useState<Set<TraceKind>>(new Set());
  const fg = useRef<ForceGraphMethods<GNode, GLink>>();
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 1200, h: 800 });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 逐条需求请求追溯并合并（只读 GET）
  useEffect(() => {
    const reqs = baseline.data?.snapshot.requirements;
    if (!baselineId || !reqs) return;
    let alive = true;
    setGraph(null);
    setProgress(0);
    (async () => {
      const nodes = new Map<string, GNode>();
      const links = new Map<string, GLink>();
      let done = 0;
      await Promise.all(
        reqs.map(async (r) => {
          try {
            const t = await api.trace(baselineId, r.id);
            t.nodes.forEach((n: TraceNode) => nodes.set(n.id, { id: n.id, kind: n.kind, label: n.label }));
            t.edges.forEach((e) => links.set(`${e.source}>${e.target}`, { source: e.source, target: e.target, kind: e.kind }));
          } finally {
            done += 1;
            if (alive) setProgress(done / reqs.length);
          }
        }),
      );
      if (alive) setGraph({ nodes: [...nodes.values()], links: [...links.values()] });
    })();
    return () => {
      alive = false;
    };
  }, [baselineId, baseline.data]);

  // 拉开布局：更强的斥力、按关系类型设定连线长度
  useEffect(() => {
    const f = fg.current;
    if (!f || !graph) return;
    f.d3Force("charge")?.strength(-70).distanceMax(400);
    const LEN: Record<string, number> = { refines: 70, derives: 38, verifies: 22, detects: 30 };
    (f.d3Force("link") as unknown as { distance: (fn: (l: GLink) => number) => void } | undefined)?.distance((l) => LEN[l.kind] ?? 30);
    f.d3ReheatSimulation();
  }, [graph]);

  const view = useMemo(() => {
    if (!graph) return null;
    const nodes = graph.nodes.filter((n) => !hidden.has(n.kind));
    const keep = new Set(nodes.map((n) => n.id));
    return { nodes, links: graph.links.filter((l) => keep.has(nodeId(l.source)) && keep.has(nodeId(l.target))) };
  }, [graph, hidden]);

  // 选中节点的邻域
  const neighborhood = useMemo(() => {
    const set = new Set<string>();
    if (!selected || !graph) return set;
    set.add(selected.id);
    // 沿两个方向扩展整条链
    const out = new Map<string, string[]>();
    const inc = new Map<string, string[]>();
    graph.links.forEach((l) => {
      const s = nodeId(l.source), t = nodeId(l.target);
      (out.get(s) ?? out.set(s, []).get(s)!).push(t);
      (inc.get(t) ?? inc.set(t, []).get(t)!).push(s);
    });
    const walk = (start: string, adj: Map<string, string[]>) => {
      const stack = [start];
      while (stack.length) {
        const cur = stack.pop()!;
        for (const nx of adj.get(cur) ?? []) if (!set.has(nx)) { set.add(nx); stack.push(nx); }
      }
    };
    walk(selected.id, out);
    walk(selected.id, inc);
    return set;
  }, [selected, graph]);

  const counts = useMemo(() => {
    const c: Partial<Record<TraceKind, number>> = {};
    graph?.nodes.forEach((n) => (c[n.kind] = (c[n.kind] ?? 0) + 1));
    return c;
  }, [graph]);

  if (!baselineId) return <PageState source={source} />;
  const dim = selected !== null;

  return (
    <div ref={box} className="relative h-[100dvh] w-full overflow-hidden bg-[radial-gradient(ellipse_at_center,#ffffff_0%,#eef1f8_75%)]">
      {view && (
        <ForceGraph2D<GNode, GLink>
          ref={fg}
          width={size.w}
          height={size.h}
          graphData={view}
          backgroundColor="rgba(0,0,0,0)"
          cooldownTicks={260}
          d3VelocityDecay={0.3}
          warmupTicks={60}
          onEngineStop={() => fg.current?.zoomToFit(600, 80)}
          nodeRelSize={1}
          nodeVal={(n) => SIZE[n.kind] ** 2}
          linkColor={(l) =>
            dim && !(neighborhood.has(nodeId(l.source)) && neighborhood.has(nodeId(l.target)))
              ? "rgba(60,70,100,0.05)"
              : "rgba(60,70,110,0.22)"
          }
          linkWidth={(l) => (dim && neighborhood.has(nodeId(l.source)) && neighborhood.has(nodeId(l.target)) ? 1.4 : 0.6)}
          linkDirectionalParticles={(l) => (!dim || (neighborhood.has(nodeId(l.source)) && neighborhood.has(nodeId(l.target))) ? 2 : 0)}
          linkDirectionalParticleWidth={2.2}
          linkDirectionalParticleSpeed={0.006}
          linkDirectionalParticleColor={(l) => KIND_HEX[(typeof l.target === "string" ? "test_case" : l.target.kind) as TraceKind]}
          nodeCanvasObject={(n, ctx, scale) => {
            const r = SIZE[n.kind];
            const faded = dim && !neighborhood.has(n.id);
            const color = KIND_HEX[n.kind];
            ctx.globalAlpha = faded ? 0.12 : 1;
            ctx.shadowColor = color;
            ctx.shadowBlur = faded ? 0 : n.id === selected?.id ? 24 : 6;
            ctx.beginPath();
            ctx.arc(n.x!, n.y!, r, 0, Math.PI * 2);
            ctx.fillStyle = color;
            ctx.fill();
            ctx.shadowBlur = 0;
            if (((n.kind === "requirement" || n.kind === "defect") && scale > 1.1) || (!faded && dim && scale > 1.6) || scale > 3.5) {
              ctx.font = `${Math.max(10 / scale, 1.8)}px "JetBrains Mono", Consolas, monospace`;
              ctx.fillStyle = faded ? "rgba(30,35,55,0.2)" : "rgba(30,35,55,0.85)";
              ctx.textAlign = "center";
              ctx.fillText(n.id, n.x!, n.y! + r + 10 / scale);
            }
            ctx.globalAlpha = 1;
          }}
          nodePointerAreaPaint={(n, color, ctx) => {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(n.x!, n.y!, SIZE[n.kind] + 2, 0, Math.PI * 2);
            ctx.fill();
          }}
          nodeLabel={(n) => `${KIND_TEXT[n.kind]} ${n.id}${n.label && n.label !== n.id ? `\n${n.label}` : ""}`}
          onNodeClick={(n) => {
            setSelected((cur) => (cur?.id === n.id ? null : n));
            fg.current?.centerAt(n.x, n.y, 600);
            fg.current?.zoom(3, 600);
          }}
          onBackgroundClick={() => setSelected(null)}
        />
      )}

      {!view && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4">
          <Loader label={`正在汇集追溯链 ${Math.round(progress * 100)}%`} />
        </div>
      )}

      <div className="pointer-events-none absolute left-6 top-24 max-w-sm">
        <p className="hud-label">trace constellation · {baselineId}</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">追溯星图</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          基线里所有需求的正向追溯合成一张图。点一个节点，会高亮它上下游的整条链；连线上的光点从需求流向缺陷。
        </p>
      </div>

      <div className="glass absolute bottom-6 left-6 rounded-2xl p-4">
        <p className="hud-label mb-3">layers · 点击开关</p>
        <ul className="flex flex-col gap-1.5">
          {(Object.keys(KIND_TEXT) as TraceKind[]).map((k) => {
            const off = hidden.has(k);
            return (
              <li key={k}>
                <button
                  type="button"
                  aria-pressed={!off}
                  onClick={() =>
                    setHidden((h) => {
                      const nx = new Set(h);
                      if (nx.has(k)) nx.delete(k);
                      else nx.add(k);
                      return nx;
                    })
                  }
                  className={`flex w-full items-center gap-3 rounded-lg px-2 py-1 text-left text-sm transition ${off ? "opacity-35" : "hover:bg-black/5"}`}
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: KIND_HEX[k], boxShadow: off ? "none" : `0 0 6px ${KIND_HEX[k]}` }} />
                  <span className="w-16">{KIND_TEXT[k]}</span>
                  <span className="font-mono text-muted">{counts[k] ?? 0}</span>
                  {off && <span className="ml-auto text-xs text-muted">已隐藏</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {selected && graph && (
        <aside className="glass absolute bottom-6 right-6 w-[min(26rem,90vw)] rounded-3xl p-6" style={{ boxShadow: `0 20px 60px -24px ${KIND_HEX[selected.kind]}` }}>
          <p className="hud-label" style={{ color: KIND_HEX[selected.kind] }}>{KIND_TEXT[selected.kind]}</p>
          <h2 className="mt-1 break-all font-mono text-xl">{selected.id}</h2>
          {selected.label && selected.label !== selected.id && <p className="mt-2 leading-relaxed text-ink/80">{selected.label}</p>}
          <dl className="mt-4 grid grid-cols-5 gap-2 text-center">
            {(Object.keys(KIND_TEXT) as TraceKind[]).map((k) => (
              <div key={k}>
                <dt className="text-[11px] text-muted">{KIND_TEXT[k]}</dt>
                <dd className="font-mono text-lg" style={{ color: KIND_HEX[k] }}>
                  {graph.nodes.filter((n) => n.kind === k && neighborhood.has(n.id)).length}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-muted">
            关系：{Object.values(EDGE_TEXT).join("、")}。点空白处取消选中。
          </p>
        </aside>
      )}
    </div>
  );
}
