import { useMemo, useState } from "react";
import { summarizeReport, type ReportSummary } from "../../api/custom";
import { findings, summaryFacts, type Finding } from "../../lib/insights";
import { customOf, loadReportData, verdictOf, type ReportData } from "../../lib/reportData";
import { useLoad, useWorkbench } from "../../lib/workbench";
import { VERDICT_HEX } from "../../lib/useStats";
import { Badge, Button, errText } from "../ui";
import { VERDICT_CN } from "../charts/options";

export function useReportData(runId: string | null) {
  const wb = useWorkbench();
  const bid = wb.baselineId;
  const mid = wb.model?.id ?? null;
  return useLoad(bid && mid ? () => loadReportData(mid, bid, wb.baselines, runId) : null, [bid, mid, runId, wb.baselines.length]);
}

export const LEVEL_HEX: Record<string, string> = { warning: "#E2486F", notice: "#D99A0B", info: "#1F9D5C" };
export const LEVEL_TEXT: Record<string, string> = { warning: "警告", notice: "注意", info: "说明" };

/** 解读列表：默认显示结论，展开看依据与原理 */
export function FindingsList({ items, compact }: { items: Finding[]; compact?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ol className="space-y-2">
      {items.map((f) => (
        <li key={f.code} className="rounded-xl border border-line bg-panel px-4 py-3" style={{ borderLeft: `4px solid ${LEVEL_HEX[f.level]}` }}>
          <button type="button" className="flex w-full items-start gap-3 text-left" onClick={() => setOpen(open === f.code ? null : f.code)} aria-expanded={open === f.code}>
            <span className="code pt-0.5 text-xs text-muted">{f.code}</span>
            <Badge hex={LEVEL_HEX[f.level]}>{LEVEL_TEXT[f.level]}</Badge>
            <span className="text-xs text-muted">{f.topic}</span>
            <span className="flex-1 leading-relaxed text-ink">{f.statement}</span>
            {!compact && <span className="text-xs text-signal">{open === f.code ? "收起" : "依据"}</span>}
          </button>
          {(compact || open === f.code) && (
            <div className="mt-2 grid gap-1.5 pl-[5.5rem] text-sm">
              <p><span className="eyebrow mr-2">method</span>{f.method}</p>
              <p className="note"><span className="eyebrow mr-2">principle</span>{f.principle}</p>
              {f.refs && f.refs.length > 0 && <p className="code text-xs text-ink2">{f.refs.slice(0, 12).join("  ")}{f.refs.length > 12 ? ` 等 ${f.refs.length} 项` : ""}</p>}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

/** 大模型综述：明确标注来源，不入库 */
export function LlmSummary({ data, items, value, onChange }: { data: ReportData; items: Finding[]; value: ReportSummary | null; onChange: (v: ReportSummary | null) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setErr(null);
    try {
      onChange(await summarizeReport(data.baseline.id, data.run?.id ?? null, summaryFacts(data, items)));
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rounded-2xl border border-dashed border-kcon/50 bg-kcon/[0.04] p-5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-display text-lg font-bold">综述</span>
        <span className="eyebrow">written by an LLM, advisory only</span>
        <Button className="ml-auto !py-1.5 print:hidden" tone="soft" busy={busy} onClick={go}>{value ? "重新生成" : "让大模型写综述"}</Button>
      </div>
      {err && <p className="mt-3 text-sm text-fail">{err}</p>}
      {value ? (
        <>
          <p className="mt-3 whitespace-pre-wrap leading-loose text-ink">{value.summary}</p>
          <p className="mt-2 text-xs text-muted">由 {value.model ?? value.provider} 根据本报告的数字与规则化解读生成 · {new Date(value.generated_at).toLocaleString("zh-CN", { hour12: false })} · 输入 {value.input_tokens ?? "?"} / 输出 {value.output_tokens ?? "?"} token。仅供参考，以上方数据为准。</p>
        </>
      ) : (
        !err && <p className="note mt-3 text-sm">把本报告已经算好的数字和规则化解读交给大模型，写一段面向负责人的综述。大模型只能看到这些事实，提示词要求不得编造数字。</p>
      )}
    </div>
  );
}

export function useFindings(d: ReportData | null) {
  return useMemo(() => (d ? findings(d) : []), [d]);
}

/** 需求追溯矩阵（RTM）：需求 → 约束 → 用例 → 执行 → 缺陷 */
export function TraceMatrix({ d, dense }: { d: ReportData; dense?: boolean }) {
  const v = new Map(d.executions.map((e) => [e.case_id, verdictOf(e)]));
  const defectByCase = new Map<string, number>();
  d.defects.forEach((x) => defectByCase.set(x.case_id, (defectByCase.get(x.case_id) ?? 0) + 1));
  const rows = d.baseline.snapshot.requirements.map((r) => {
    const cs = d.cases.filter((c) => c.test_case.requirements.includes(r.id));
    const cons = [...new Set(cs.map((c) => c.test_case.constraint))];
    const tally: Record<string, number> = {};
    cs.forEach((c) => {
      const x = v.get(c.test_case.id) ?? "SKIPPED";
      tally[x] = (tally[x] ?? 0) + 1;
    });
    const defects = cs.reduce((s, c) => s + (defectByCase.get(c.test_case.id) ?? 0), 0);
    const custom = cs.filter((c) => customOf(c)).length;
    const ran = cs.length - (tally.SKIPPED ?? 0);
    const status = cs.length === 0 ? ["无用例", "#E2486F"] : ran === 0 ? ["未执行", "#8A8FB0"] : tally.FAIL ? ["有失败", "#E2486F"] : (tally.PASS ?? 0) === ran ? ["通过", "#1F9D5C"] : ["部分未决", "#D99A0B"];
    return { r, cons, cs, tally, defects, custom, ran, status };
  });
  return (
    <div className="overflow-x-auto">
      <table className={`w-full border-collapse ${dense ? "text-xs" : "text-sm"}`}>
        <thead>
          <tr className="border-b-2 border-ink/70 text-left">
            <th className="py-2 pr-3">需求</th>
            <th className="pr-3">原文</th>
            <th className="pr-3">约束</th>
            <th className="pr-3 text-right">用例</th>
            <th className="pr-3 text-right">执行</th>
            <th className="pr-3">结论分布</th>
            <th className="pr-3 text-right">缺陷</th>
            <th>状态</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ r, cons, cs, tally, defects, custom, ran, status }) => (
            <tr key={r.id} className="border-b border-line align-top">
              <td className="code py-1.5 pr-3 text-kreq">{r.id}</td>
              <td className="max-w-[18rem] pr-3 text-ink2">{r.text}</td>
              <td className="code pr-3 text-[11px] text-kcon">{cons.join(" ")}</td>
              <td className="num pr-3 text-right">{cs.length}{custom ? <span className="text-xs text-signal"> +{custom}</span> : null}</td>
              <td className="num pr-3 text-right">{ran}</td>
              <td className="pr-3">
                <div className="flex h-2.5 w-28 overflow-hidden rounded-full bg-line">
                  {Object.entries(tally).map(([k, n]) => <span key={k} title={`${VERDICT_CN[k] ?? k} ${n}`} style={{ width: `${(n / (cs.length || 1)) * 100}%`, background: VERDICT_HEX[k] ?? "#C3C6D6" }} />)}
                </div>
              </td>
              <td className="num pr-3 text-right" style={{ color: defects ? "#E2486F" : undefined }}>{defects || ""}</td>
              <td><span className="text-xs font-medium" style={{ color: status[1] }}>{status[0]}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
