import { useEffect, useMemo, useState } from "react";
import { PageHead } from "../../App";
import { getModel } from "../../api/models";
import { applyMethod, checkMethod, createMethod, listMethods, listStrategies, type AdmissionReport, type CustomMethodDefinition, type Strategy } from "../../api/custom";
import { Badge, Button, Empty, Field, inputCls, Section, errText } from "../../components/ui";
import { useLoad, useWorkbench } from "../../lib/workbench";
import { ErrorNote, fmtTime, Loading, useAction } from "./shared";

const BASE_HEX: Record<string, string> = { ECP: "#0C9CC4", BVA: "#7B61E8", DT: "#D99A0B" };

/** 自定义推导方法：选策略、填参数和范围、试推导看准入报告，保存后追加到已推导的基线 */
export function MethodsPage() {
  const wb = useWorkbench();
  const mid = wb.model?.id ?? null;
  const strategies = useLoad(() => listStrategies(), []);
  const model = useLoad(mid ? () => getModel(mid) : null, [mid]);
  const methods = useLoad(mid ? () => listMethods(mid) : null, [mid]);
  const act = useAction();

  const [strategy, setStrategy] = useState<string>("");
  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [params, setParams] = useState<Record<string, number>>({});
  const [scope, setScope] = useState<string[]>([]);
  const [report, setReport] = useState<AdmissionReport | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkErr, setCheckErr] = useState<string | null>(null);

  const st: Strategy | undefined = strategies.data?.find((s) => s.key === strategy);
  useEffect(() => {
    if (!strategy && strategies.data?.length) setStrategy(strategies.data[0].key);
  }, [strategies.data, strategy]);
  useEffect(() => {
    if (!st) return;
    setParams(Object.fromEntries(st.params.map((p) => [p.key, p.default])));
    setScope([]);
    setReport(null);
  }, [st?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const targets = useMemo(() => {
    const doc = model.data?.model;
    if (!doc || !st) return [];
    if (st.category === "decision_tables") return doc.decision_tables.map((t) => t.id);
    const vars = new Map(doc.variables.map((v) => [v.id, v.type]));
    return doc.domains
      .filter((x) => (st.key === "ecp_members" ? vars.get(x.variable) === "enum" : ["int", "decimal", "date", "duration"].includes(vars.get(x.variable) ?? "")))
      .map((x) => x.id);
  }, [model.data, st]);

  const definition: CustomMethodDefinition = { key, name, description: desc || undefined, strategy, params, scope };

  async function check() {
    if (!mid) return;
    setChecking(true);
    setCheckErr(null);
    try {
      setReport(await checkMethod(mid, definition));
    } catch (e) {
      setCheckErr(errText(e));
      setReport(null);
    } finally {
      setChecking(false);
    }
  }

  const derived = wb.baselines.filter((b) => b.derived);
  return (
    <>
      <PageHead no="04+" title="自定义推导方法" en="Custom methods" hex="#EA5A26" lead="在内置四法之外增加推导方法。方法是声明式的：从策略库选一种，填参数和作用范围，不执行任何用户代码。保存前必须通过 A1–A8 准入检查；追加到基线时还要在冻结快照上重新检查一遍。预期结果仍只来自约束模型。" />
      <ErrorNote error={strategies.error ?? methods.error} />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Section title="策略库" en="strategies">
          {!strategies.data ? <Loading /> : (
            <div className="space-y-3">
              {strategies.data.map((s) => (
                <button key={s.key} type="button" onClick={() => setStrategy(s.key)} className={`w-full rounded-2xl border p-4 text-left transition ${strategy === s.key ? "border-ink bg-panel shadow-sm" : "border-line hover:border-ink/40"}`}>
                  <div className="flex items-center gap-2">
                    <Badge hex={BASE_HEX[s.base]}>{s.base}</Badge>
                    <span className="font-medium">{s.name}</span>
                    <span className="code ml-auto text-xs text-muted">{s.key}</span>
                  </div>
                  <p className="mt-2 text-sm text-ink2">{s.summary}</p>
                  <p className="note mt-1 text-xs">{s.principle}</p>
                </button>
              ))}
            </div>
          )}
        </Section>

        <Section title="定义" en="definition">
          {!st ? <Loading /> : (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="标识" hint="2–24 位小写字母、数字、下划线，字母开头">
                  <input className={`${inputCls} font-mono`} value={key} onChange={(e) => setKey(e.target.value)} placeholder="robust2" />
                </Field>
                <Field label="名称"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="健壮边界值（两步）" /></Field>
              </div>
              <Field label="说明（可选）"><input className={inputCls} value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
              {st.params.map((p) => (
                <Field key={p.key} label={`${p.label}（${p.minimum}–${p.maximum}）`}>
                  <input type="number" className={`${inputCls} w-32 font-mono`} min={p.minimum} max={p.maximum} value={params[p.key] ?? p.default} onChange={(e) => setParams({ ...params, [p.key]: Number(e.target.value) })} />
                </Field>
              ))}
              <Field label={`作用范围（不选即全部 ${targets.length} 个）`}>
                <div className="flex flex-wrap gap-1.5">
                  {targets.map((t) => {
                    const on = scope.includes(t);
                    return <button key={t} type="button" onClick={() => setScope(on ? scope.filter((x) => x !== t) : [...scope, t])} className={`code rounded-full border px-2.5 py-1 text-xs ${on ? "border-ink bg-ink text-paper" : "border-line text-ink2 hover:border-ink/40"}`}>{t}</button>;
                  })}
                  {targets.length === 0 && <span className="note text-sm">工作版本中没有该策略能处理的约束。</span>}
                </div>
              </Field>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button tone="soft" busy={checking} onClick={check}>试推导与准入</Button>
                <Button tone="primary" busy={act.busy === "save"} disabled={!report?.admitted} onClick={() => act.run("save", () => createMethod(mid!, wb.operator, definition), `已保存方法 ${key}`).then((ok) => ok && setReport(null))}>保存方法</Button>
              </div>
              {checkErr && <p className="text-sm text-fail">{checkErr}</p>}
            </div>
          )}
        </Section>
      </div>

      {report && (
        <div className="mt-6">
          <Section title={report.admitted ? "准入通过" : "准入未通过"} en={`${report.case_count} cases`}>
            <table className="w-full text-sm">
              <tbody>{report.checks.map((c) => (
                <tr key={c.code} className="border-b border-line align-top">
                  <td className="code w-12 py-1.5">{c.code}</td>
                  <td className="w-40">{c.title}</td>
                  <td className="w-16" style={{ color: c.passed ? "#1F9D5C" : "#E2486F" }}>{c.passed ? "通过" : "未通过"}</td>
                  <td className="text-ink2">{c.detail}</td>
                </tr>
              ))}</tbody>
            </table>
            {Object.keys(report.coverage).length > 0 && (
              <p className="mt-3 text-sm">按约束：{Object.entries(report.coverage).map(([k, n]) => <span key={k} className="code mr-3">{k} <span className="num">{n}</span></span>)}</p>
            )}
            {report.preview.length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <p className="eyebrow mb-2">preview · first {report.preview.length}</p>
                <table className="w-full text-xs">
                  <thead><tr className="border-b border-ink/40 text-left"><th className="py-1">编号</th><th>输入</th><th>预期</th><th>需求</th></tr></thead>
                  <tbody>{report.preview.map((c) => (
                    <tr key={c.id} className="border-b border-line">
                      <td className="code py-1">{c.id}</td>
                      <td className="code">{Object.entries(c.inputs).map(([k, v]) => `${k}=${String(v)}`).join("，")}</td>
                      <td className="code">{c.expected}</td>
                      <td className="code">{c.requirements.join(" ")}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </Section>
        </div>
      )}

      <div className="mt-6">
        <Section title="已保存的方法" en="saved">
          {!methods.data ? <Loading /> : methods.data.length === 0 ? <Empty>还没有自定义方法。</Empty> : (
            <table className="w-full text-sm">
              <thead><tr className="border-b-2 border-ink/70 text-left"><th className="py-1.5">标识</th><th>名称</th><th>策略与参数</th><th>创建</th><th>已应用</th><th>追加到基线</th></tr></thead>
              <tbody>{methods.data.map((m) => (
                <tr key={m.key} className="border-b border-line align-top">
                  <td className="code py-2">X.{m.key}</td>
                  <td>{m.definition.name}<p className="note text-xs">{m.definition.description}</p></td>
                  <td className="code text-xs">{m.definition.strategy} {JSON.stringify(m.definition.params ?? {})}{m.definition.scope?.length ? <p className="text-muted">{m.definition.scope.join(" ")}</p> : null}</td>
                  <td className="text-xs">{m.created_by}<br />{fmtTime(m.created_at)}</td>
                  <td className="text-xs">{Object.entries(m.applied).map(([b, n]) => <div key={b}><span className="code">{b}</span> +{n}</div>)}{!Object.keys(m.applied).length && <span className="text-muted">未应用</span>}</td>
                  <td>
                    <div className="flex flex-wrap gap-1.5">
                      {derived.length === 0 && <span className="note text-xs">没有已推导的基线</span>}
                      {derived.map((b) => (
                        <Button key={b.id} className="!px-2.5 !py-1 !text-xs" disabled={b.id in m.applied} onClick={() => act.run(`apply-${m.key}-${b.id}`, () => applyMethod(b.id, m.key), (r) => `${b.id} 追加了 ${r.added} 条 X.${m.key} 用例`, { needOperator: false })}>{b.id}</Button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </Section>
      </div>
    </>
  );
}
