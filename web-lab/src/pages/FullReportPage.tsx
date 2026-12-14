import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { apiFetch } from "../api/client";
import type { ReportSummary } from "../api/custom";
import { EChart } from "../components/charts/EChart";
import * as opt from "../components/charts/options";
import { FindingsList, LlmSummary, TraceMatrix, useFindings, useReportData, LEVEL_HEX } from "../components/report/parts";
import { Button } from "../components/ui";
import { customOf, methodLabel, verdictOf } from "../lib/reportData";
import { useWorkbench } from "../lib/workbench";
import { Loading } from "./work/shared";

const CAT = { variables: "变量", domains: "字段域", decision_tables: "判定表", state_machines: "状态机" } as const;
const REVIEW = { draft: "草稿", approved: "已通过", rejected: "已驳回", needs_change: "需修改" } as Record<string, string>;
const fmt = (s?: string | null) => (s ? new Date(s).toLocaleString("zh-CN", { hour12: false }) : "—");

/** 一键报告：按当前基线与选定运行生成完整测试报告，可打印为 PDF 或下载为单文件 HTML */
export function FullReportPage() {
  const [params] = useSearchParams();
  const wb = useWorkbench();
  const q = useReportData(params.get("run"));
  const d = q.data;
  const items = useFindings(d);
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [health, setHealth] = useState<{ version?: string } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => { apiFetch<{ version: string }>("/health").then(setHealth).catch(() => setHealth(null)); }, []);

  const charts = useMemo(() => (d ? {
    matrix: opt.coverageMatrix(d), sunburst: opt.compositionSunburst(d), trend: opt.verdictTrend(d), pareto: opt.failurePareto(d),
    timeline: opt.defectTimeline(d), exec: opt.executionTimeline(d), hist: opt.durationHistogram(d), impact: opt.impactSankey(d),
  } : null), [d]);

  if (!wb.baselineId) return <p className="note pt-20">先建立基线。</p>;
  if (q.error) return <p className="pt-20 text-fail">{q.error}</p>;
  if (!d || !charts) return <div className="pt-16"><Loading label="正在汇总数据、生成报告" /></div>;

  const snap = d.baseline.snapshot;
  const items4: { cat: keyof typeof CAT; list: { id: string; review: { status: string }; refines: string[] }[] }[] = (["domains", "decision_tables", "state_machines", "variables"] as const).map((cat) => ({ cat, list: snap[cat] as never }));
  const counts = d.run?.counts;
  const ran = counts ? counts.PASS + counts.FAIL + counts.ERROR + counts.BLOCKED + counts.INCONCLUSIVE : 0;
  const methodRows = opt.methodColumns(d).map((m) => {
    const cs = d.cases.filter((c) => methodLabel(c) === m);
    const ex = d.executions.filter((e) => cs.some((c) => c.test_case.id === e.case_id));
    return { m, n: cs.length, ran: ex.length, pass: ex.filter((e) => verdictOf(e) === "PASS").length };
  }).filter((r) => r.n);
  const warn = items.filter((f) => f.level === "warning");

  const hasImpact = !!(d.impact && !d.impact.identical);
  const toc = ["概况", "测试对象与约束", "测试设计", "执行结果", "缺陷", "追溯与覆盖", ...(hasImpact ? ["变更影响"] : []), "解读", "可复现信息"];
  const no = (title: string) => toc.indexOf(title) + 1;
  const H = ({ children, en }: { children: string; en: string }) => (
    <h2 id={`s${no(children)}`} className="mt-12 flex items-baseline gap-3 border-b-2 border-ink pb-2 font-display text-2xl font-black break-after-avoid"><span className="text-signal">{no(children)}</span>{children}<span className="eyebrow ml-auto">{en}</span></h2>
  );

  function downloadHtml() {
    if (!root.current) return;
    const css = [...document.styleSheets].map((s) => { try { return [...s.cssRules].map((r) => r.cssText).join("\n"); } catch { return ""; } }).join("\n");
    const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${d!.baseline.id} 测试报告</title><style>${css}</style></head><body class="bg-white">${root.current.outerHTML}</body></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${d!.baseline.id}${d!.run ? `-${d!.run.id.slice(0, 8)}` : ""}-测试报告.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  return (
    <div className="pb-20">
      <div className="sticky top-[116px] z-20 -mx-8 mb-6 flex flex-wrap items-center gap-3 border-b border-line bg-paper/95 px-8 py-3 backdrop-blur print:hidden">
        <Link to="/analysis" className="text-sm text-muted hover:text-ink">返回分析</Link>
        <span className="note text-sm">报告按当前数据即时生成；在下方可让大模型补一段综述，再打印或下载。</span>
        <Button className="ml-auto" onClick={downloadHtml}>下载 HTML</Button>
        <Button tone="primary" onClick={() => window.print()}>打印 / 另存为 PDF</Button>
      </div>

      <article ref={root} className="report mx-auto max-w-[960px] rounded-[28px] bg-white px-14 py-12 shadow-[0_30px_80px_-40px_rgba(30,34,72,0.35)] print:max-w-none print:rounded-none print:p-0 print:shadow-none">
        {/* 封面 */}
        <header className="border-b-4 border-double border-ink pb-8">
          <p className="eyebrow">VeriLoop · requirement-driven black-box test report</p>
          <h1 className="mt-3 font-display text-5xl font-black tracking-tight">{d.baseline.id} 测试报告</h1>
          <p className="note mt-3 text-lg">基于需求基线 {d.baseline.id}{d.run ? `，运行 ${d.run.id.slice(0, 8)}` : "（尚无运行，仅含设计部分）"}。</p>
          <dl className="mt-6 grid grid-cols-2 gap-x-10 gap-y-2 text-sm md:grid-cols-3">
            <div><dt className="text-muted">模型</dt><dd className="code">{d.modelId.slice(0, 8)}</dd></div>
            <div><dt className="text-muted">基线内容哈希</dt><dd className="code">{d.baseline.content_hash.slice(0, 16)}</dd></div>
            <div><dt className="text-muted">批准人</dt><dd>{d.baseline.approved_by}</dd></div>
            <div><dt className="text-muted">运行开始</dt><dd>{fmt(d.run?.started_at)}</dd></div>
            <div><dt className="text-muted">被测系统</dt><dd className="code">{d.run?.target ?? "—"}</dd></div>
            <div><dt className="text-muted">编制</dt><dd>{wb.operator || "—"} · {fmt(d.loadedAt)}</dd></div>
          </dl>
          <nav className="mt-8 columns-2 text-sm print:columns-3">
            {toc.map((t, i) => <a key={t} href={`#s${i + 1}`} className="block py-0.5 hover:text-signal"><span className="num mr-2 text-signal">{i + 1}</span>{t}</a>)}
          </nav>
        </header>

        <H en="summary">概况</H>
        <div className="mt-5 grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            ["需求", snap.requirements.length, `设计覆盖 ${d.designMetrics.requirement_coverage.design.covered}/${d.designMetrics.requirement_coverage.design.total}`],
            ["用例", d.cases.length, `其中自定义方法 ${d.cases.filter((c) => customOf(c)).length}`],
            ["通过", counts ? `${counts.PASS}/${ran}` : "—", counts && ran ? `通过率 ${((counts.PASS / ran) * 100).toFixed(1)}%` : "尚未执行"],
            ["未关闭缺陷", d.metrics.defects.open, `累计 ${d.defects.length} 个`],
          ].map(([k, v, s]) => (
            <div key={k as string} className="rounded-2xl border border-line p-4">
              <div className="text-sm text-ink2">{k}</div>
              <div className="num text-4xl">{v}</div>
              <div className="note text-xs">{s}</div>
            </div>
          ))}
        </div>
        {warn.length > 0 && (
          <div className="mt-5 rounded-2xl bg-fail/[0.06] p-4">
            <p className="mb-2 font-medium">需要关注</p>
            <ul className="space-y-1 text-sm">{warn.map((f) => <li key={f.code}><span className="code mr-2 text-xs" style={{ color: LEVEL_HEX.warning }}>{f.code}</span>{f.statement}</li>)}</ul>
          </div>
        )}

        <H en="object & constraints">测试对象与约束</H>
        <p className="mt-4 leading-relaxed">本基线包含 {snap.requirements.length} 条需求，由 {snap.domains.length} 个字段域、{snap.decision_tables.length} 张判定表、{snap.state_machines.length} 个状态机细化，共定义 {snap.outcomes.length} 种预期结果。约束条目在冻结前均经人工评审。</p>
        <table className="mt-4 w-full text-sm">
          <thead><tr className="border-b-2 border-ink/70 text-left"><th className="py-1.5">类别</th><th className="pr-8 text-right">条目</th><th className="pr-8 text-right">已通过评审</th><th>细化的需求</th></tr></thead>
          <tbody>{items4.map(({ cat, list }) => (
            <tr key={cat} className="border-b border-line"><td className="py-1.5">{CAT[cat]}</td><td className="num pr-8 text-right">{list.length}</td><td className="num pr-8 text-right">{list.filter((x) => x.review.status === "approved").length}</td><td className="code text-[11px] text-ink2">{[...new Set(list.flatMap((x) => x.refines))].length} 条</td></tr>
          ))}</tbody>
        </table>
        {items4.flatMap((x) => x.list).some((x) => x.review.status !== "approved") && <p className="mt-2 text-sm text-warn">有未通过评审的条目：{items4.flatMap((x) => x.list).filter((x) => x.review.status !== "approved").map((x) => `${x.id}（${REVIEW[x.review.status]}）`).join("、")}</p>}

        <H en="test design">测试设计</H>
        <div className="mt-4 grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <table className="w-full self-start text-sm">
            <thead><tr className="border-b-2 border-ink/70 text-left"><th className="py-1.5">方法</th><th className="text-right">用例</th><th className="text-right">本次执行</th><th className="text-right">通过</th></tr></thead>
            <tbody>{methodRows.map((r) => <tr key={r.m} className="border-b border-line"><td className="code py-1.5">{r.m}</td><td className="num text-right">{r.n}</td><td className="num text-right">{r.ran}</td><td className="num text-right">{r.pass}</td></tr>)}</tbody>
          </table>
          <EChart option={charts.sunburst} height={300} renderer="svg" />
        </div>
        <h3 className="mt-6 font-display text-lg font-bold">方法学覆盖（SPEC-008）</h3>
        <table className="mt-2 w-full text-sm">
          <thead><tr className="border-b-2 border-ink/70 text-left"><th className="py-1.5">覆盖项</th><th>方法</th><th className="text-right">设计</th><th className="text-right">执行</th><th>口径</th></tr></thead>
          <tbody>{d.metrics.method_coverage.map((m) => (
            <tr key={m.key} className="border-b border-line align-top"><td className="py-1.5">{m.item}</td><td className="code">{m.method}</td><td className="num text-right">{m.design.covered}/{m.design.total}</td><td className="num text-right">{m.execution ? `${m.execution.covered}/${m.execution.total}` : "—"}</td><td className="note text-xs">{m.design.definition}</td></tr>
          ))}</tbody>
        </table>
        {d.methods.length > 0 && (
          <>
            <h3 className="mt-6 font-display text-lg font-bold">自定义推导方法</h3>
            <table className="mt-2 w-full text-sm">
              <thead><tr className="border-b-2 border-ink/70 text-left"><th className="py-1.5">标识</th><th>名称</th><th>策略</th><th>准入</th><th className="text-right">本基线用例</th></tr></thead>
              <tbody>{d.methods.map((m) => <tr key={m.key} className="border-b border-line"><td className="code py-1.5">{m.key}</td><td>{m.definition.name}</td><td className="code text-xs">{m.definition.strategy} {JSON.stringify(m.definition.params ?? {})}</td><td>{m.admission.checks.filter((c) => c.passed).length}/{m.admission.checks.length} 项通过</td><td className="num text-right">{m.applied[d.baseline.id] ?? "未应用"}</td></tr>)}</tbody>
            </table>
          </>
        )}

        <H en="execution">执行结果</H>
        {d.run && counts ? (
          <>
            <p className="mt-4 leading-relaxed">运行 <span className="code">{d.run.id}</span> 由{d.run.executor === "script" ? "已批准的接口脚本" : "内置适配器"}执行，开始于 {fmt(d.run.started_at)}，结束于 {fmt(d.run.finished_at)}；选中 {d.run.selected_case_ids.length} 条用例，人工修正 {d.run.corrected_count} 条。</p>
            <table className="mt-3 w-full text-sm">
              <thead><tr className="border-b-2 border-ink/70 text-left">{opt.VERDICTS.map((v) => <th key={v} className="py-1.5 text-right">{opt.VERDICT_CN[v]}</th>)}</tr></thead>
              <tbody><tr>{opt.VERDICTS.map((v) => <td key={v} className="num py-1.5 text-right text-xl">{counts[v]}</td>)}</tr></tbody>
            </table>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <figure><EChart option={charts.trend} height={260} renderer="svg" /><figcaption className="note text-center text-xs">图 {no("执行结果")}-1 本基线各次运行的结论</figcaption></figure>
              <figure>{d.executions.some((e) => verdictOf(e) !== "PASS") ? <EChart option={charts.pareto} height={260} renderer="svg" /> : <p className="note pt-20 text-center">本次没有未通过用例</p>}<figcaption className="note text-center text-xs">图 {no("执行结果")}-2 未通过用例按约束的帕累托</figcaption></figure>
              <figure><EChart option={charts.exec} height={220} renderer="svg" /><figcaption className="note text-center text-xs">图 {no("执行结果")}-3 执行时间线</figcaption></figure>
              <figure><EChart option={charts.hist} height={220} renderer="svg" /><figcaption className="note text-center text-xs">图 {no("执行结果")}-4 执行耗时分布</figcaption></figure>
            </div>
          </>
        ) : <p className="note mt-4">本基线尚未执行。</p>}

        <H en="defects">缺陷</H>
        {d.defects.length ? (
          <>
            <table className="mt-4 w-full text-sm">
              <thead><tr className="border-b-2 border-ink/70 text-left"><th className="py-1.5">编号</th><th>用例</th><th>状态</th><th>描述</th><th>发现</th><th>结束</th></tr></thead>
              <tbody>{d.defects.map((x) => <tr key={x.id} className="border-b border-line align-top"><td className="code py-1.5 text-xs">{x.id.slice(0, 8)}</td><td className="code text-xs">{x.case_id}</td><td>{x.status}</td><td className="text-ink2">{x.description ?? "—"}{x.reason ? `（${x.reason}）` : ""}</td><td className="text-xs">{fmt(x.created_at)}</td><td className="text-xs">{fmt(x.closed_at)}</td></tr>)}</tbody>
            </table>
            <figure className="mt-4"><EChart option={charts.timeline} height={220} renderer="svg" /><figcaption className="note text-center text-xs">图 {no("缺陷")}-1 缺陷累计发现与关闭</figcaption></figure>
          </>
        ) : <p className="note mt-4">本基线没有缺陷。</p>}

        <H en="traceability & coverage">追溯与覆盖</H>
        <div className="mt-4"><TraceMatrix d={d} dense /></div>
        <figure className="mt-6 break-inside-avoid"><EChart option={charts.matrix} height={Math.max(420, snap.requirements.length * 20 + 100)} renderer="svg" /><figcaption className="note text-center text-xs">图 {no("追溯与覆盖")}-1 需求 × 方法覆盖热力矩阵</figcaption></figure>
        <p className="mt-3 text-sm">覆盖缺口：没有约束的需求 {d.gaps.requirements_without_constraints.length} 条，没有用例的约束 {d.gaps.constraints_without_cases.length} 个，没有执行的用例 {d.gaps.cases_without_executions.length} 条。</p>

        {d.impact && !d.impact.identical && (
          <>
            <H en="change impact">变更影响</H>
            <p className="mt-4 leading-relaxed">相对父基线 {d.impact.from_baseline}，共有 {d.impact.changes.length} 处变更（{d.impact.changes.map((c) => c.id).join("、")}），沿追溯链影响 {d.impact.suspicious_cases.length} 条用例，需回归 {d.impact.regression_case_ids.length} 条。</p>
            <figure className="mt-4"><EChart option={charts.impact} height={Math.max(240, d.impact.suspicious_cases.length * 16)} renderer="svg" /><figcaption className="note text-center text-xs">图 {no("变更影响")}-1 变更 → 约束 → 用例</figcaption></figure>
          </>
        )}

        <H en="interpretation">解读</H>
        <p className="note mt-3 text-sm">以下结论由规则从本报告的数据算出，每条附依据与原理。</p>
        <div className="mt-4"><FindingsList items={items} compact /></div>
        <div className="mt-6"><LlmSummary data={d} items={items} value={summary} onChange={setSummary} /></div>

        <H en="reproducibility">可复现信息</H>
        <dl className="mt-4 grid grid-cols-[10rem_1fr] gap-y-1.5 text-sm">
          <dt className="text-muted">模型编号</dt><dd className="code">{d.modelId}</dd>
          <dt className="text-muted">基线</dt><dd className="code">{d.baseline.id} · 父基线 {d.baseline.parent ?? "无"} · 变更请求 {d.baseline.change_request ?? "无"}</dd>
          <dt className="text-muted">基线内容哈希</dt><dd className="code break-all">{d.baseline.content_hash}</dd>
          <dt className="text-muted">运行</dt><dd className="code">{d.run?.id ?? "—"} · {d.run?.mode ?? ""} · {d.run?.executor ?? ""}</dd>
          <dt className="text-muted">后端版本</dt><dd className="code">{health?.version ?? "未知"}</dd>
          <dt className="text-muted">数据读取时间</dt><dd>{fmt(d.loadedAt)}</dd>
          <dt className="text-muted">口径</dt><dd className="note">度量按 SPEC-008；结论分类按 SPEC-003；自定义方法按 SPEC-010。重新读取同一基线与运行即可复现本报告的全部数字。</dd>
        </dl>
      </article>
    </div>
  );
}
