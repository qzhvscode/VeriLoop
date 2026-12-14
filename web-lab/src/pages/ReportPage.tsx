import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { PageHead } from "../App";
import { PageState } from "../components/PageState";
import { Loader } from "../components/uiverse/Loader";
import { api, type MethodRow, type Ratio, type RunCounts } from "../lib/api";
import { ratioToPercent, VERDICT_TEXT, VERDICTS } from "../lib/format";
import { KIND_HEX, SIGNAL_HEX, VERDICT_HEX } from "../lib/useStats";
import { useQuery, type Source } from "../lib/useSource";

/**
 * 报表：按"印刷版测试报告"排版。
 * 大号数字用 Fraunces 衬线，单位与说明用楷体，编号用等宽体，英文小标用斜体衬线；
 * 文字是深靛墨色而不是纯黑，每个数字都带它所属对象的语义色。
 */
export function ReportPage({ source }: { source: Source }) {
  const baselineId = source.baselineId;
  const runs = useQuery(baselineId ? () => api.runs(baselineId) : null, [baselineId]);
  const cases = useQuery(baselineId ? () => api.testCases(baselineId) : null, [baselineId]);
  const [runId, setRunId] = useState("");
  useEffect(() => {
    const last = runs.data?.at(-1);
    if (last) setRunId(last.id);
  }, [runs.data]);
  const metrics = useQuery(baselineId ? () => api.metrics(baselineId, runId || null) : null, [baselineId, runId]);

  if (!baselineId) return <PageState source={source} />;
  const m = metrics.data;
  const run = runs.data?.find((r) => r.id === runId);
  const exec = Boolean(m?.run_id);
  const req = m ? (exec ? m.requirement_coverage.execution : m.requirement_coverage.design) : null;

  return (
    <>
      <PageHead
        no="IV"
        title="测试报告"
        en="Report"
        lead="一份可以直接放进答辩材料的报告。每个数字都由度量接口给出，旁注是接口返回的口径定义。"
      />

      {/* 报头 */}
      <section className="card relative overflow-hidden p-8">
        <div
          className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full opacity-25 blur-3xl"
          style={{ background: `radial-gradient(circle, ${SIGNAL_HEX}, transparent 70%)` }}
          aria-hidden="true"
        />
        <div className="grid gap-6 md:grid-cols-[1fr_auto] md:items-end">
          <dl className="grid grid-cols-2 gap-x-10 gap-y-3 sm:grid-cols-4">
            <Meta k="Baseline" v={<span className="code text-base text-kcon">{baselineId}</span>} />
            <Meta k="Level" v={<span className="font-medium">{exec ? "执行层面" : "设计层面"}</span>} />
            <Meta k="Executor" v={<span className="font-medium">{run ? (run.executor === "script" ? "脚本" : "适配层") : "—"}</span>} />
            <Meta
              k="Run started"
              v={<span className="code text-base">{run ? new Date(run.started_at).toLocaleString("zh-CN") : "未选择运行"}</span>}
            />
          </dl>
          <label className="flex items-center gap-3">
            <span className="eyebrow">choose run</span>
            <select
              className="rounded-lg border border-line bg-panel px-3 py-1.5 text-sm text-ink"
              value={runId}
              onChange={(e) => setRunId(e.target.value)}
            >
              <option value="">不选，只看设计层面</option>
              {(runs.data ?? []).map((r) => (
                <option key={r.id} value={r.id}>
                  {new Date(r.started_at).toLocaleString("zh-CN")}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {!m && metrics.loading && <div className="mt-12"><Loader /></div>}
      {metrics.error && <p className="note mt-12 text-fail">读取度量失败：{metrics.error}</p>}

      {m && (
        <>
          {/* 关键数字 */}
          <section className="mt-6 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
            <KeyFigure
              label="需求覆盖率"
              en="requirement coverage"
              color={SIGNAL_HEX}
              value={ratioToPercent(req?.ratio ?? null)}
              decimals={2}
              unit="%"
              sub={req ? `${req.covered} / ${req.total} 条需求` : "无"}
              fill={(ratioToPercent(req?.ratio ?? null) ?? 0) / 100}
              note={1}
            />
            <KeyFigure label="推导用例" en="derived cases" color={KIND_HEX.test_case} value={cases.data?.length ?? null} unit="条" sub="四种黑盒方法确定性推导" />
            <KeyFigure
              label="通过"
              en="passed"
              color={KIND_HEX.execution}
              value={m.verdicts?.PASS ?? null}
              unit="条"
              sub={m.verdicts ? `本次运行选中 ${VERDICTS.reduce((s, v) => s + m.verdicts![v], 0)} 条用例` : "设计层面无执行"}
              fill={m.verdicts ? m.verdicts.PASS / Math.max(1, VERDICTS.reduce((s, v) => s + m.verdicts![v], 0)) : 0}
            />
            <KeyFigure
              label="未关闭缺陷"
              en="open defects"
              color={KIND_HEX.defect}
              value={m.defects.open}
              unit="个"
              sub={`已撤销 ${m.defects.by_status["已撤销"] ?? 0} · 已关闭 ${m.defects.by_status["已关闭"] ?? 0}`}
              note={3}
            />
          </section>

          <div className="mt-6 grid gap-6 xl:grid-cols-[1.25fr_1fr]">
            {/* 方法学覆盖：子弹图 */}
            <section className="card p-8">
              <SectionHead no="§1" title="方法学覆盖" en="coverage by technique" />
              <p className="note mt-2 text-sm">浅色条是设计层面，深色条是执行层面；右侧分数是当前层面的覆盖数。</p>
              <ul className="mt-6 space-y-5">
                {m.method_coverage.map((row, i) => (
                  <BulletRow key={row.key} row={row} exec={exec} index={i} />
                ))}
              </ul>
            </section>

            {/* 判定结论：华夫格 */}
            <section className="card p-8">
              <SectionHead no="§2" title="判定结论" en="verdicts, one square per execution" />
              {m.verdicts ? (
                <Waffle counts={m.verdicts} />
              ) : (
                <p className="note mt-6">设计层面没有执行记录。在报头选择一次测试运行即可看到结论分布。</p>
              )}
            </section>
          </div>

          {/* 缺陷状态 */}
          <section className="card mt-6 p-8">
            <SectionHead no="§3" title="缺陷状态" en="defects by status" />
            <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
              {Object.entries(m.defects.by_status).map(([k, v], i) => {
                const hex = [KIND_HEX.requirement, KIND_HEX.defect, "#9AA0BC", KIND_HEX.execution][i % 4];
                return (
                  <div key={k} className="relative overflow-hidden rounded-xl border border-line p-5">
                    <span className="absolute inset-y-0 left-0 w-1" style={{ background: hex }} />
                    <div className="font-kai text-lg text-ink2">{k}</div>
                    <div className="num mt-1 text-5xl" style={{ color: hex }}>{v}</div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 脚注：口径定义 */}
          <section className="mt-10 border-t border-line pt-6">
            <p className="eyebrow">definitions</p>
            <ol className="mt-3 space-y-2 text-sm">
              <Footnote n={1} text={req?.definition ?? ""} />
              <Footnote n={2} text={m.method_coverage[1]?.design.definition ?? ""} />
              <Footnote n={3} text={m.defects.definition} />
            </ol>
          </section>
        </>
      )}
    </>
  );
}

function Meta({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div>
      <dt className="eyebrow !text-sm">{k}</dt>
      <dd className="mt-0.5">{v}</dd>
    </div>
  );
}

function SectionHead({ no, title, en }: { no: string; title: string; en: string }) {
  return (
    <div className="flex items-baseline gap-3">
      <span className="font-display text-lg italic text-signal">{no}</span>
      <h2 className="font-display text-2xl font-bold text-ink">{title}</h2>
      <span className="eyebrow">{en}</span>
    </div>
  );
}

function KeyFigure(props: {
  label: string;
  en: string;
  color: string;
  value: number | null;
  decimals?: number;
  unit: string;
  sub: string;
  fill?: number;
  note?: number;
}) {
  const { label, en, color, value, decimals = 0, unit, sub, fill, note } = props;
  return (
    <motion.div
      className="card relative overflow-hidden p-7"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}
    >
      <div className="absolute inset-x-0 top-0 h-1" style={{ background: `linear-gradient(90deg, ${color}, ${color}33)` }} />
      <div className="flex items-baseline justify-between">
        <span className="font-medium text-ink2">
          {label}
          {note && <sup className="ml-0.5 font-display italic text-signal">{note}</sup>}
        </span>
        <span className="eyebrow !text-sm">{en}</span>
      </div>
      <div className="mt-4 flex items-baseline gap-2">
        <span className="num text-[64px] leading-none" style={{ color }}>
          {value === null ? "—" : <Rolling to={value} decimals={decimals} />}
        </span>
        <span className="font-kai text-xl" style={{ color }}>{unit}</span>
      </div>
      <p className="note mt-3 text-sm">{sub}</p>
      {fill !== undefined && (
        <div className="mt-4 h-1.5 overflow-hidden rounded-full" style={{ background: `${color}1f` }}>
          <motion.div
            className="h-full rounded-full"
            style={{ background: color }}
            initial={{ width: 0 }}
            animate={{ width: `${Math.min(1, fill) * 100}%` }}
            transition={{ duration: 1, ease: [0.2, 0.8, 0.2, 1], delay: 0.2 }}
          />
        </div>
      )}
    </motion.div>
  );
}

/** 数字从 0 过渡到接口值，结束时精确等于接口值。 */
function Rolling({ to, decimals }: { to: number; decimals: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setV(to);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 900);
      const e = 1 - Math.pow(1 - k, 3);
      setV(k === 1 ? to : to * e);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <>{v.toFixed(decimals)}</>;
}

const METHOD_HEX = [KIND_HEX.test_case, KIND_HEX.requirement, KIND_HEX.constraint, KIND_HEX.execution, KIND_HEX.defect];

function BulletRow({ row, exec, index }: { row: MethodRow; exec: boolean; index: number }) {
  const hex = METHOD_HEX[index % METHOD_HEX.length];
  const d = ratioToPercent(row.design.ratio) ?? 0;
  const e = row.execution ? ratioToPercent(row.execution.ratio) ?? 0 : null;
  const cur: Ratio | null = exec ? row.execution : row.design;
  return (
    <li title={cur?.definition}>
      <div className="flex items-baseline gap-3">
        <span className="code rounded-md px-1.5 py-0.5" style={{ background: `${hex}1a`, color: hex }}>{row.method}</span>
        <span className="font-medium text-ink">{row.item}</span>
        <span className="ml-auto flex items-baseline gap-1">
          <span className="num text-2xl" style={{ color: hex }}>{cur?.covered ?? "—"}</span>
          <span className="font-display text-ink2">/ {cur?.total ?? "—"}</span>
        </span>
      </div>
      <div className="relative mt-2 h-3 overflow-hidden rounded-full bg-line/60">
        <motion.div
          className="absolute inset-y-0 left-0 rounded-full"
          style={{ background: `${hex}40` }}
          initial={{ width: 0 }}
          animate={{ width: `${d}%` }}
          transition={{ duration: 0.9, delay: 0.1 + index * 0.08, ease: [0.2, 0.8, 0.2, 1] }}
        />
        {e !== null && (
          <motion.div
            className="absolute inset-y-[3px] left-0 rounded-full"
            style={{ background: hex }}
            initial={{ width: 0 }}
            animate={{ width: `${e}%` }}
            transition={{ duration: 0.9, delay: 0.3 + index * 0.08, ease: [0.2, 0.8, 0.2, 1] }}
          />
        )}
      </div>
      <div className="mt-1 flex justify-between font-mono text-[11px] text-muted">
        <span>设计 {d.toFixed(0)}%</span>
        <span>{e === null ? "未选择运行" : `执行 ${e.toFixed(0)}%`}</span>
      </div>
    </li>
  );
}

function Waffle({ counts }: { counts: RunCounts }) {
  const cells: string[] = [];
  VERDICTS.forEach((v) => {
    for (let i = 0; i < counts[v]; i++) cells.push(v);
  });
  const total = cells.length;
  return (
    <>
      <div className="mt-6 grid gap-[5px]" style={{ gridTemplateColumns: "repeat(16, minmax(0, 1fr))" }} role="img" aria-label={VERDICTS.map((v) => `${VERDICT_TEXT[v]} ${counts[v]}`).join("，")}>
        {cells.map((v, i) => (
          <motion.span
            key={i}
            className="aspect-square rounded-[4px]"
            style={{ background: VERDICT_HEX[v] }}
            initial={{ opacity: 0, scale: 0.4 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.25, delay: Math.min(i * 0.006, 0.8) }}
            title={VERDICT_TEXT[v as (typeof VERDICTS)[number]]}
          />
        ))}
      </div>
      <ul className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
        {VERDICTS.map((v) => (
          <li key={v} className="flex items-baseline gap-2">
            <span className="h-3 w-3 shrink-0 translate-y-0.5 rounded-[3px]" style={{ background: VERDICT_HEX[v] }} />
            <span className="font-kai text-ink2">{VERDICT_TEXT[v]}</span>
            <span className="num ml-auto text-2xl" style={{ color: v === "SKIPPED" ? "#8C91AD" : VERDICT_HEX[v] }}>{counts[v]}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-right font-mono text-[11px] text-muted">{total} cases · {((counts.PASS / Math.max(1, total)) * 100).toFixed(1)}% pass</p>
    </>
  );
}

function Footnote({ n, text }: { n: number; text: string }) {
  return (
    <li className="flex gap-3">
      <span className="font-display italic text-signal">{n}</span>
      <span className="note">{text}</span>
    </li>
  );
}
