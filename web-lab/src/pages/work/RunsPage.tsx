import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { PageHead } from "../../App";
import { Badge, Button, Dialog, Empty, Field, inputCls, JsonBlock, Section } from "../../components/ui";
import { getTestCases } from "../../api/cases";
import { correctExecutionVerdict } from "../../api/defects";
import { getRunExecutions, listBaselineRuns, startRun, type CorrectableVerdict, type ExecutionRecord, type TestRun } from "../../api/runs";
import { useLoad, useWorkbench } from "../../lib/workbench";
import { STEPS } from "../../lib/useStats";
import { DEFECT_HEX, ErrorNote, fmtTime, Loading, Tabs, useAction, VERDICT_CN, VERDICT_HEX } from "./shared";

const ORDER = ["PASS", "FAIL", "ERROR", "BLOCKED", "INCONCLUSIVE", "SKIPPED"] as const;
const CORRECTABLE: CorrectableVerdict[] = ["PASS", "FAIL", "ERROR", "BLOCKED", "INCONCLUSIVE"];

export function RunsPage() {
  const wb = useWorkbench();
  const bid = wb.baselineId;
  const runs = useLoad(bid ? () => listBaselineRuns(bid) : null, [bid]);
  const [runId, setRunId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const list = (runs.data ?? []).slice().sort((a, b) => b.started_at.localeCompare(a.started_at));
  const current = list.find((r) => r.id === runId) ?? list[0] ?? null;

  if (!bid) return <><PageHead no="05" title="执行判定" en="Execute" hex={STEPS[4].hex} lead="先建立基线并推导用例。" /><Empty>还没有基线。</Empty></>;

  return (
    <>
      <PageHead no="05" title="执行判定" en="Execute & judge" hex={STEPS[4].hex} lead="对被测系统逐条执行用例：复位靶场、设定时钟、提交输入、比对响应，落到六类结论之一。自动结论可以人工修正，修正必须写明理由。" />
      <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <Section title="运行" en="runs" actions={<Button tone="primary" className="!py-1" onClick={() => setStarting(true)}>发起</Button>}>
          <ErrorNote error={runs.error} />
          {runs.loading && !runs.data ? <Loading /> : list.length === 0 ? <Empty>这条基线还没有运行。</Empty> : (
            <ul className="space-y-1.5">
              {list.map((r) => <RunItem key={r.id} run={r} active={current?.id === r.id} onClick={() => setRunId(r.id)} />)}
            </ul>
          )}
        </Section>
        {current ? <RunDetail key={current.id} run={current} /> : <Section title="运行详情" en="detail"><Empty>发起一次运行后，这里显示每条用例的执行证据与结论。</Empty></Section>}
      </div>
      <StartDialog open={starting} baselineId={bid} onClose={() => setStarting(false)} onStarted={(r) => setRunId(r.id)} />
    </>
  );
}

function RunItem({ run, active, onClick }: { run: TestRun; active: boolean; onClick: () => void }) {
  const total = ORDER.reduce((s, k) => s + (run.counts[k] ?? 0), 0) || 1;
  return (
    <li>
      <button type="button" onClick={onClick} className={`w-full rounded-xl px-3 py-2.5 text-left transition ${active ? "bg-kexe/10 ring-1 ring-kexe/40" : "hover:bg-ink/[0.03]"}`}>
        <div className="flex items-center gap-2 text-sm">
          <span className="code">{run.id.slice(0, 8)}</span>
          <span className="text-xs text-muted">{run.executor === "script" ? "脚本" : "适配器"}</span>
          <span className="ml-auto text-xs">{run.status === "finished" ? "已完成" : run.status === "running" ? "执行中" : "已中止"}</span>
        </div>
        <div className="mt-1 text-xs text-muted">{fmtTime(run.started_at)}</div>
        <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-line">
          {ORDER.map((k) => <span key={k} style={{ width: `${((run.counts[k] ?? 0) / total) * 100}%`, background: VERDICT_HEX[k] }} />)}
        </div>
      </button>
    </li>
  );
}

function RunDetail({ run }: { run: TestRun }) {
  const ex = useLoad(() => getRunExecutions(run.id), [run.id]);
  const [filter, setFilter] = useState("all");
  const [sel, setSel] = useState<string | null>(null);
  const list = ex.data ?? [];
  const verdictOf = (e: ExecutionRecord) => e.corrected_verdict ?? e.verdict ?? "pending";
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    list.forEach((e) => (c[verdictOf(e)] = (c[verdictOf(e)] ?? 0) + 1));
    return c;
  }, [list]);
  const shown = list.filter((e) => filter === "all" || verdictOf(e) === filter);
  const current = list.find((e) => e.id === sel) ?? null;

  return (
    <div className="space-y-6">
      <div className="card p-6">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 className="font-display text-2xl font-bold">运行 <span className="code">{run.id.slice(0, 8)}</span></h2>
          <span className="eyebrow">{run.target} · {run.mode}</span>
          <span className="ml-auto text-sm text-ink2">选中 {run.selected_case_ids.length} 条 · 已修正 {run.corrected_count} 条</span>
        </div>
        <div className="mt-5 grid grid-cols-3 gap-3 md:grid-cols-6">
          {ORDER.map((k) => (
            <div key={k} className="rounded-xl border border-line p-3">
              <div className="text-xs text-ink2">{VERDICT_CN[k]}</div>
              <div className="num text-3xl" style={{ color: VERDICT_HEX[k] }}>{run.counts[k] ?? 0}</div>
              <div className="code text-[10px] text-muted">{k}</div>
            </div>
          ))}
        </div>
        {run.skipped.length > 0 && <p className="note mt-3 text-sm">未执行 {run.skipped.length} 条，原因如：{run.skipped[0].reason}</p>}
      </div>

      <Section title="执行记录" en={`${list.length} executions`} actions={<Tabs value={filter} onChange={setFilter} items={[{ key: "all", label: "全部", count: list.length }, ...ORDER.filter((k) => counts[k]).map((k) => ({ key: k, label: VERDICT_CN[k], count: counts[k] }))]} />}>
        <ErrorNote error={ex.error} />
        {ex.loading && !ex.data ? <Loading /> : list.length === 0 ? <Empty>没有执行记录（可能全部跳过）。</Empty> : (
          <div className="grid gap-5 xl:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]">
            <ul className="max-h-[70vh] space-y-1 overflow-y-auto pr-1">
              {shown.map((e) => {
                const v = verdictOf(e);
                return (
                  <li key={e.id}>
                    <button type="button" onClick={() => setSel(e.id)} className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition ${sel === e.id ? "bg-kexe/10 ring-1 ring-kexe/40" : "hover:bg-ink/[0.03]"}`}>
                      <span className="code text-kcase">{e.case_id}</span>
                      {e.corrected_verdict && <span className="text-[10px] text-muted">已修正</span>}
                      {e.defects.length > 0 && <span className="text-[10px] text-kdef">缺陷 {e.defects.length}</span>}
                      <span className="ml-auto"><Badge hex={VERDICT_HEX[v] ?? "#999"}>{VERDICT_CN[v] ?? v}</Badge></span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {current ? <ExecutionDetail key={current.id} e={current} /> : <Empty>选一条执行，查看准备步骤、请求证据、逐项比对，并可修正结论。</Empty>}
          </div>
        )}
      </Section>
    </div>
  );
}

function ExecutionDetail({ e }: { e: ExecutionRecord }) {
  const [verdict, setVerdict] = useState<CorrectableVerdict>(e.corrected_verdict ?? e.verdict ?? "PASS");
  const [reason, setReason] = useState("");
  const { busy, run, operator } = useAction();
  const vd = e.verdict_detail;
  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-display text-xl font-bold text-kcase">{e.case_id}</span>
        {e.verdict && <Badge hex={VERDICT_HEX[e.verdict]}>自动 {VERDICT_CN[e.verdict]}</Badge>}
        {e.corrected_verdict && <Badge hex={VERDICT_HEX[e.corrected_verdict]}>修正为 {VERDICT_CN[e.corrected_verdict]}</Badge>}
        {e.defects.map((d) => <Badge key={d.id} hex={DEFECT_HEX[d.status]}>{d.id.slice(0, 8)} {d.status}</Badge>)}
        <Link to={`/trace?node=${encodeURIComponent(e.id)}`} className="ml-auto shrink-0 rounded-full border border-ink/15 px-3 py-1 text-xs hover:border-ink/40">追溯</Link>
      </div>
      {vd && <p className="rounded-xl bg-[#f3f2fa] px-4 py-3"><span className="code text-xs text-muted">{vd.reason}</span><br />{vd.message}</p>}
      {e.correction_reason && <p className="note">修正理由（{e.corrected_by}，{fmtTime(e.corrected_at)}）：{e.correction_reason}</p>}

      {e.prep && (
        <div>
          <div className="mb-1 text-xs text-muted">准备步骤 · {e.prep.status === "ready" ? "就绪" : "失败"}</div>
          <ol className="space-y-1">
            {e.prep.steps.map((s, i) => (
              <li key={i} className="flex gap-2"><span className={s.ok ? "text-pass" : "text-fail"}>{s.ok ? "通过" : "失败"}</span><span className="code">{s.name}</span><span className="truncate text-ink2">{s.detail}</span></li>
            ))}
          </ol>
          {e.prep.failure && <p className="mt-1 text-fail">{e.prep.failure.step}：{e.prep.failure.message}</p>}
        </div>
      )}

      {vd && vd.checks.length > 0 && (
        <div>
          <div className="mb-1 text-xs text-muted">逐项比对</div>
          <table className="w-full">
            <thead className="text-left text-xs text-muted"><tr><th className="py-1">项</th><th>期望</th><th>实际</th><th>结果</th></tr></thead>
            <tbody className="divide-y divide-line">
              {vd.checks.map((c, i) => (
                <tr key={i}>
                  <td className="code py-1.5">{c.kind === "assertion" ? c.target : c.kind}</td>
                  <td className="code">{c.op} {c.expected}</td>
                  <td className="code">{c.actual ?? "—"}</td>
                  <td className={c.result === "pass" ? "text-pass" : c.result === "fail" ? "text-fail" : "text-muted"}>{c.result === "pass" ? "一致" : c.result === "fail" ? "不一致" : "无法判断"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {e.actual && (
        <details>
          <summary className="cursor-pointer text-muted">请求与响应证据（{e.actual.evidence.length} 次调用，HTTP {e.actual.http_status ?? "—"}）</summary>
          <div className="mt-2"><JsonBlock value={e.actual.evidence} /></div>
        </details>
      )}

      <div className="rounded-2xl border border-line bg-paper/60 p-4">
        <div className="mb-2 font-medium">修正结论 <span className="note text-xs">署名 {operator || "（未填写）"}</span></div>
        <div className="flex flex-wrap gap-2">
          <select className={`${inputCls} !w-auto`} value={verdict} onChange={(ev) => setVerdict(ev.target.value as CorrectableVerdict)}>
            {CORRECTABLE.map((v) => <option key={v} value={v}>{VERDICT_CN[v]}（{v}）</option>)}
          </select>
          <input className={`${inputCls} !w-auto flex-1`} placeholder="修正理由（必填）" value={reason} onChange={(ev) => setReason(ev.target.value)} />
          <Button tone="primary" busy={busy === "fix"} disabled={!reason.trim()} onClick={() => run("fix", () => correctExecutionVerdict(e.id, { verdict, reason: reason.trim(), corrected_by: operator }), `${e.case_id} 已修正为${VERDICT_CN[verdict]}`).then((v) => v && setReason(""))}>提交修正</Button>
        </div>
        <p className="note mt-2 text-xs">修正为失败会生成待确认缺陷；从失败改为其他结论会撤销它产生的缺陷。</p>
      </div>
    </div>
  );
}

function StartDialog({ open, baselineId, onClose, onStarted }: { open: boolean; baselineId: string; onClose: () => void; onStarted: (r: TestRun) => void }) {
  const cases = useLoad(open ? () => getTestCases(baselineId) : null, [open, baselineId]);
  const [scope, setScope] = useState<"all" | "method" | "ids">("all");
  const [method, setMethod] = useState("ECP");
  const [ids, setIds] = useState("");
  const [executor, setExecutor] = useState<"adapter" | "script">("adapter");
  const { busy, run } = useAction();
  const all = cases.data ?? [];
  const picked = scope === "all" ? undefined : scope === "method" ? all.filter((c) => c.test_case.method === method).map((c) => c.test_case.id) : ids.split(/[\s,，]+/).filter(Boolean);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="发起测试运行"
      en="start run"
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button tone="primary" busy={busy === "start"} disabled={picked !== undefined && picked.length === 0} onClick={async () => { const r = await run("start", () => startRun(baselineId, picked, executor), (x) => `运行 ${x.id.slice(0, 8)} 完成：通过 ${x.counts.PASS}，失败 ${x.counts.FAIL}`, { needOperator: false }); if (r) { onStarted(r); onClose(); } }}>开始执行</Button>
        </>
      }
    >
      <p className="note text-sm">执行会访问被测系统 TrainLab（默认 127.0.0.1:8100），逐条复位后提交。耗时取决于用例数，126 条约需半分钟。</p>
      <Field label="范围">
        <div className="flex flex-wrap gap-2">
          <Tabs value={scope} onChange={setScope} items={[{ key: "all", label: `全部 ${all.length}` }, { key: "method", label: "按方法" }, { key: "ids", label: "指定用例" }]} />
        </div>
      </Field>
      {scope === "method" && (
        <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value)}>
          {["ECP", "BVA", "DT", "ST"].map((m) => <option key={m} value={m}>{m} · {all.filter((c) => c.test_case.method === m).length} 条</option>)}
        </select>
      )}
      {scope === "ids" && <textarea className={`${inputCls} min-h-[5rem] font-mono text-xs`} placeholder="用例编号，空格或逗号分隔" value={ids} onChange={(e) => setIds(e.target.value)} />}
      <Field label="执行器" hint="脚本执行器只跑已批准脚本的用例">
        <Tabs value={executor} onChange={setExecutor} items={[{ key: "adapter", label: "内置适配器" }, { key: "script", label: "已批准脚本" }]} />
      </Field>
      {picked && <p className="text-sm text-ink2">将执行 {picked.length} 条用例。</p>}
    </Dialog>
  );
}
