import { useState } from "react";
import { Loader } from "../../components/uiverse/Loader";
import { errText, useToast } from "../../components/ui";
import { useWorkbench } from "../../lib/workbench";
import { KIND_HEX, SIGNAL_HEX, VERDICT_HEX } from "../../lib/useStats";

export const REVIEW_TEXT: Record<string, string> = { draft: "草稿", approved: "已通过", rejected: "已驳回", needs_change: "需修改" };
export const REVIEW_HEX: Record<string, string> = { draft: "#8A8FB0", approved: "#1F9D5C", rejected: "#E2486F", needs_change: "#D99A0B" };
export const REQ_HEX: Record<string, string> = { 未精化: "#8A8FB0", 已精化: "#1F9D5C", 需澄清: "#D99A0B" };
export const DEFECT_HEX: Record<string, string> = { 待确认: "#D99A0B", 已确认: "#E2486F", 已撤销: "#8A8FB0", 已关闭: "#1F9D5C" };
export const CATEGORY_TEXT: Record<string, string> = { variables: "变量", domains: "值域", decision_tables: "判定表", state_machines: "状态机" };
export const VERDICT_CN: Record<string, string> = { PASS: "通过", FAIL: "失败", ERROR: "环境错误", BLOCKED: "前置未满足", INCONCLUSIVE: "需求不明确", SKIPPED: "未执行" };
export { KIND_HEX, SIGNAL_HEX, VERDICT_HEX };

export function fmtTime(s: string | null | undefined) {
  if (!s) return "—";
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleString("zh-CN", { hour12: false });
}

/** 写操作包装：检查操作人、显示忙碌、成功后刷新全局数据并提示 */
export function useAction() {
  const wb = useWorkbench();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  async function run<T>(key: string, fn: () => Promise<T>, ok: string | ((v: T) => string), opts?: { needOperator?: boolean }) {
    if (opts?.needOperator !== false && !wb.operator.trim()) {
      toast("err", "请先在右上角 operator 处填写你的名字，评审和修正记录需要署名。");
      return undefined;
    }
    setBusy(key);
    try {
      const v = await fn();
      toast("ok", typeof ok === "function" ? ok(v) : ok);
      wb.bump();
      return v;
    } catch (e) {
      toast("err", errText(e));
      return undefined;
    } finally {
      setBusy(null);
    }
  }
  return { busy, run, operator: wb.operator.trim() };
}

export function Loading({ label = "正在读取" }: { label?: string }) {
  return <div className="py-10"><Loader label={label} /></div>;
}

export function ErrorNote({ error }: { error: string | null }) {
  if (!error) return null;
  return <p className="rounded-xl bg-fail/10 px-4 py-3 text-sm text-fail">{error}</p>;
}

export function Stat({ label, value, hex, sub }: { label: string; value: string | number; hex?: string; sub?: string }) {
  return (
    <div className="card p-5">
      <div className="text-sm text-ink2">{label}</div>
      <div className="num mt-1 text-4xl" style={{ color: hex }}>{value}</div>
      {sub && <div className="note mt-1 text-xs">{sub}</div>}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { key: T; label: string; count?: number }[] }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-full border border-line bg-panel p-1" role="tablist">
      {items.map((it) => (
        <button key={it.key} type="button" role="tab" aria-selected={value === it.key} onClick={() => onChange(it.key)} className={`rounded-full px-3.5 py-1.5 text-sm transition ${value === it.key ? "bg-ink text-paper" : "text-ink2 hover:text-ink"}`}>
          {it.label}
          {it.count !== undefined && <span className="ml-1.5 font-mono text-xs opacity-70">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}
