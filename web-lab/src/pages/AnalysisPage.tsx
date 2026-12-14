import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { PageHead } from "../App";
import { EChart } from "../components/charts/EChart";
import * as opt from "../components/charts/options";
import { FindingsList, LlmSummary, TraceMatrix, useFindings, useReportData } from "../components/report/parts";
import { Empty, inputCls, Section } from "../components/ui";
import type { ReportSummary } from "../api/custom";
import { useWorkbench } from "../lib/workbench";
import { ErrorNote, Loading, Tabs } from "./work/shared";

type View = "charts" | "rtm";

export function AnalysisPage() {
  const wb = useWorkbench();
  const [runId, setRunId] = useState<string | null>(null);
  const q = useReportData(runId);
  const d = q.data;
  const items = useFindings(d);
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [view, setView] = useState<View>("charts");

  const numericDomains = useMemo(() => {
    if (!d) return [];
    const vars = new Map(d.baseline.snapshot.variables.map((v) => [v.id, v]));
    return d.baseline.snapshot.domains.filter((x) => ["int", "decimal", "date", "duration"].includes(vars.get(x.variable)?.type ?? "") && x.partitions.every((p) => p.interval));
  }, [d]);
  const [domainId, setDomainId] = useState<string | null>(null);
  const [tableId, setTableId] = useState<string | null>(null);
  const [machineId, setMachineId] = useState<string | null>(null);

  const domain = numericDomains.find((x) => x.id === domainId) ?? numericDomains[0];
  const variable = d?.baseline.snapshot.variables.find((v) => v.id === domain?.variable);
  const table = d?.baseline.snapshot.decision_tables.find((t) => t.id === tableId) ?? d?.baseline.snapshot.decision_tables[0];
  const machine = d?.baseline.snapshot.state_machines.find((m) => m.id === machineId) ?? d?.baseline.snapshot.state_machines[0];

  const o = useMemo(() => (d ? {
    matrix: opt.coverageMatrix(d),
    trend: opt.verdictTrend(d),
    timeline: opt.defectTimeline(d),
    pie: opt.defectStatusPie(d),
    pareto: opt.failurePareto(d),
    sunburst: opt.compositionSunburst(d),
    exec: opt.executionTimeline(d),
    hist: opt.durationHistogram(d),
    impact: opt.impactSankey(d),
  } : null), [d]);
  const line = useMemo(() => (d && domain && variable ? opt.boundaryNumberLine(d, domain, variable) : null), [d, domain, variable]);
  const grid = useMemo(() => (d && table ? opt.decisionTableGrid(d, table) : null), [d, table]);
  const graph = useMemo(() => (d && machine ? opt.stateMachineGraph(d, machine) : null), [d, machine]);

  if (!wb.baselineId) return <><PageHead no="V" title="分析" en="Analysis" lead="先建立基线。" /><Empty>还没有基线。</Empty></>;

  return (
    <>
      <PageHead no="V" title="分析" en="Analysis" lead="用专业图表读一条基线和一次运行：覆盖热力矩阵、结论趋势、缺陷生命周期、失败帕累托、边界数轴、判定表与状态机覆盖、执行时间线。下方的解读每一句都由这些数字算出。" />

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Tabs<View> value={view} onChange={setView} items={[{ key: "charts", label: "图表" }, { key: "rtm", label: "需求追溯矩阵" }]} />
        {d && d.runs.length > 0 && (
          <select className={`${inputCls} !w-auto !rounded-full !py-1.5 font-mono`} value={d.run?.id ?? ""} onChange={(e) => setRunId(e.target.value)} aria-label="运行">
            {d.runs.map((r, i) => <option key={r.id} value={r.id}>#{i + 1} {r.id.slice(0, 8)} · {new Date(r.started_at).toLocaleString("zh-CN", { hour12: false })}</option>)}
          </select>
        )}
        <div className="ml-auto flex gap-2">
          <Link to={`/replay${d?.run ? `?run=${d.run.id}` : ""}`} className="rounded-full border border-ink/15 bg-panel px-4 py-2 text-sm hover:border-ink/40">回放这次运行</Link>
          <Link to={`/report/full${d?.run ? `?run=${d.run.id}` : ""}`} className="rounded-full bg-ink px-4 py-2 text-sm text-paper hover:bg-ink2">一键生成报告</Link>
        </div>
      </div>

      <ErrorNote error={q.error} />
      {!d || !o ? <Loading label="正在汇总报告数据" /> : view === "rtm" ? (
        <Section title="需求追溯矩阵" en="requirements traceability matrix"><TraceMatrix d={d} /></Section>
      ) : (
        <div className="space-y-6">
          <Section title="解读" en={`${items.length} findings`}>
            <div className="space-y-4">
              <FindingsList items={items} />
              <LlmSummary data={d} items={items} value={summary} onChange={setSummary} />
            </div>
          </Section>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Section no="1" title="需求 × 方法覆盖" en="coverage heat matrix"><EChart option={o.matrix} height={Math.max(420, d.baseline.snapshot.requirements.length * 22 + 100)} /></Section>
            <Section no="2" title="用例构成" en="method → constraint → verdict"><EChart option={o.sunburst} height={460} /></Section>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <Section no="3" title="结论趋势" en="verdicts across runs">{d.runs.length ? <EChart option={o.trend} /> : <Empty>还没有运行。</Empty>}</Section>
            <Section no="4" title="未通过的帕累托" en="non-pass by constraint">{d.executions.some((e) => (e.corrected_verdict ?? e.verdict) !== "PASS") ? <EChart option={o.pareto} /> : <Empty>本次运行没有未通过的用例。</Empty>}</Section>
          </div>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Section no="5" title="缺陷生命周期" en="discovered vs closed">{d.defects.length ? <EChart option={o.timeline} height={280} /> : <Empty>本基线没有缺陷。</Empty>}</Section>
            <Section no="6" title="缺陷状态" en="defect status">{d.defects.length ? <EChart option={o.pie} height={280} /> : <Empty>无</Empty>}</Section>
          </div>

          <Section no="7" title="边界值数轴" en="partitions & test points" actions={<select className={`${inputCls} !w-auto !py-1.5 font-mono`} value={domain?.id ?? ""} onChange={(e) => setDomainId(e.target.value)}>{numericDomains.map((x) => <option key={x.id}>{x.id}</option>)}</select>}>
            {line ? <EChart option={line} height={230} /> : <Empty>没有数值型字段域。</Empty>}
            <p className="note mt-2 text-xs">绿色带为有效划分，红色带为无效划分；圆点 ECP、方块 BVA、菱形为自定义方法；点的颜色是本次运行的结论，灰色为未执行。</p>
          </Section>

          <div className="grid gap-6 xl:grid-cols-2">
            <Section no="8" title="判定表规则覆盖" en="rule × case" actions={<select className={`${inputCls} !w-auto !py-1.5 font-mono`} value={table?.id ?? ""} onChange={(e) => setTableId(e.target.value)}>{d.baseline.snapshot.decision_tables.map((t) => <option key={t.id}>{t.id}</option>)}</select>}>
              {grid ? <EChart option={grid} height={300} /> : <Empty>没有判定表。</Empty>}
            </Section>
            <Section no="9" title="状态机迁移覆盖" en="transition coverage" actions={<select className={`${inputCls} !w-auto !py-1.5 font-mono`} value={machine?.id ?? ""} onChange={(e) => setMachineId(e.target.value)}>{d.baseline.snapshot.state_machines.map((m) => <option key={m.id}>{m.id}</option>)}</select>}>
              {graph ? <EChart option={graph} height={300} /> : <Empty>没有状态机。</Empty>}
            </Section>
          </div>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Section no="10" title="执行时间线" en="execution gantt">{d.executions.length ? <EChart option={o.exec} height={260} /> : <Empty>没有执行记录。</Empty>}</Section>
            <Section no="11" title="执行耗时分布" en="duration histogram">{d.executions.length ? <EChart option={o.hist} height={260} /> : <Empty>无</Empty>}</Section>
          </div>

          {d.impact && !d.impact.identical && (
            <Section no="12" title={`变更影响 ${d.impact.from_baseline} → ${d.impact.to_baseline}`} en="change → constraint → case"><EChart option={o.impact} height={Math.max(260, d.impact.suspicious_cases.length * 18)} /></Section>
          )}
        </div>
      )}
    </>
  );
}
