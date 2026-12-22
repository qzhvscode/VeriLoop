import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { PageHead } from "../../App";
import { Badge, Button, Empty, inputCls, JsonBlock, Section } from "../../components/ui";
import { deriveTestCases, getTestCases, type DerivedCase } from "../../api/cases";
import { approveScript, compileScript, listCompilations, listScripts, rejectScript } from "../../api/scripts";
import { useLoad, useWorkbench } from "../../lib/workbench";
import { STEPS } from "../../lib/useStats";
import { ErrorNote, fmtTime, Loading, Stat, Tabs, useAction } from "./shared";
import { customOf } from "../../lib/reportData";

const METHOD_TEXT: Record<string, string> = { ECP: "等价类", BVA: "边界值", DT: "判定表", ST: "状态转换" };
const METHOD_HEX: Record<string, string> = { ECP: "#0C9CC4", BVA: "#7B61E8", DT: "#D99A0B", ST: "#E2486F" };
const SCRIPT_HEX: Record<string, string> = { draft: "#8A8FB0", approved: "#1F9D5C", rejected: "#E2486F" };
const SCRIPT_TEXT: Record<string, string> = { draft: "待审", approved: "已批准", rejected: "已驳回" };

export function CasesPage() {
  const wb = useWorkbench();
  const bid = wb.baselineId;
  const baseline = wb.baselines.find((b) => b.id === bid);
  const cases = useLoad(bid ? () => getTestCases(bid) : null, [bid]);
  const [method, setMethod] = useState("all");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const { busy, run } = useAction();

  const list = cases.data ?? [];
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    list.forEach((x) => (c[x.test_case.method] = (c[x.test_case.method] ?? 0) + 1));
    return c;
  }, [list]);
  const shown = list.filter((x) => (method === "all" || x.test_case.method === method) && (q === "" || x.test_case.id.includes(q) || x.test_case.constraint.includes(q) || x.test_case.requirements.some((r) => r.includes(q))));
  const current = list.find((x) => x.test_case.id === selected) ?? null;

  if (!bid) return <><PageHead no="04" title="用例与脚本" en="Derive" hex={STEPS[3].hex} lead="先在「02–03」建立基线。" /><Empty>还没有基线。</Empty></>;

  return (
    <>
      <PageHead no="04" title="用例与脚本" en="Derive & compile" hex={STEPS[3].hex} lead="对冻结的基线确定性推导测试用例，预期结果只来自约束。需要时让大模型把用例编译成接口脚本，脚本经人批准后才能用于执行。" />

      <div className="mb-6 grid gap-4 md:grid-cols-5">
        <Stat label={`基线 ${bid}`} value={baseline?.derived ? "已推导" : "未推导"} hex={baseline?.derived ? "#1F9D5C" : "#D99A0B"} sub={baseline?.derived_at ? fmtTime(baseline.derived_at) : "点下方按钮推导"} />
        {(["ECP", "BVA", "DT", "ST"] as const).map((m) => <Stat key={m} label={METHOD_TEXT[m]} value={counts[m] ?? 0} hex={METHOD_HEX[m]} sub={m} />)}
      </div>

      <Section
        title="测试用例"
        en={`${list.length} cases`}
        actions={
          <>
            <input className={`${inputCls} !w-56 !rounded-full !py-1.5`} placeholder="用例、约束或需求编号" value={q} onChange={(e) => setQ(e.target.value)} />
            <Button tone="primary" busy={busy === "derive"} onClick={() => run("derive", () => deriveTestCases(bid), (r) => `推导完成，共 ${r.length} 条用例`, { needOperator: false })}>{baseline?.derived ? "重新推导" : "推导用例"}</Button>
          </>
        }
      >
        <div className="mb-4"><Tabs value={method} onChange={setMethod} items={[{ key: "all", label: "全部", count: list.length }, ...["ECP", "BVA", "DT", "ST"].map((m) => ({ key: m, label: METHOD_TEXT[m], count: counts[m] ?? 0 }))]} /></div>
        <ErrorNote error={cases.error} />
        {cases.loading && !cases.data ? <Loading /> : list.length === 0 ? <Empty>这条基线还没有用例，点「推导用例」。</Empty> : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
            <ul className="max-h-[72vh] space-y-1 overflow-y-auto pr-1">
              {shown.map((x) => (
                <li key={x.test_case.id}>
                  <button type="button" onClick={() => setSelected(x.test_case.id)} className={`w-full rounded-xl px-3 py-2 text-left transition ${selected === x.test_case.id ? "bg-kcase/10 ring-1 ring-kcase/40" : "hover:bg-ink/[0.03]"}`}>
                    <div className="flex items-center gap-2">
                      <span className="code text-kcase">{x.test_case.id}</span>
                      <span className="ml-auto flex gap-1">{customOf(x) && <Badge hex="#EA5A26">X.{customOf(x)}</Badge>}<Badge hex={METHOD_HEX[x.test_case.method] ?? "#888"}>{METHOD_TEXT[x.test_case.method] ?? x.test_case.method}</Badge></span>
                    </div>
                    <div className="mt-0.5 flex gap-2 text-xs text-muted"><span className="code">{x.test_case.constraint}</span><span>{x.test_case.requirements.join(" ")}</span><span className="ml-auto">{x.outcome.kind === "accept" ? "期望受理" : `期望拒绝 ${x.outcome.error_code ?? ""}`}</span></div>
                  </button>
                </li>
              ))}
            </ul>
            {current ? <CaseDetail key={current.test_case.id} baselineId={bid} item={current} /> : <Empty>选一条用例，查看推导依据、输入与预期，并管理它的接口脚本。</Empty>}
          </div>
        )}
      </Section>
    </>
  );
}

