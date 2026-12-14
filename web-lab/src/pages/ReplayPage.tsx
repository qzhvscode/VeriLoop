import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PageHead } from "../App";
import type { ExecutionRecord } from "../api/runs";
import { VERDICT_CN } from "../components/charts/options";
import { useReportData } from "../components/report/parts";
import { Badge, Button, Empty, inputCls, JsonBlock, Section } from "../components/ui";
import { methodLabel, verdictOf } from "../lib/reportData";
import { VERDICT_HEX } from "../lib/useStats";
import { ErrorNote, Loading } from "./work/shared";

/** 每条执行拆成四个阶段：准备 → 请求 → 响应 → 判定 */
const PHASES = ["准备", "请求", "响应", "判定"] as const;
const SPEEDS = [{ k: 1, ms: 900 }, { k: 2, ms: 450 }, { k: 4, ms: 200 }];

export function ReplayPage() {
  const [params, setParams] = useSearchParams();
  const runId = params.get("run");
  const q = useReportData(runId);
  const d = q.data;
  const [compareId, setCompareId] = useState<string>("");
  const [filter, setFilter] = useState<"all" | "nonpass">("all");

  const list = useMemo(() => {
    const xs = (d?.executions ?? []).slice().sort((a, b) => a.started_at.localeCompare(b.started_at));
    return filter === "all" ? xs : xs.filter((e) => verdictOf(e) !== "PASS");
  }, [d, filter]);
  const total = list.length * PHASES.length;

  const [pos, setPos] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  useEffect(() => { setPos(0); setPlaying(false); }, [d?.run?.id, filter]);
  useEffect(() => {
    if (!playing) return;
    if (pos >= total - 1) { setPlaying(false); return; }
    const t = setTimeout(() => setPos((p) => p + 1), SPEEDS.find((s) => s.k === speed)!.ms);
    return () => clearTimeout(t);
  }, [playing, pos, total, speed]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,select,textarea")) return;
      if (e.key === " ") { e.preventDefault(); setPlaying((p) => !p); }
      if (e.key === "ArrowRight") setPos((p) => Math.min(total - 1, p + 1));
      if (e.key === "ArrowLeft") setPos((p) => Math.max(0, p - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [total]);

  const idx = Math.floor(pos / PHASES.length);
  const phase = pos % PHASES.length;
  const cur = list[idx];
  const caseOf = useMemo(() => new Map((d?.cases ?? []).map((c) => [c.test_case.id, c])), [d]);
  const done = list.slice(0, idx + (phase === PHASES.length - 1 ? 1 : 0));
  const tally: Record<string, number> = {};
  done.forEach((e) => (tally[verdictOf(e)] = (tally[verdictOf(e)] ?? 0) + 1));

  const other = compareId && d ? d.runExecutions[compareId] ?? [] : [];
  const otherBy = new Map(other.map((e) => [e.case_id, e]));

  return (
    <>
      <PageHead no="VI" title="回放" en="Replay" lead="按时间顺序重放一次运行：每条用例依次经过准备、发请求、收响应、判定四个阶段。可逐步、暂停、调速，也可以和另一次运行逐条对比。空格播放或暂停，左右方向键单步。" />
      <ErrorNote error={q.error} />
      {!d ? <Loading label="正在读取运行记录" /> : d.runs.length === 0 ? <Empty>本基线还没有运行。</Empty> : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-3">
            <select className={`${inputCls} !w-auto !rounded-full !py-1.5 font-mono`} value={d.run?.id ?? ""} onChange={(e) => setParams({ run: e.target.value })} aria-label="回放的运行">
              {d.runs.map((r, i) => <option key={r.id} value={r.id}>#{i + 1} {r.id.slice(0, 8)} · {r.selected_case_ids.length} 条</option>)}
            </select>
            <span className="text-sm text-muted">对比</span>
            <select className={`${inputCls} !w-auto !rounded-full !py-1.5 font-mono`} value={compareId} onChange={(e) => setCompareId(e.target.value)} aria-label="对比的运行">
              <option value="">不对比</option>
              {d.runs.filter((r) => r.id !== d.run?.id).map((r) => <option key={r.id} value={r.id}>{r.id.slice(0, 8)}</option>)}
            </select>
            <select className={`${inputCls} !w-auto !rounded-full !py-1.5`} value={filter} onChange={(e) => setFilter(e.target.value as "all" | "nonpass")}>
              <option value="all">全部执行</option>
              <option value="nonpass">只看未通过</option>
            </select>
          </div>

          {list.length === 0 ? <Empty>没有可回放的执行。</Empty> : (
            <>
              {/* 控制条 */}
              <div className="card sticky top-[116px] z-10 flex flex-wrap items-center gap-3 p-4">
                <Button onClick={() => setPos(0)} aria-label="回到开头">开头</Button>
                <Button onClick={() => setPos((p) => Math.max(0, p - PHASES.length))}>上一条</Button>
                <Button tone="primary" onClick={() => { if (pos >= total - 1) setPos(0); setPlaying((p) => !p); }}>{playing ? "暂停" : pos >= total - 1 ? "重播" : "播放"}</Button>
                <Button onClick={() => setPos((p) => Math.min(total - 1, p + 1))}>单步</Button>
                <Button onClick={() => setPos((p) => Math.min(total - 1, (Math.floor(p / PHASES.length) + 1) * PHASES.length))}>下一条</Button>
                <div className="flex gap-1">{SPEEDS.map((s) => <button key={s.k} type="button" onClick={() => setSpeed(s.k)} className={`rounded-full px-2.5 py-1 text-xs ${speed === s.k ? "bg-ink text-paper" : "text-ink2"}`}>{s.k}x</button>)}</div>
                <input type="range" min={0} max={total - 1} value={pos} onChange={(e) => { setPlaying(false); setPos(+e.target.value); }} className="min-w-[12rem] flex-1 accent-[#EA5A26]" aria-label="进度" />
                <span className="num text-sm">{idx + 1} / {list.length}</span>
              </div>

              {/* 结论条带：每格一条执行，已播放部分着色 */}
              <div className="flex h-4 w-full overflow-hidden rounded-full bg-line" role="img" aria-label="执行结论条带">
                {list.map((e, i) => (
                  <button key={e.id} type="button" title={`${e.case_id} ${VERDICT_CN[verdictOf(e)]}`} onClick={() => { setPlaying(false); setPos(i * PHASES.length + PHASES.length - 1); }} className="h-full flex-1 border-r border-white/60 transition-opacity" style={{ background: i < idx || (i === idx && phase === 3) ? VERDICT_HEX[verdictOf(e)] : "#D9DBE6", opacity: i === idx ? 1 : 0.85, outline: i === idx ? "2px solid #1E2248" : undefined }} />
                ))}
              </div>
              <div className="flex flex-wrap gap-4 text-sm">
                {Object.entries(tally).map(([k, n]) => <span key={k}><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full" style={{ background: VERDICT_HEX[k] }} />{VERDICT_CN[k]} <span className="num">{n}</span></span>)}
              </div>

              {cur && (
                <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                  <Section title={cur.case_id} en={`${methodLabel(caseOf.get(cur.case_id)!)} · ${caseOf.get(cur.case_id)?.test_case.constraint ?? ""}`}>
                    <div className="mb-5 flex items-center gap-2">
                      {PHASES.map((p, i) => (
                        <div key={p} className="flex flex-1 items-center gap-2">
                          <span className={`flex h-8 w-8 items-center justify-center rounded-full text-sm transition ${i < phase ? "bg-ink text-paper" : i === phase ? "bg-signal text-white ring-4 ring-signal/20" : "bg-line text-muted"}`}>{i + 1}</span>
                          <span className={`text-sm ${i === phase ? "font-medium text-ink" : "text-muted"}`}>{p}</span>
                          {i < PHASES.length - 1 && <span className={`h-0.5 flex-1 ${i < phase ? "bg-ink" : "bg-line"}`} />}
                        </div>
                      ))}
                    </div>
                    <AnimatePresence mode="wait">
                      <motion.div key={`${cur.id}-${phase}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
                        <PhaseBody e={cur} phase={phase} inputs={caseOf.get(cur.case_id)?.test_case.inputs ?? {}} />
                      </motion.div>
                    </AnimatePresence>
                  </Section>

                  <Section title="本条摘要" en="at a glance">
                    <dl className="grid grid-cols-[6rem_1fr] gap-y-2 text-sm">
                      <dt className="text-muted">预期</dt><dd className="code">{cur.expected}</dd>
                      <dt className="text-muted">结论</dt><dd>{phase === 3 ? <Badge hex={VERDICT_HEX[verdictOf(cur)]}>{VERDICT_CN[verdictOf(cur)]}</Badge> : <span className="text-muted">判定中</span>}{cur.corrected_verdict && phase === 3 && <span className="ml-2 text-xs text-warn">人工修正自 {VERDICT_CN[cur.verdict ?? ""]}</span>}</dd>
                      <dt className="text-muted">耗时</dt><dd className="num">{cur.finished_at ? `${Date.parse(cur.finished_at) - Date.parse(cur.started_at)} ms` : "—"}</dd>
                      <dt className="text-muted">缺陷</dt><dd>{cur.defects.length ? cur.defects.map((x) => `${x.id.slice(0, 8)}（${x.status}）`).join("、") : "无"}</dd>
                    </dl>
                    {compareId && (
                      <div className="mt-5 rounded-xl border border-line p-3">
                        <p className="eyebrow mb-2">compare · {compareId.slice(0, 8)}</p>
                        <Compare a={cur} b={otherBy.get(cur.case_id)} />
                      </div>
                    )}
                    {compareId && <CompareTable a={d.executions} bBy={otherBy} />}
                  </Section>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}

function PhaseBody({ e, phase, inputs }: { e: ExecutionRecord; phase: number; inputs: Record<string, unknown> }) {
  if (phase === 0) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-ink2">输入：<span className="code">{Object.entries(inputs).map(([k, v]) => `${k}=${String(v)}`).join("，") || "无"}</span></p>
        {e.prep ? (
          <ol className="space-y-1.5">
            {e.prep.steps.map((s, i) => (
              <motion.li key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.08 }} className="flex gap-3 text-sm">
                <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${s.ok ? "bg-pass" : "bg-fail"}`} />
                <span className="code w-40 shrink-0">{s.name}</span>
                <span className="text-ink2">{s.detail}</span>
              </motion.li>
            ))}
            {e.prep.failure && <li className="text-sm text-fail">准备失败（{e.prep.failure.kind === "precondition_unmet" ? "前置未满足" : "环境错误"}）：{e.prep.failure.message}</li>}
          </ol>
        ) : <p className="note text-sm">没有准备记录。</p>}
      </div>
    );
  }
  const ev = e.actual?.evidence ?? [];
  if (phase === 1) {
    return ev.length ? (
      <div className="space-y-3">{ev.map((x, i) => <div key={i}><p className="code mb-1 text-sm"><span className="mr-2 rounded bg-ink px-1.5 py-0.5 text-xs text-paper">{x.method}</span>{x.path}</p><JsonBlock value={x.request} /></div>)}</div>
    ) : <p className="note text-sm">{e.prep?.status === "failed" ? "准备阶段失败，没有发出请求。" : "没有请求证据。"}</p>;
  }
  if (phase === 2) {
    return e.actual ? (
      <div className="space-y-3">
        <p className="text-sm">传输 <span className="code">{e.actual.transport}</span> · HTTP <span className="num">{e.actual.http_status ?? "—"}</span> · 错误码 <span className="code">{e.actual.error_code ?? "无"}</span></p>
        {Object.keys(e.actual.observed).length > 0 && <table className="text-sm"><tbody>{Object.entries(e.actual.observed).map(([k, v]) => <tr key={k}><td className="code pr-4 text-muted">{k}</td><td className="code">{v ?? "null"}</td></tr>)}</tbody></table>}
        {ev.at(-1) && <JsonBlock value={ev.at(-1)!.response} />}
      </div>
    ) : <p className="note text-sm">没有响应。</p>;
  }
  const checks = e.verdict_detail?.checks ?? [];
  return (
    <div className="space-y-3">
      <p className="text-sm">{e.verdict_detail?.message ?? "—"}</p>
      {checks.length > 0 && (
        <table className="w-full text-sm">
          <thead><tr className="border-b border-ink/40 text-left"><th className="py-1">检查</th><th>期望</th><th>实际</th><th>结果</th></tr></thead>
          <tbody>{checks.map((c, i) => (
            <motion.tr key={i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.1 }} className="border-b border-line">
              <td className="code py-1">{c.kind}{c.target ? ` ${c.target}` : ""}</td>
              <td className="code">{c.op} {c.expected}</td>
              <td className="code">{c.actual ?? "—"}</td>
              <td style={{ color: c.result === "pass" ? "#1F9D5C" : c.result === "fail" ? "#E2486F" : "#8A8FB0" }}>{c.result === "pass" ? "符合" : c.result === "fail" ? "不符" : "未知"}</td>
            </motion.tr>
          ))}</tbody>
        </table>
      )}
      {e.correction_reason && <p className="text-sm text-warn">人工修正：{e.correction_reason}（{e.corrected_by}）</p>}
    </div>
  );
}

function Compare({ a, b }: { a: ExecutionRecord; b?: ExecutionRecord }) {
  if (!b) return <p className="note text-sm">另一次运行没有执行这条用例。</p>;
  const va = verdictOf(a);
  const vb = verdictOf(b);
  return (
    <div className="text-sm">
      <p>这次 <Badge hex={VERDICT_HEX[va]}>{VERDICT_CN[va]}</Badge> · 对比运行 <Badge hex={VERDICT_HEX[vb]}>{VERDICT_CN[vb]}</Badge></p>
      <p className="mt-1 text-xs text-muted">{va === vb ? "结论一致" : vb === "PASS" ? "对比运行通过，本次未通过：可能是回归" : va === "PASS" ? "本次转为通过：修复生效" : "结论不同"}；HTTP {a.actual?.http_status ?? "—"} / {b.actual?.http_status ?? "—"}</p>
    </div>
  );
}

function CompareTable({ a, bBy }: { a: ExecutionRecord[]; bBy: Map<string, ExecutionRecord> }) {
  const diff = a.filter((e) => bBy.has(e.case_id) && verdictOf(bBy.get(e.case_id)!) !== verdictOf(e));
  const common = a.filter((e) => bBy.has(e.case_id)).length;
  return (
    <div className="mt-4">
      <p className="text-sm">共同用例 <span className="num">{common}</span> 条，结论不同 <span className="num">{diff.length}</span> 条</p>
      {diff.length > 0 && <ul className="mt-2 max-h-48 space-y-1 overflow-auto text-xs">{diff.map((e) => <li key={e.id} className="code">{e.case_id}：{VERDICT_CN[verdictOf(bBy.get(e.case_id)!)]} → {VERDICT_CN[verdictOf(e)]}</li>)}</ul>}
    </div>
  );
}
