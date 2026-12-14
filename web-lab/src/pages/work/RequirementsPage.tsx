import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHead } from "../../App";
import { Badge, Button, Dialog, Empty, Field, inputCls, Section } from "../../components/ui";
import { importModel, listChangeRequests, listRequirements, markRequirementClarification, updateRequirementText, type RequirementView } from "../../api/models";
import { useLoad, useWorkbench } from "../../lib/workbench";
import { STEPS } from "../../lib/useStats";
import { ErrorNote, Loading, REQ_HEX, Stat, Tabs, useAction } from "./shared";

type Filter = "all" | "未精化" | "已精化" | "需澄清";

export function RequirementsPage() {
  const wb = useWorkbench();
  const modelId = wb.model?.id ?? null;
  const reqs = useLoad(modelId ? () => listRequirements(modelId) : null, [modelId]);
  const crs = useLoad(modelId ? () => listChangeRequests(modelId) : null, [modelId]);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<RequirementView | null>(null);
  const [asking, setAsking] = useState<RequirementView | null>(null);
  const [importing, setImporting] = useState(false);

  const list = reqs.data ?? [];
  const counts = useMemo(() => {
    const c: Record<string, number> = { 未精化: 0, 已精化: 0, 需澄清: 0 };
    list.forEach((r) => (c[r.status] = (c[r.status] ?? 0) + 1));
    return c;
  }, [list]);
  const shown = list.filter((r) => (filter === "all" || r.status === filter) && (q === "" || r.id.includes(q) || r.text.includes(q)));
  const openCrs = (crs.data ?? []).filter((c) => !c.legacy && !c.to_baseline);

  return (
    <>
      <PageHead no="01" title="需求" en="Ingest & clarify" hex={STEPS[0].hex} lead="需求文档按编号切成条目。这里可以导入新的约束模型、修订需求原文，或把含糊的需求标记为需澄清并写下要问的问题。" />

      <div className="mb-6 grid gap-4 md:grid-cols-4">
        <Stat label="需求条目" value={list.length} hex={STEPS[0].hex} sub={modelId ? `模型 ${modelId.slice(0, 8)}` : "尚未导入模型"} />
        <Stat label="已精化" value={counts.已精化} hex={REQ_HEX.已精化} sub="至少有一条已评审约束" />
        <Stat label="未精化" value={counts.未精化} hex={REQ_HEX.未精化} sub="还没有约束细化它" />
        <Stat label="需澄清" value={counts.需澄清} hex={REQ_HEX.需澄清} sub="等需求方回答" />
      </div>

      <Section
        title="需求清单"
        en="requirements"
        actions={
          <>
            <input className={`${inputCls} !w-56 !rounded-full !py-1.5`} placeholder="搜索编号或原文" value={q} onChange={(e) => setQ(e.target.value)} />
            <Button onClick={() => setImporting(true)}>导入约束模型</Button>
          </>
        }
      >
        <div className="mb-4">
          <Tabs<Filter> value={filter} onChange={setFilter} items={[{ key: "all", label: "全部", count: list.length }, { key: "已精化", label: "已精化", count: counts.已精化 }, { key: "未精化", label: "未精化", count: counts.未精化 }, { key: "需澄清", label: "需澄清", count: counts.需澄清 }]} />
        </div>
        <ErrorNote error={reqs.error} />
        {reqs.loading && !reqs.data ? (
          <Loading />
        ) : wb.status === "empty" ? (
          <Empty>还没有任何模型。点右上角「导入约束模型」，粘贴模型 YAML 开始。</Empty>
        ) : shown.length === 0 ? (
          <Empty>没有符合条件的需求。</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {shown.map((r) => (
              <li key={r.id} className="grid grid-cols-[7rem_1fr_auto] items-start gap-4 py-4">
                <span className="code pt-0.5" style={{ color: STEPS[0].hex }}>{r.id}</span>
                <div>
                  <p className="leading-relaxed text-ink">{r.text}</p>
                  {r.clarification_question && (
                    <p className="note mt-2 rounded-lg bg-warn/10 px-3 py-2 text-sm">待澄清：{r.clarification_question}</p>
                  )}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <Badge hex={REQ_HEX[r.status]}>{r.status}</Badge>
                  <div className="flex gap-1.5">
                    <Button className="!px-3 !py-1 !text-xs" onClick={() => setEditing(r)}>修订</Button>
                    <Button className="!px-3 !py-1 !text-xs" tone="soft" onClick={() => setAsking(r)}>需澄清</Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {modelId && <EditDialog modelId={modelId} req={editing} openCrs={openCrs} onClose={() => setEditing(null)} />}
      {modelId && <ClarifyDialog modelId={modelId} req={asking} onClose={() => setAsking(null)} />}
      <ImportDialog open={importing} onClose={() => setImporting(false)} />
    </>
  );
}

function EditDialog({ modelId, req, openCrs, onClose }: { modelId: string; req: RequirementView | null; openCrs: { id: string; problem: string | null }[]; onClose: () => void }) {
  const [text, setText] = useState("");
  const [cr, setCr] = useState("");
  const [last, setLast] = useState<string | null>(null);
  const { busy, run } = useAction();
  if (req && last !== req.id) {
    setLast(req.id);
    setText(req.text);
    setCr(openCrs[0]?.id ?? "");
  }
  return (
    <Dialog
      open={!!req}
      onClose={onClose}
      title={`修订 ${req?.id ?? ""}`}
      en="edit requirement"
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button tone="primary" busy={busy === "edit"} disabled={!text.trim() || text === req?.text} onClick={async () => { if (req && (await run("edit", () => updateRequirementText(modelId, req.id, { text, change_request: cr || null }), `${req.id} 已修订`, { needOperator: false }))) onClose(); }}>保存</Button>
        </>
      }
    >
      <Field label="需求原文"><textarea className={`${inputCls} min-h-[8rem]`} value={text} onChange={(e) => setText(e.target.value)} /></Field>
      <Field label="关联变更请求" hint="已进入基线的需求必须挂在一个未关闭的变更请求下">
        <select className={inputCls} value={cr} onChange={(e) => setCr(e.target.value)}>
          <option value="">不关联（仅限从未进入基线的需求）</option>
          {openCrs.map((c) => <option key={c.id} value={c.id}>{c.id} · {c.problem?.slice(0, 30)}</option>)}
        </select>
      </Field>
      {openCrs.length === 0 && <p className="note text-sm">当前没有未关闭的变更请求，可以先到「07 变更回归」提一个。</p>}
    </Dialog>
  );
}

function ClarifyDialog({ modelId, req, onClose }: { modelId: string; req: RequirementView | null; onClose: () => void }) {
  const [question, setQuestion] = useState("");
  const { busy, run } = useAction();
  return (
    <Dialog
      open={!!req}
      onClose={onClose}
      title={`标记 ${req?.id ?? ""} 需澄清`}
      en="clarification"
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button tone="primary" busy={busy === "ask"} disabled={!question.trim()} onClick={async () => { if (req && (await run("ask", () => markRequirementClarification(modelId, req.id, question.trim()), `${req.id} 已标记需澄清`, { needOperator: false }))) { setQuestion(""); onClose(); } }}>提交问题</Button>
        </>
      }
    >
      <p className="rounded-xl bg-[#f3f2fa] p-4 text-sm leading-relaxed">{req?.text}</p>
      <Field label="要向需求方提的问题"><textarea className={`${inputCls} min-h-[6rem]`} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="例如：退款截止时间是开车前 2 小时还是 2 小时整？" /></Field>
    </Dialog>
  );
}

function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [yaml, setYaml] = useState("");
  const { busy, run } = useAction();
  const wb = useWorkbench();
  const nav = useNavigate();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      wide
      title="导入约束模型"
      en="import model"
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button tone="primary" busy={busy === "import"} disabled={!yaml.trim()} onClick={async () => { const m = await run("import", () => importModel(yaml), (v) => `已导入模型 ${v.id.slice(0, 8)}，${v.model.requirements.length} 条需求`, { needOperator: false }); if (m) { wb.setModelId(m.id); setYaml(""); onClose(); nav("/w/requirements"); } }}>导入</Button>
        </>
      }
    >
      <p className="note text-sm">粘贴符合 SPEC-001 的模型 YAML，或选择本地文件。导入后会生成一个新模型，原有模型和基线不受影响。</p>
      <input type="file" accept=".yaml,.yml" className="text-sm" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setYaml(await f.text()); }} />
      <textarea className={`${inputCls} min-h-[18rem] font-mono text-xs`} value={yaml} onChange={(e) => setYaml(e.target.value)} placeholder="requirements:\n  - id: REQ-001\n    text: ..." />
    </Dialog>
  );
}

