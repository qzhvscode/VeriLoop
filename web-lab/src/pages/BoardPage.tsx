import { motion } from "motion/react";
import { useState } from "react";
import Counter from "../components/reactbits/Counter";
import ElectricBorder from "../components/reactbits/ElectricBorder";
import GridScan from "../components/reactbits/GridScan";
import { Loader } from "../components/uiverse/Loader";
import { api, type MethodRow, type Ratio, type RunCounts } from "../lib/api";
import { ratioToPercent, VERDICT_TEXT, VERDICTS } from "../lib/format";
import { KIND_HEX, SIGNAL_HEX, VERDICT_HEX } from "../lib/useStats";
import { useQuery, type Source } from "../lib/useSource";

/** 仪表：覆盖率环、滚轮数字、结论光谱条、缺陷电弧卡。数值全部来自 metrics 接口。 */
export function BoardPage({ source }: { source: Source }) {
  const baselineId = source.baselineId;
  const runs = useQuery(baselineId ? () => api.runs(baselineId) : null, [baselineId]);
  const [runId, setRunId] = useState<string>("");
  const metrics = useQuery(baselineId ? () => api.metrics(baselineId, runId || null) : null, [baselineId, runId]);

  if (!baselineId) return <PageState source={source} />;
  const m = metrics.data;
  const exec = Boolean(m?.run_id);
  const req = m ? (exec ? m.requirement_coverage.execution : m.requirement_coverage.design) : null;
  const reqPct = ratioToPercent(req?.ratio ?? null) ?? 0;

  return (
    <div className="relative min-h-[100dvh]">
      <div className="fixed inset-0 -z-10 opacity-70" aria-hidden="true">
        <GridScan lightMode linesColor="#d9deea" scanColor={SIGNAL_HEX} scanDuration={3.5} scanDelay={2} glow={0.6} />
      </div>
      <div className="fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_center,transparent_0%,rgb(var(--paper)/0.85)_75%)]" aria-hidden="true" />

      <div className="mx-auto max-w-[1400px] px-6 pb-24 pt-28">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="hud-label">instrument panel · {baselineId} · {exec ? "execution" : "design"}</p>
            <h1 className="mt-2 text-5xl font-semibold tracking-tight">仪表</h1>
          </div>
          <label className="glass flex items-center gap-3 rounded-full px-4 py-2 text-sm text-muted">
            测试运行
            <select className="bg-transparent text-ink outline-none" value={runId} onChange={(e) => setRunId(e.target.value)}>
              <option value="" className="bg-panel">不选，看设计层面</option>
              {(runs.data ?? []).map((r) => (
                <option key={r.id} value={r.id} className="bg-panel">
                  {new Date(r.started_at).toLocaleString("zh-CN")}
                </option>
              ))}
            </select>
          </label>
        </div>

        {!m && metrics.loading && <div className="mt-16"><Loader /></div>}
        {metrics.error && <p className="mt-16 text-fail">读取度量失败：{metrics.error}</p>}

        {m && (
          <>
            <section className="mt-10 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
              {/* 主环：需求覆盖率 */}
              <div className="glass relative overflow-hidden rounded-[2rem] p-8">
                <p className="hud-label">requirement coverage</p>
                <div className="mt-4 flex flex-wrap items-center gap-10">
                  <Ring pct={reqPct} color={SIGNAL_HEX} size={240} stroke={16}>
                    <div className="text-center">
                      <Counter value={reqPct} decimals={2} suffix="%" fontSize={44} fontWeight={600} textColor="rgb(var(--ink))" />
                      <div className="mt-1 font-mono text-sm text-muted">{req ? `${req.covered} / ${req.total}` : "无"}</div>
                    </div>
                  </Ring>
                  <p className="max-w-xs text-sm leading-relaxed text-muted">{req?.definition}</p>
                </div>
              </div>

              {/* 缺陷：有未关闭缺陷时电弧为红色 */}
              <ElectricBorder
                color={m.defects.open > 0 ? KIND_HEX.defect : KIND_HEX.execution}
                speed={0.8}
                chaos={0.5}
                thickness={2}
                borderRadius={32}
                theme="light"
              >
                <div className="h-full rounded-[2rem] bg-white/80 p-8">
                  <p className="hud-label">open defects</p>
                  <div className="mt-4 flex items-baseline gap-3">
                    <Counter value={m.defects.open} fontSize={96} fontWeight={600} textColor="rgb(var(--ink))" />
                    <span className="text-muted">个未关闭</span>
                  </div>
                  <dl className="mt-6 grid grid-cols-4 gap-3">
                    {Object.entries(m.defects.by_status).map(([k, v]) => (
                      <div key={k} className="rounded-xl border border-black/5 bg-white/60 p-3">
                        <dt className="text-xs text-muted">{k}</dt>
                        <dd className="mt-1 font-mono text-2xl">{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-5 text-xs leading-relaxed text-muted">{m.defects.definition}</p>
                </div>
              </ElectricBorder>
            </section>

            {/* 方法学覆盖：五个小环 */}
            <section className="mt-6 grid grid-cols-2 gap-6 md:grid-cols-3 lg:grid-cols-5">
              {m.method_coverage.map((row, i) => (
                <MethodRing key={row.key} row={row} exec={exec} index={i} />
              ))}
            </section>

            {/* 结论光谱 */}
            {m.verdicts && <VerdictSpectrum counts={m.verdicts} />}
          </>
        )}
      </div>
    </div>
  );
}

const METHOD_HEX = [KIND_HEX.test_case, KIND_HEX.requirement, KIND_HEX.constraint, KIND_HEX.execution, KIND_HEX.defect];

function MethodRing({ row, exec, index }: { row: MethodRow; exec: boolean; index: number }) {
  const r: Ratio | null = exec ? row.execution : row.design;
  const pct = ratioToPercent(r?.ratio ?? null) ?? 0;
  const hex = METHOD_HEX[index % METHOD_HEX.length];
  return (
    <div className="glass flex flex-col items-center rounded-3xl p-6" title={r?.definition}>
      <Ring pct={pct} color={hex} size={130} stroke={9}>
        <span className="font-mono text-2xl font-semibold">{Math.round(pct)}%</span>
      </Ring>
      <div className="mt-4 text-center">
        <div className="font-mono text-xs" style={{ color: hex }}>{row.method}</div>
        <div className="text-sm">{row.item}</div>
        <div className="mt-1 font-mono text-xs text-muted">{r ? `${r.covered} / ${r.total}` : "无"}</div>
      </div>
    </div>
  );
}

function Ring({ pct, color, size, stroke, children }: { pct: number; color: string; size: number; stroke: number; children: React.ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative" style={{ width: size, height: size }} role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(20 30 60 / 0.07)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - pct / 100) }}
          transition={{ duration: 1.6, ease: [0.2, 0.8, 0.2, 1] }}
          style={{ filter: `drop-shadow(0 4px 10px ${color}88)` }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
}

function VerdictSpectrum({ counts }: { counts: RunCounts }) {
  const total = VERDICTS.reduce((s, v) => s + counts[v], 0) || 1;
  return (
    <section className="glass mt-6 rounded-[2rem] p-8">
      <p className="hud-label">verdict spectrum · {total} executions</p>
      <div className="mt-6 flex h-6 overflow-hidden rounded-full bg-black/5">
        {VERDICTS.map((v, i) =>
          counts[v] > 0 ? (
            <motion.div
              key={v}
              initial={{ width: 0 }}
              animate={{ width: `${(counts[v] / total) * 100}%` }}
              transition={{ duration: 1.2, delay: 0.2 + i * 0.12, ease: [0.2, 0.8, 0.2, 1] }}
              style={{ background: VERDICT_HEX[v], boxShadow: `0 6px 18px -4px ${VERDICT_HEX[v]}` }}
              title={`${VERDICT_TEXT[v]} ${counts[v]}`}
            />
          ) : null,
        )}
      </div>
      <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {VERDICTS.map((v) => (
          <li key={v}>
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full" style={{ background: VERDICT_HEX[v] }} />
              <span className="font-mono text-xs text-muted">{v}</span>
            </div>
            <div className="text-sm">{VERDICT_TEXT[v]}</div>
            <Counter value={counts[v]} fontSize={34} fontWeight={600} textColor={VERDICT_HEX[v]} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PageState({ source }: { source: Source }) {
  if (source.status === "loading") return <div className="pt-32 px-6"><Loader label="正在连接后端" /></div>;
  return (
    <p className="px-6 pt-32 text-muted">
      {source.status === "offline" ? `后端未连接：${source.error ?? ""}` : "还没有可展示的基线。"}
    </p>
  );
}