function CaseDetail({ baselineId, item }: { baselineId: string; item: DerivedCase }) {
  const tc = item.test_case;
  const scripts = useLoad(() => listScripts(baselineId, tc.id), [baselineId, tc.id]);
  const comps = useLoad(() => listCompilations(baselineId, tc.id), [baselineId, tc.id]);
  const [comment, setComment] = useState("");
  const { busy, run, operator } = useAction();
  const versions = (scripts.data ?? []).slice().sort((a, b) => b.version - a.version);

  return (
    <div className="space-y-5">
      <div className="card p-5">
        <div className="flex items-baseline gap-3">
          <h3 className="font-display text-2xl font-bold text-kcase">{tc.id}</h3>
          <span className="eyebrow">{METHOD_TEXT[tc.method] ?? tc.method}</span>
          <Link to={`/trace?node=${encodeURIComponent(tc.id)}`} className="ml-auto shrink-0 rounded-full border border-ink/15 px-3 py-1 text-xs hover:border-ink/40">追溯</Link>
        </div>
        <dl className="mt-4 grid grid-cols-[6rem_1fr] gap-y-2 text-sm">
          <dt className="text-muted">约束</dt><dd className="code">{tc.constraint}</dd>
          <dt className="text-muted">需求</dt><dd className="code text-kreq">{tc.requirements.join("  ")}</dd>
          <dt className="text-muted">预期</dt><dd><Badge hex={item.outcome.kind === "accept" ? "#1F9D5C" : "#E2486F"}>{item.outcome.id} · {item.outcome.kind === "accept" ? "受理" : "拒绝"}</Badge> <span className="code ml-2 text-ink2">{item.outcome.http_status ?? ""} {item.outcome.error_code ?? ""}</span></dd>
          {tc.preconditions.length > 0 && <><dt className="text-muted">前置条件</dt><dd>{tc.preconditions.join("；")}</dd></>}
        </dl>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div><div className="mb-1 text-xs text-muted">输入</div><JsonBlock value={tc.inputs} max="12rem" /></div>
          <div><div className="mb-1 text-xs text-muted">推导依据</div><JsonBlock value={tc.derivation} max="12rem" /></div>
        </div>
      </div>

      <div className="card p-5">
        <div className="flex items-center gap-3">
          <h3 className="font-display text-lg font-bold">接口脚本</h3>
          <span className="eyebrow">compiled scripts</span>
          <Button className="ml-auto !py-1" tone="soft" busy={busy === "compile"} onClick={() => run("compile", () => compileScript(baselineId, tc.id), (s) => `已编译第 ${s.version} 版脚本，${s.check_issues.length ? `静态检查发现 ${s.check_issues.length} 个问题` : "静态检查通过"}`, { needOperator: false })}>让大模型编译</Button>
        </div>
        <ErrorNote error={scripts.error} />
        {versions.length === 0 ? <p className="note mt-3 text-sm">还没有脚本。编译需要后端配置大模型（VL_LLM_*）；未配置时会提示服务错误。没有脚本的用例照样能用内置适配器执行。</p> : (
          <div className="mt-4 space-y-4">
            {versions.map((s) => (
              <div key={s.id} className="rounded-xl border border-line p-4">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-display text-lg font-bold">v{s.version}</span>
                  <Badge hex={SCRIPT_HEX[s.status]}>{SCRIPT_TEXT[s.status]}</Badge>
                  <span className="text-xs text-muted">{s.compilation.model ?? s.compilation.provider ?? ""} · {fmtTime(s.compilation.started_at)}</span>
                  {s.review && <span className="text-xs text-ink2">{s.review.reviewer}：{s.review.comment}</span>}
                </div>
                {s.check_issues.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs text-fail">{s.check_issues.map((i, k) => <li key={k}><span className="code">{i.rule}</span> {i.path} — {i.message}</li>)}</ul>
                )}
                <details className="mt-2 text-sm"><summary className="cursor-pointer text-muted">脚本内容（{s.script.setup.length} 步准备 + 请求 + {s.script.observe.length} 项观察）</summary><div className="mt-2"><JsonBlock value={s.script} /></div></details>
                {s.status === "draft" && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input className={`${inputCls} !w-auto flex-1`} placeholder="审查意见" value={comment} onChange={(e) => setComment(e.target.value)} />
                    <Button tone="primary" className="!py-1.5" busy={busy === `ap-${s.id}`} disabled={s.check_issues.length > 0} title={s.check_issues.length ? "静态检查未通过，不能批准" : undefined} onClick={() => run(`ap-${s.id}`, () => approveScript(s.id, { reviewer: operator, comment: comment || "批准" }), `v${s.version} 已批准`).then((v) => v && setComment(""))}>批准</Button>
                    <Button tone="danger" className="!py-1.5" busy={busy === `rj-${s.id}`} onClick={() => run(`rj-${s.id}`, () => rejectScript(s.id, { reviewer: operator, comment: comment || "驳回" }), `v${s.version} 已驳回`).then((v) => v && setComment(""))}>驳回</Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        {(comps.data ?? []).length > 0 && (
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer text-muted">编译记录 {comps.data!.length} 次</summary>
            <ul className="mt-2 divide-y divide-line">
              {comps.data!.map((c) => (
                <li key={c.id} className="grid grid-cols-[10rem_7rem_1fr_6rem] gap-2 py-1.5 text-xs">
                  <span className="text-muted">{fmtTime(c.started_at)}</span>
                  <Badge hex={c.result === "ok" ? "#1F9D5C" : "#E2486F"}>{c.result === "ok" ? "成功" : c.result === "service_error" ? "服务错误" : "输出无效"}</Badge>
                  <span className="truncate">{c.model ?? c.provider ?? ""} · {c.prompt_version}</span>
                  <span className="text-right text-muted">{c.duration_ms} ms</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  );
}
