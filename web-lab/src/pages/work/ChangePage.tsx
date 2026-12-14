import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHead } from "../../App";
import { Badge, Button, Dialog, Empty, Field, inputCls, Section } from "../../components/ui";
import { createChangeRequest, getBaselineDiff, listChangeRequests, listRequirements } from "../../api/models";
import { getBaselineImpact } from "../../api/trace";
import { startRun } from "../../api/runs";
import { useLoad, useWorkbench } from "../../lib/workbench";
import { STEPS } from "../../lib/useStats";
import { DEFECT_HEX, ErrorNote, fmtTime, Loading, useAction } from "./shared";

const CHANGE_HEX: Record<string, string> = { added: "#1F9D5C", removed: "#E2486F", modified: "#D99A0B" };
const CHANGE_TEXT: Record<string, string> = { added: "新增", removed: "删除", modified: "修改" };

export function ChangePage() {
  const wb = useWorkbench();
  const modelId = wb.model?.id ?? null;
  const crs = useLoad(modelId ? () => listChangeRequests(modelId) : null, [modelId]);
  const ids = wb.baselines.map((b) => b.id);
  const [pick, setPick] = useState<{ from: string; to: string } | null>(null);
  // 默认比较最近两条基线；基线列表晚于首次渲染到达，所以不在 useState 初值里取
  const from = pick?.from ?? ids.at(-2) ?? "";
  const to = pick?.to ?? ids.at(-1) ?? "";
  const setFrom = (v: string) => setPick({ from: v, to });
  const setTo = (v: string) => setPick({ from, to: v });
  const ready = from && to && from !== to;
  const diff = useLoad(ready ? () => getBaselineDiff(from, to) : null, [from, to]);
  const impact = useLoad(ready ? () => getBaselineImpact(to, { against: from }) : null, [from, to]);
  const [creating, setCreating] = useState(false);
  const { busy, run } = useAction();
  const nav = useNavigate();

  return (
    <>
      <PageHead no="07" title="变更回归" en="Change & regress" hex={STEPS[6].hex} lead="需求变了，先提变更请求，修订需求与约束，再冻结新基线。新旧基线求差后，系统沿追溯链找出受影响的用例，只回归这些用例，然后回到第 04 步。" />

      <Section title="变更请求" en="change requests" actions={<Button tone="primary" className="!py-1" disabled={!modelId} onClick={() => setCreating(true)}>提变更请求</Button>}>
        <ErrorNote error={crs.error} />
        {(crs.data ?? []).length === 0 ? <Empty>还没有变更请求。</Empty> : (
          <ul className="divide-y divide-line">
            {crs.data!.slice().reverse().map((c) => (
              <li key={c.id} className="grid grid-cols-[9rem_1fr_auto] gap-4 py-3">
                <span className="code pt-0.5">{c.id}</span>
                <div>
                  <p className="text-ink">{c.problem ?? <span className="note">历史基线自带的变更说明</span>}</p>
                  {c.change && <p className="mt-1 text-sm text-ink2">改为：{c.change}</p>}
                  <div className="mt-1 flex flex-wrap gap-1.5">{c.affected.map((a) => <span key={a} className="code text-xs text-kreq">{a}</span>)}</div>
                </div>
                <div className="text-right text-xs text-muted">
                  {c.to_baseline ? <Badge hex="#1F9D5C">已进入 {c.to_baseline}</Badge> : <Badge hex="#D99A0B">进行中</Badge>}
                  <div className="mt-1">{c.from_baseline ? `基于 ${c.from_baseline}` : ""}</div>
                  <div>{fmtTime(c.created_at)}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <div className="mt-6">
        <Section
          title="基线差异与影响"
          en="diff & impact"
          actions={
            <div className="flex items-center gap-2 text-sm">
              <select className={`${inputCls} !w-auto !py-1.5 font-mono`} value={from} onChange={(e) => setFrom(e.target.value)} aria-label="旧基线">{ids.map((i) => <option key={i}>{i}</option>)}</select>
              <span className="text-muted">到</span>
              <select className={`${inputCls} !w-auto !py-1.5 font-mono`} value={to} onChange={(e) => setTo(e.target.value)} aria-label="新基线">{ids.map((i) => <option key={i}>{i}</option>)}</select>
            </div>
          }
        >
          {ids.length < 2 ? <Empty>至少要有两条基线才能比较。</Empty> : !ready ? <Empty>请选择两条不同的基线。</Empty> : (
            <div className="space-y-6">
              <ErrorNote error={diff.error ?? impact.error} />
              {diff.data && (
                <div className="grid gap-3 md:grid-cols-4">
                  {(["added", "removed", "modified"] as const).map((k) => (
                    <div key={k} className="rounded-xl border border-line p-4">
                      <div className="text-sm text-ink2">{CHANGE_TEXT[k]}</div>
                      <div className="num text-3xl" style={{ color: CHANGE_HEX[k] }}>{diff.data![k].length}</div>
                      <div className="mt-1 flex flex-wrap gap-1">{diff.data![k].map((x) => <span key={x} className="code text-[11px] text-ink2">{x}</span>)}</div>
                    </div>
                  ))}
                  <div className="rounded-xl border border-line p-4">
                    <div className="text-sm text-ink2">仅评审状态变化</div>
                    <div className="num text-3xl text-kcon">{diff.data.review_changed.length}</div>
                  </div>
                </div>
              )}
              {impact.loading && !impact.data ? <Loading label="正在沿追溯链分析" /> : impact.data && (
                impact.data.identical ? <Empty>两条基线内容完全一致，无需回归。</Empty> : (
                  <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                    <div>
                      <h3 className="mb-2 font-display text-lg font-bold">受影响的用例 <span className="num text-xl text-kdef">{impact.data.suspicious_cases.length}</span></h3>
                      {!impact.data.old_baseline_derived && <p className="note mb-2 text-sm">旧基线没有推导过用例，影响范围只算到约束。</p>}
                      <ul className="max-h-[50vh] space-y-1.5 overflow-y-auto pr-1 text-sm">
                        {impact.data.suspicious_cases.map((s) => (
                          <li key={s.id} className="rounded-lg bg-ink/[0.03] px-3 py-2">
                            <div className="flex items-center gap-2"><span className="code text-kcase">{s.id}</span><Badge hex={s.status === "affected" ? "#D99A0B" : "#8A8FB0"}>{s.status === "affected" ? "需回归" : "已失效"}</Badge></div>
                            <div className="mt-1 text-xs text-muted">{s.path.join("  →  ")}</div>
                          </li>
                        ))}
                      </ul>
                      {impact.data.truncated && <p className="note mt-2 text-xs">结果超出深度上限，已截断。</p>}
                    </div>
                    <div className="space-y-5">
                      <div>
                        <h3 className="mb-2 font-display text-lg font-bold">变更条目</h3>
                        <ul className="space-y-1 text-sm">{impact.data.changes.map((c) => <li key={c.id} className="flex gap-2"><Badge hex={CHANGE_HEX[c.change]}>{CHANGE_TEXT[c.change]}</Badge><span className="code">{c.id}</span><span className="text-xs text-muted">{c.group}</span></li>)}</ul>
                      </div>
                      {impact.data.defects.length > 0 && (
                        <div>
                          <h3 className="mb-2 font-display text-lg font-bold">相关缺陷</h3>
                          <div className="flex flex-wrap gap-1.5">{impact.data.defects.map((d) => <Badge key={d} hex={DEFECT_HEX[impact.data!.defect_status[d]] ?? "#999"}>{d.slice(0, 8)} {impact.data!.defect_status[d]}</Badge>)}</div>
                        </div>
                      )}
                      <div className="rounded-2xl border border-line bg-paper/60 p-4">
                        <div className="text-sm">在 <span className="code">{to}</span> 上回归 <span className="num text-2xl text-signal">{impact.data.regression_case_ids.length}</span> 条用例</div>
                        <p className="note mt-1 text-xs">需要新基线已推导用例。</p>
                        <Button tone="primary" className="mt-3" busy={busy === "reg"} disabled={impact.data.regression_case_ids.length === 0} onClick={async () => { const r = await run("reg", () => startRun(to, impact.data!.regression_case_ids), (x) => `回归运行完成：通过 ${x.counts.PASS}，失败 ${x.counts.FAIL}`, { needOperator: false }); if (r) { wb.setBaselineId(to); nav("/w/runs"); } }}>发起回归运行</Button>
                      </div>
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </Section>
      </div>

      {modelId && <CreateCr open={creating} modelId={modelId} onClose={() => setCreating(false)} />}
    </>
  );
}

function CreateCr({ open, modelId, onClose }: { open: boolean; modelId: string; onClose: () => void }) {
  const wb = useWorkbench();
  const reqs = useLoad(open ? () => listRequirements(modelId) : null, [open, modelId]);
  const [problem, setProblem] = useState("");
  const [change, setChange] = useState("");
  const [affected, setAffected] = useState<string[]>([]);
  const { busy, run } = useAction();
  const latest = wb.baselines.at(-1)?.id ?? null;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      wide
      title="提变更请求"
      en="change request"
      footer={<><Button onClick={onClose}>取消</Button><Button tone="primary" busy={busy === "cr"} disabled={!problem.trim() || !change.trim() || affected.length === 0} onClick={async () => { if (await run("cr", () => createChangeRequest(modelId, { problem: problem.trim(), change: change.trim(), affected, from_baseline: latest }), (c) => `变更请求 ${c.id} 已提交`, { needOperator: false })) { setProblem(""); setChange(""); setAffected([]); onClose(); } }}>提交</Button></>}
    >
      <Field label="问题" hint="现在的需求哪里不对"><textarea className={`${inputCls} min-h-[4.5rem]`} value={problem} onChange={(e) => setProblem(e.target.value)} /></Field>
      <Field label="变更内容" hint="打算怎么改"><textarea className={`${inputCls} min-h-[4.5rem]`} value={change} onChange={(e) => setChange(e.target.value)} /></Field>
      <Field label={`受影响的需求（已选 ${affected.length}）`}>
        <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
          {(reqs.data ?? []).map((r) => {
            const on = affected.includes(r.id);
            return <button key={r.id} type="button" title={r.text} onClick={() => setAffected(on ? affected.filter((x) => x !== r.id) : [...affected, r.id])} className={`code rounded-full px-2.5 py-1 text-xs transition ${on ? "bg-kreq text-white" : "bg-ink/[0.05] text-ink2 hover:bg-ink/10"}`}>{r.id}</button>;
          })}
        </div>
      </Field>
      <p className="note text-sm">基于 {latest ?? "（无基线）"}。提交后到「01 需求」修订原文、「02–03」修改约束，再冻结新基线并关联这个请求。</p>
    </Dialog>
  );
}
