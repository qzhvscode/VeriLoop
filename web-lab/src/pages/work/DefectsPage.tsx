import { useState } from "react";
import { Link } from "react-router-dom";
import { PageHead } from "../../App";
import { Badge, Button, Dialog, Empty, Field, inputCls, Section } from "../../components/ui";
import { confirmDefect, listDefects, type Defect } from "../../api/defects";
import { getBaselineCoverageGaps } from "../../api/trace";
import { useLoad, useWorkbench } from "../../lib/workbench";
import { STEPS } from "../../lib/useStats";
import { DEFECT_HEX, ErrorNote, fmtTime, Loading, Stat, Tabs, useAction } from "./shared";

const STATUSES = ["待确认", "已确认", "已撤销", "已关闭"] as const;

export function DefectsPage() {
  const wb = useWorkbench();
  const bid = wb.baselineId;
  const [scope, setScope] = useState<"baseline" | "all">("baseline");
  const [status, setStatus] = useState("all");
  const defects = useLoad(() => listDefects(scope === "baseline" && bid ? { baseline_id: bid } : undefined), [scope, bid]);
  const gaps = useLoad(bid ? () => getBaselineCoverageGaps(bid) : null, [bid]);
  const [confirming, setConfirming] = useState<Defect | null>(null);

  const list = defects.data ?? [];
  const count = (s: string) => list.filter((d) => d.status === s).length;
  const shown = list.filter((d) => status === "all" || d.status === status);

  return (
    <>
      <PageHead no="06" title="缺陷与覆盖" en="Defects & gaps" hex={STEPS[5].hex} lead="只有失败的执行才会生成缺陷。缺陷先是待确认，由人写下描述后确认；结论被修正掉的缺陷自动撤销，回归通过后自动关闭。" />

      <div className="mb-6 grid gap-4 md:grid-cols-4">
        {STATUSES.map((s) => <Stat key={s} label={s} value={count(s)} hex={DEFECT_HEX[s]} />)}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
        <Section
          title="缺陷"
          en="defects"
          actions={
            <>
              <Tabs value={scope} onChange={setScope} items={[{ key: "baseline", label: `基线 ${bid ?? ""}` }, { key: "all", label: "全部基线" }]} />
              <select className={`${inputCls} !w-auto !rounded-full !py-1.5`} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="状态">
                <option value="all">全部状态</option>
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </>
          }
        >
          <ErrorNote error={defects.error} />
          {defects.loading && !defects.data ? <Loading /> : shown.length === 0 ? <Empty>没有缺陷。执行中出现失败，或把结论修正为失败时会在这里出现。</Empty> : (
            <ul className="divide-y divide-line">
              {shown.map((d) => (
                <li key={d.id} className="grid grid-cols-[1fr_auto] gap-3 py-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="code text-kdef">{d.id.slice(0, 8)}</span>
                      <span className="text-muted">用例</span><span className="code text-kcase">{d.case_id}</span>
                      <span className="text-muted">基线</span><span className="code">{d.baseline_id}</span>
                      <span className="text-muted">运行</span><span className="code">{d.run_id.slice(0, 8)}</span>
                    </div>
                    <p className="mt-1.5 text-ink">{d.description ?? <span className="note">尚无描述</span>}</p>
                    <p className="mt-1 text-xs text-muted">创建 {fmtTime(d.created_at)}{d.confirmed_at ? ` · 确认 ${fmtTime(d.confirmed_at)}` : ""}{d.closed_at ? ` · 结束 ${fmtTime(d.closed_at)}` : ""}{d.reason ? ` · ${d.reason}` : ""}</p>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <Badge hex={DEFECT_HEX[d.status]}>{d.status}</Badge>
                    <Link to={`/trace?node=${encodeURIComponent(d.id)}`} onClick={() => wb.setBaselineId(d.baseline_id)} className="rounded-full border border-ink/15 px-3 py-1 text-xs hover:border-ink/40">追溯</Link>
                    {d.status === "待确认" && <Button className="!px-3 !py-1 !text-xs" tone="primary" onClick={() => setConfirming(d)}>确认</Button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="覆盖缺口" en="coverage gaps">
          <ErrorNote error={gaps.error} />
          {!bid ? <Empty>没有基线。</Empty> : gaps.loading && !gaps.data ? <Loading /> : gaps.data && (
            <div className="space-y-5">
              <Gap title="没有约束的需求" hex={STEPS[0].hex} ids={gaps.data.requirements_without_constraints} hint="回到 02–03 补约束" to="/w/constraints" />
              <Gap title="没有用例的约束" hex={STEPS[1].hex} ids={gaps.data.constraints_without_cases} hint="检查是否已推导" to="/w/cases" />
              <Gap title="没有执行的用例" hex={STEPS[3].hex} ids={gaps.data.cases_without_executions} hint="发起一次运行" to="/w/runs" />
            </div>
          )}
        </Section>
      </div>

      <ConfirmDialog defect={confirming} onClose={() => setConfirming(null)} />
    </>
  );
}

function Gap({ title, hex, ids, hint, to }: { title: string; hex: string; ids: string[]; hint: string; to: string }) {
  const [all, setAll] = useState(false);
  return (
    <div>
      <div className="flex items-baseline gap-2">
        <span className="font-medium">{title}</span>
        <span className="num text-2xl" style={{ color: ids.length ? hex : "#1F9D5C" }}>{ids.length}</span>
        {ids.length > 0 && <Link to={to} className="ml-auto text-xs text-signal hover:underline">{hint}</Link>}
      </div>
      {ids.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {(all ? ids : ids.slice(0, 12)).map((id) => <span key={id} className="code rounded-md bg-ink/[0.04] px-1.5 py-0.5 text-xs">{id}</span>)}
          {ids.length > 12 && <button type="button" className="text-xs text-muted hover:text-ink" onClick={() => setAll(!all)}>{all ? "收起" : `还有 ${ids.length - 12} 个`}</button>}
        </div>
      )}
    </div>
  );
}

function ConfirmDialog({ defect, onClose }: { defect: Defect | null; onClose: () => void }) {
  const [text, setText] = useState("");
  const { busy, run } = useAction();
  return (
    <Dialog
      open={!!defect}
      onClose={onClose}
      title="确认缺陷"
      en="confirm defect"
      footer={<><Button onClick={onClose}>取消</Button><Button tone="primary" busy={busy === "cf"} disabled={!text.trim()} onClick={async () => { if (defect && (await run("cf", () => confirmDefect(defect.id, { description: text.trim() }), "缺陷已确认"))) { setText(""); onClose(); } }}>确认</Button></>}
    >
      <p className="text-sm text-ink2">用例 <span className="code text-kcase">{defect?.case_id}</span> 在运行 <span className="code">{defect?.run_id.slice(0, 8)}</span> 中失败。</p>
      <Field label="缺陷描述" hint="写清楚现象与期望的差异"><textarea className={`${inputCls} min-h-[7rem]`} value={text} onChange={(e) => setText(e.target.value)} /></Field>
    </Dialog>
  );
}
