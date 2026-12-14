import { useState } from "react";
import CountUp from "../components/reactbits/CountUp";
import SpotlightCard from "../components/reactbits/SpotlightCard";
import { Loader } from "../components/uiverse/Loader";
import { api, type MethodRow, type Ratio } from "../lib/api";
import { ratioToPercent, VERDICT_TEXT, VERDICTS } from "../lib/format";
import { useQuery, type Source } from "../lib/useSource";

export function BoardPage({ source, dark }: { source: Source; dark: boolean }) {
  const baselineId = source.baselineId;
  const runs = useQuery(baselineId ? () => api.runs(baselineId) : null, [baselineId]);
  const [runId, setRunId] = useState<string>("");
  const metrics = useQuery(
    baselineId ? () => api.metrics(baselineId, runId || null) : null,
    [baselineId, runId],
  );

  if (!baselineId) return <PageState source={source} />;

  const m = metrics.data;
  const level = m?.run_id ? "执行层面" : "设计层面";

  return (
    <div className="pt-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">闭环看板</h1>
          <p className="mt-2 text-muted">
            基线 <span className="font-mono text-ink">{baselineId}</span>，当前显示{level}的覆盖率。
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-muted">
          测试运行
          <select
            className="rounded-md border border-line bg-panel px-2 py-1 text-ink"
            value={runId}
            onChange={(e) => setRunId(e.target.value)}
          >
            <option value="">不选（只看设计层面）</option>
            {(runs.data ?? []).map((r) => (
              <option key={r.id} value={r.id}>
                {new Date(r.started_at).toLocaleString("zh-CN")}，{r.executor === "script" ? "脚本" : "适配层"}
              </option>
            ))}
          </select>
        </label>
      </div>

      {metrics.loading && !m && <div className="mt-12"><Loader /></div>}
      {metrics.error && <p className="mt-12 text-fail">读取度量失败：{metrics.error}</p>}

      {m && (
        <>
          <section className="mt-10 grid gap-4 lg:grid-cols-[1.1fr_1fr]">
            <SpotlightCard theme={dark ? "dark" : "light"} className="!rounded-2xl !p-8">
              <h2 className="text-sm text-muted">需求覆盖率</h2>
              <BigRatio ratio={m.run_id ? m.requirement_coverage.execution : m.requirement_coverage.design} />
              <p className="mt-4 text-xs leading-relaxed text-muted">
                {(m.run_id ? m.requirement_coverage.execution : m.requirement_coverage.design)?.definition}
              </p>
            </SpotlightCard>
            <SpotlightCard theme={dark ? "dark" : "light"} className="!rounded-2xl !p-8">
              <h2 className="text-sm text-muted">缺陷</h2>
              <div className="mt-3 flex items-baseline gap-3">
                <CountUp to={m.defects.open} className="text-6xl font-semibold" />
                <span className="text-muted">个未关闭</span>
              </div>
              <dl className="mt-6 grid grid-cols-4 gap-2 text-sm">
                {Object.entries(m.defects.by_status).map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-muted">{k}</dt>
                    <dd className="font-mono text-lg">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 text-xs leading-relaxed text-muted">{m.defects.definition}</p>
            </SpotlightCard>
          </section>

          <section className="mt-10" aria-labelledby="method-title">
            <h2 id="method-title" className="text-xl font-semibold">方法学覆盖率</h2>
            <ul className="mt-6 divide-y divide-line rounded-2xl border border-line bg-panel">
              {m.method_coverage.map((row) => (
                <MethodBar key={row.key} row={row} useExecution={Boolean(m.run_id)} />
              ))}
            </ul>
          </section>

          {m.verdicts && (
            <section className="mt-10" aria-labelledby="verdict-title">
              <h2 id="verdict-title" className="text-xl font-semibold">判定结论</h2>
              <p className="mt-1 text-sm text-muted">只有“失败”计为缺陷；环境问题判为“环境错误”。</p>
              <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {VERDICTS.map((v) => (
                  <li key={v} className="rounded-xl border border-line bg-panel p-4">
                    <div className="font-mono text-xs text-muted">{v}</div>
                    <div className="text-sm">{VERDICT_TEXT[v]}</div>
                    <CountUp
                      to={m.verdicts![v]}
                      className={`mt-2 block text-3xl font-semibold ${
                        v === "PASS" ? "text-pass" : v === "FAIL" ? "text-fail" : ""
                      }`}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function BigRatio({ ratio }: { ratio: Ratio | null }) {
  const pct = ratioToPercent(ratio?.ratio ?? null);
  if (!ratio || pct === null) return <p className="mt-3 text-4xl text-muted">无</p>;
  return (
    <div className="mt-3">
      <CountUp to={pct} decimals={2} suffix="%" className="text-6xl font-semibold" />
      <p className="mt-1 font-mono text-muted">
        {ratio.covered} / {ratio.total}
      </p>
    </div>
  );
}

function MethodBar({ row, useExecution }: { row: MethodRow; useExecution: boolean }) {
  const ratio = useExecution ? row.execution : row.design;
  const pct = ratioToPercent(ratio?.ratio ?? null) ?? 0;
  return (
    <li className="grid gap-3 px-6 py-4 sm:grid-cols-[10rem_1fr_7rem] sm:items-center" title={ratio?.definition}>
      <div>
        <span className="font-mono text-xs text-muted">{row.method}</span>
        <span className="ml-2">{row.item}</span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-line"
        role="meter"
        aria-label={`${row.item}覆盖率`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div
          className="h-full rounded-full bg-signal transition-[width] duration-700 ease-out motion-reduce:transition-none"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="text-right font-mono text-sm">
        {ratio ? `${ratio.covered} / ${ratio.total}` : "无"}
      </div>
    </li>
  );
}

export function PageState({ source }: { source: Source }) {
  if (source.status === "loading") return <div className="pt-16"><Loader label="正在连接后端" /></div>;
  return (
    <p className="pt-16 text-muted">
      {source.status === "offline" ? `后端未连接：${source.error ?? ""}` : "还没有可展示的基线。"}
    </p>
  );
}
