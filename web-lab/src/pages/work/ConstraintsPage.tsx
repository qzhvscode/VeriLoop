import { useMemo, useState } from "react";
import { PageHead } from "../../App";
import { Badge, Button, Dialog, Empty, Field, inputCls, JsonBlock, Section } from "../../components/ui";
import {
  createBaseline,
  createObservation,
  createOutcome,
  getModel,
  getModelItems,
  listChangeRequests,
  listDefinitionChanges,
  submitReview,
  updateConstraintItem,
  updateObservation,
  updateOutcome,
  validateModel,
  type ConstraintItemEntry,
  type Observation,
  type Outcome,
  type ValidationResult,
} from "../../api/models";
import { useLoad, useWorkbench } from "../../lib/workbench";
import { STEPS } from "../../lib/useStats";
import { CATEGORY_TEXT, ErrorNote, fmtTime, Loading, REVIEW_HEX, REVIEW_TEXT, Stat, Tabs, useAction } from "./shared";

type Cat = "all" | ConstraintItemEntry["category"];
type View = "items" | "definitions";

export function ConstraintsPage() {
  const wb = useWorkbench();
  const modelId = wb.model?.id ?? null;
  const items = useLoad(modelId ? () => getModelItems(modelId) : null, [modelId]);
  const [cat, setCat] = useState<Cat>("all");
  const [review, setReview] = useState<string>("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [baselineOpen, setBaselineOpen] = useState(false);
  const [view, setView] = useState<View>("items");
  const { busy, run } = useAction();

  const list = items.data ?? [];
  const byReview = useMemo(() => {
    const c: Record<string, number> = { draft: 0, approved: 0, rejected: 0, needs_change: 0 };
    list.forEach((it) => (c[it.content.review.status] += 1));
    return c;
  }, [list]);
  const shown = list.filter((it) => (cat === "all" || it.category === cat) && (review === "all" || it.content.review.status === review));
  const current = list.find((it) => it.content.id === selected) ?? null;

  return (
    <>
      <PageHead no="02–03" title="约束与基线" en="Extract, review, freeze" hex={STEPS[1].hex} lead="约束条目把需求细化成可推导的值域、判定表与状态机。每一条都要人评审；全部通过后校验模型，再冻结成只读基线。" />

      <div className="mb-6 grid gap-4 md:grid-cols-5">
        <Stat label="约束条目" value={list.length} hex={STEPS[1].hex} />
        <Stat label="已通过" value={byReview.approved} hex={REVIEW_HEX.approved} />
        <Stat label="草稿" value={byReview.draft} hex={REVIEW_HEX.draft} sub="等待评审" />
        <Stat label="需修改" value={byReview.needs_change} hex={REVIEW_HEX.needs_change} />
        <Stat label="已驳回" value={byReview.rejected} hex={REVIEW_HEX.rejected} />
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Tabs<View> value={view} onChange={setView} items={[{ key: "items", label: "约束条目", count: list.length }, { key: "definitions", label: "预期结果与观察量" }]} />
        <div className="ml-auto flex gap-2">
          <Button busy={busy === "validate"} disabled={!modelId} onClick={async () => { const v = await run("validate", () => validateModel(modelId!), (r) => (r.valid ? "模型校验通过" : `校验发现 ${r.errors.length} 个问题`), { needOperator: false }); if (v) setValidation(v); }}>校验模型</Button>
          <Button tone="primary" disabled={!modelId} onClick={() => setBaselineOpen(true)}>冻结为基线</Button>
        </div>
      </div>

      {validation && (
        <div className={`card mb-6 p-5 ${validation.valid ? "" : "!border-fail/40"}`}>
          <div className="flex items-center gap-3">
            <Badge hex={validation.valid ? "#1F9D5C" : "#E2486F"}>{validation.valid ? "校验通过" : `${validation.errors.length} 个问题`}</Badge>
            <span className="note text-sm">V1–V10 结构与引用检查</span>
            <button type="button" className="ml-auto text-sm text-muted hover:text-ink" onClick={() => setValidation(null)}>收起</button>
          </div>
          {validation.errors.length > 0 && (
            <ul className="mt-3 space-y-1.5 text-sm">
              {validation.errors.map((e, i) => (
                <li key={i} className="grid grid-cols-[3rem_14rem_1fr] gap-3"><span className="code text-fail">{e.rule}</span><span className="code truncate text-ink2">{e.path}</span><span>{e.message}</span></li>
              ))}
            </ul>
          )}
        </div>
      )}

      {view === "items" ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <Section title="条目" en="items">
            <div className="mb-3 flex flex-wrap gap-2">
              <Tabs<Cat> value={cat} onChange={setCat} items={[{ key: "all", label: "全部" }, ...(["domains", "decision_tables", "state_machines", "variables"] as const).map((k) => ({ key: k, label: CATEGORY_TEXT[k], count: list.filter((x) => x.category === k).length }))]} />
              <select className={`${inputCls} !w-auto !rounded-full !py-1.5`} value={review} onChange={(e) => setReview(e.target.value)} aria-label="评审状态">
                <option value="all">全部状态</option>
                {Object.entries(REVIEW_TEXT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <ErrorNote error={items.error} />
            {items.loading && !items.data ? <Loading /> : shown.length === 0 ? <Empty>没有条目。</Empty> : (
              <ul className="max-h-[70vh] space-y-1 overflow-y-auto pr-1">
                {shown.map((it) => (
                  <li key={it.content.id}>
                    <button type="button" onClick={() => setSelected(it.content.id)} className={`w-full rounded-xl px-3 py-2.5 text-left transition ${selected === it.content.id ? "bg-kcon/10 ring-1 ring-kcon/40" : "hover:bg-ink/[0.03]"}`}>
                      <div className="flex items-center gap-2">
                        <span className="code text-kcon">{it.content.id}</span>
                        <span className="text-xs text-muted">{CATEGORY_TEXT[it.category]}</span>
                        <span className="ml-auto"><Badge hex={REVIEW_HEX[it.content.review.status]}>{REVIEW_TEXT[it.content.review.status]}</Badge></span>
                      </div>
                      <p className="mt-1 line-clamp-1 text-sm text-ink2">{it.content.excerpt}</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          {current && modelId ? <ItemDetail key={current.content.id} modelId={modelId} item={current} /> : <Section title="详情" en="detail"><Empty>在左侧选一个约束条目，查看内容、评审或修改。</Empty></Section>}
        </div>
      ) : (
        modelId && <Definitions modelId={modelId} />
      )}

      {modelId && <BaselineDialog open={baselineOpen} modelId={modelId} onClose={() => setBaselineOpen(false)} />}
    </>
  );
}

function ItemDetail({ modelId, item }: { modelId: string; item: ConstraintItemEntry }) {
  const c = item.content;
  const [comment, setComment] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => JSON.stringify(c, null, 2));
  const { busy, run, operator } = useAction();

  const decide = (decision: "approved" | "rejected" | "needs_change") =>
    run(decision, () => submitReview(modelId, c.id, { decision, reviewer: operator, comment }), `${c.id} 已记为「${REVIEW_TEXT[decision]}」`).then((v) => v && setComment(""));

  return (
    <Section
      title={c.id}
      en={CATEGORY_TEXT[item.category]}
      actions={<Badge hex={REVIEW_HEX[c.review.status]}>{REVIEW_TEXT[c.review.status]}</Badge>}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2 text-sm">
          <span className="text-muted">细化需求</span>
          {c.refines.map((r) => <span key={r} className="code text-kreq">{r}</span>)}
          <span className="ml-4 text-muted">来源</span>
          <span>{c.origin.kind === "llm" ? `大模型 ${c.origin.model ?? ""}` : "人工"}</span>
        </div>
        <blockquote className="note border-l-4 border-kcon/50 pl-4 text-base leading-relaxed">{c.excerpt}</blockquote>
        {c.review.reviewer && (
          <p className="text-sm text-ink2">上次评审：{c.review.reviewer} · {fmtTime(c.review.at)}{c.review.comment ? ` ·「${c.review.comment}」` : ""}</p>
        )}

        {editing ? (
          <div className="space-y-3">
            <textarea className={`${inputCls} min-h-[22rem] font-mono text-xs`} value={draft} onChange={(e) => setDraft(e.target.value)} />
            <p className="note text-xs">保存时后端校验整份模型；通过后评审状态退回草稿，已冻结的基线不受影响。</p>
            <div className="flex justify-end gap-2">
              <Button onClick={() => { setEditing(false); setDraft(JSON.stringify(c, null, 2)); }}>取消</Button>
              <Button tone="primary" busy={busy === "save"} onClick={async () => { let parsed: unknown; try { parsed = JSON.parse(draft); } catch { return run("save", () => Promise.reject(new Error("JSON 格式不正确")), ""); } if (await run("save", () => updateConstraintItem(modelId, c.id, parsed as typeof c), `${c.id} 已保存，回到草稿`, { needOperator: false })) setEditing(false); }}>保存修改</Button>
            </div>
          </div>
        ) : (
          <>
            <ItemBody item={item} />
            <details className="text-sm"><summary className="cursor-pointer text-muted">完整 JSON</summary><div className="mt-2"><JsonBlock value={c} /></div></details>
          </>
        )}

        {!editing && (
          <div className="rounded-2xl border border-line bg-paper/60 p-4">
            <div className="mb-2 text-sm font-medium">评审意见 <span className="note text-xs">署名 {operator || "（未填写）"}</span></div>
            <textarea className={`${inputCls} min-h-[4.5rem]`} placeholder="可选：说明通过或需修改的理由" value={comment} onChange={(e) => setComment(e.target.value)} />
            <div className="mt-3 flex flex-wrap gap-2">
              <Button tone="primary" busy={busy === "approved"} onClick={() => decide("approved")}>通过</Button>
              <Button busy={busy === "needs_change"} onClick={() => decide("needs_change")}>需修改</Button>
              <Button tone="danger" busy={busy === "rejected"} onClick={() => decide("rejected")}>驳回</Button>
              <Button className="ml-auto" tone="soft" onClick={() => setEditing(true)}>编辑条目</Button>
            </div>
          </div>
        )}
      </div>
    </Section>
  );
}

/** 按类别把条目内容画成表，而不是只给 JSON */
function ItemBody({ item }: { item: ConstraintItemEntry }) {
  const c = item.content as unknown as Record<string, unknown>;
  if (item.category === "domains") {
    const parts = (c.partitions as { name: string; valid: boolean; interval?: { lower: unknown; upper: unknown; lower_closed: boolean; upper_closed: boolean } | null; members?: string[]; outcome?: string | null }[]) ?? [];
    return (
      <div>
        <p className="mb-2 text-sm">变量 <span className="code">{String(c.variable)}</span> 的划分</p>
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted"><tr><th className="py-1">划分</th><th>有效</th><th>区间 / 成员</th><th>结果</th></tr></thead>
          <tbody className="divide-y divide-line">
            {parts.map((p) => (
              <tr key={p.name}>
                <td className="py-1.5 font-medium">{p.name}</td>
                <td>{p.valid ? <span className="text-pass">有效</span> : <span className="text-fail">无效</span>}</td>
                <td className="code">{p.interval ? `${p.interval.lower_closed ? "[" : "("}${p.interval.lower ?? "-inf"}, ${p.interval.upper ?? "+inf"}${p.interval.upper_closed ? "]" : ")"}` : (p.members ?? []).join(", ")}</td>
                <td className="code text-ink2">{p.outcome ?? (p.valid ? String(c.on_valid ?? "") : String(c.on_invalid))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (item.category === "decision_tables") {
    const conds = (c.conditions as { id: string; text: string }[]) ?? [];
    const rules = (c.rules as { id: string; when: Record<string, string | string[]>; then: string[] }[]) ?? [];
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted"><tr><th className="py-1">规则</th>{conds.map((k) => <th key={k.id} title={k.text}>{k.id}</th>)}<th>动作</th></tr></thead>
          <tbody className="divide-y divide-line">
            {rules.map((r) => (
              <tr key={r.id}>
                <td className="code py-1.5">{r.id}</td>
                {conds.map((k) => <td key={k.id}>{[r.when[k.id] ?? "-"].flat().join("/")}</td>)}
                <td className="code text-ink2">{r.then.join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (item.category === "state_machines") {
    const ts = (c.transitions as { id: string; source: string; event: string; guard: string; target: string; outcome: string }[]) ?? [];
    return (
      <div>
        <p className="mb-2 text-sm">实体 <span className="code">{String(c.entity)}</span> 的迁移</p>
        <table className="w-full text-sm">
          <tbody className="divide-y divide-line">
            {ts.map((t) => (
              <tr key={t.id}>
                <td className="code py-1.5">{t.id}</td>
                <td>{t.source} <span className="text-muted">--{t.event}{t.guard && t.guard !== "true" ? ` [${t.guard}]` : ""}--&gt;</span> {t.target}</td>
                <td className="code text-ink2">{t.outcome}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <dl className="grid grid-cols-[6rem_1fr] gap-y-1.5 text-sm">
      <dt className="text-muted">类型</dt><dd className="code">{String(c.type)}{c.unit ? ` · ${String(c.unit)}` : ""}</dd>
      <dt className="text-muted">控制方式</dt><dd>{String(c.control)}</dd>
      <dt className="text-muted">定义</dt><dd>{String(c.definition)}</dd>
    </dl>
  );
}

function BaselineDialog({ open, modelId, onClose }: { open: boolean; modelId: string; onClose: () => void }) {
  const wb = useWorkbench();
  const latest = wb.baselines.at(-1)?.id ?? null;
  const crs = useLoad(open ? () => listChangeRequests(modelId) : null, [open, modelId]);
  const openCrs = (crs.data ?? []).filter((c) => !c.legacy && !c.to_baseline);
  const [id, setId] = useState("");
  const [cr, setCr] = useState("");
  const { busy, run, operator } = useAction();
  const suggested = `TL-B${wb.baselines.length + 1}`;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="冻结为基线"
      en="create baseline"
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button tone="primary" busy={busy === "bl"} onClick={async () => { const bid = id.trim() || suggested; const b = await run("bl", () => createBaseline(modelId, { id: bid, approved_by: operator, parent: latest, change_request: cr || null }), `基线 ${bid} 已建立`); if (b) { wb.setBaselineId(b.id); setId(""); onClose(); } }}>建立基线</Button>
        </>
      }
    >
      <p className="note text-sm">基线是当前模型的只读快照，记录内容哈希。只有全部条目评审通过、校验无误时才能建立。</p>
      <Field label="基线编号"><input className={inputCls} placeholder={suggested} value={id} onChange={(e) => setId(e.target.value)} /></Field>
      <Field label="父基线"><input className={`${inputCls} bg-paper`} readOnly value={latest ?? "无（第一条基线）"} /></Field>
      {latest && (
        <Field label="变更请求" hint="有父基线时需要说明这次变更">
          <select className={inputCls} value={cr} onChange={(e) => setCr(e.target.value)}>
            <option value="">请选择</option>
            {openCrs.map((c) => <option key={c.id} value={c.id}>{c.id} · {c.problem?.slice(0, 30)}</option>)}
          </select>
        </Field>
      )}
      <Field label="批准人"><input className={`${inputCls} bg-paper`} readOnly value={operator || "请先在右上角填写名字"} /></Field>
    </Dialog>
  );
}

function Definitions({ modelId }: { modelId: string }) {
  const model = useLoad(() => getModel(modelId), [modelId]);
  const history = useLoad(() => listDefinitionChanges(modelId), [modelId]);
  const [editing, setEditing] = useState<{ kind: "outcome" | "observation"; isNew: boolean; text: string } | null>(null);
  const { busy, run, operator } = useAction();
  const outcomes = model.data?.model.outcomes ?? [];
  const observations = model.data?.model.observations ?? [];

  async function save() {
    if (!editing) return;
    let content: Outcome | Observation;
    try { content = JSON.parse(editing.text); } catch { await run("def", () => Promise.reject(new Error("JSON 格式不正确")), ""); return; }
    const payload = { changed_by: operator, content };
    const ok = await run(
      "def",
      (): Promise<{ affected_item_ids: string[] }> =>
        editing.kind === "outcome"
          ? editing.isNew ? createOutcome(modelId, payload as { changed_by: string; content: Outcome }) : updateOutcome(modelId, content.id, payload as { changed_by: string; content: Outcome })
          : editing.isNew ? createObservation(modelId, payload as { changed_by: string; content: Observation }) : updateObservation(modelId, content.id, payload as { changed_by: string; content: Observation }),
      (r) => `${content.id} 已保存${r.affected_item_ids.length ? `，${r.affected_item_ids.length} 个引用它的条目退回草稿` : ""}`,
    );
    if (ok) setEditing(null);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Section title="预期结果" en="outcomes" actions={<Button className="!py-1" onClick={() => setEditing({ kind: "outcome", isNew: true, text: JSON.stringify({ id: "O-NEW", kind: "reject", error_code: "", http_status: 400, assertions: [] }, null, 2) })}>新增</Button>}>
        {model.loading && !model.data ? <Loading /> : (
          <ul className="divide-y divide-line text-sm">
            {outcomes.map((o) => (
              <li key={o.id} className="flex items-center gap-3 py-2">
                <span className="code">{o.id}</span>
                <Badge hex={o.kind === "accept" ? "#1F9D5C" : "#E2486F"}>{o.kind === "accept" ? "受理" : "拒绝"}</Badge>
                <span className="text-ink2">{o.http_status ?? ""} {o.error_code ?? ""}</span>
                <span className="text-xs text-muted">{o.assertions?.length ?? 0} 条断言</span>
                <button type="button" className="ml-auto text-xs text-signal hover:underline" onClick={() => setEditing({ kind: "outcome", isNew: false, text: JSON.stringify(o, null, 2) })}>编辑</button>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="观察量" en="observations" actions={<Button className="!py-1" onClick={() => setEditing({ kind: "observation", isNew: true, text: JSON.stringify({ id: "obs_new", type: "string", definition: "" }, null, 2) })}>新增</Button>}>
        <ul className="divide-y divide-line text-sm">
          {observations.map((o) => (
            <li key={o.id} className="flex items-center gap-3 py-2">
              <span className="code">{o.id}</span>
              <span className="text-xs text-muted">{o.type}</span>
              <span className="truncate text-ink2">{o.definition}</span>
              <button type="button" className="ml-auto shrink-0 text-xs text-signal hover:underline" onClick={() => setEditing({ kind: "observation", isNew: false, text: JSON.stringify(o, null, 2) })}>编辑</button>
            </li>
          ))}
          {observations.length === 0 && <Empty>没有观察量。</Empty>}
        </ul>
      </Section>
      <div className="lg:col-span-2">
        <Section title="修改记录" en="definition changes">
          {(history.data ?? []).length === 0 ? <Empty>还没有修改记录。</Empty> : (
            <ul className="divide-y divide-line text-sm">
              {history.data!.slice().reverse().map((h) => (
                <li key={h.id} className="grid grid-cols-[10rem_6rem_8rem_1fr] gap-3 py-2">
                  <span className="text-muted">{fmtTime(h.changed_at)}</span>
                  <span>{h.operation === "create" ? "新增" : "修改"}</span>
                  <span className="code">{h.target_id}</span>
                  <span className="text-ink2">{h.changed_by}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Dialog open={!!editing} onClose={() => setEditing(null)} wide title={`${editing?.isNew ? "新增" : "编辑"}${editing?.kind === "outcome" ? "预期结果" : "观察量"}`} en="definition" footer={<><Button onClick={() => setEditing(null)}>取消</Button><Button tone="primary" busy={busy === "def"} onClick={save}>保存</Button></>}>
        <p className="note text-sm">修改会记入历史，引用它的约束条目退回草稿，需要重新评审。</p>
        <textarea className={`${inputCls} min-h-[18rem] font-mono text-xs`} value={editing?.text ?? ""} onChange={(e) => editing && setEditing({ ...editing, text: e.target.value })} />
      </Dialog>
    </div>
  );
}
