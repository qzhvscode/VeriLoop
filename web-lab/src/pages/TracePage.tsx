import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { Loader } from "../components/uiverse/Loader";
import { api } from "../lib/api";
import { groupByKind, TRACE_COLUMNS } from "../lib/format";
import { useQuery, type Source } from "../lib/useSource";
import { PageState } from "./BoardPage";

const COLUMN_LIMIT = 12;
const KIND_VAR: Record<string, string> = { requirement: "k-req", constraint: "k-con", test_case: "k-case", execution: "k-exe", defect: "k-def" };

export function TracePage({ source }: { source: Source }) {
  const baselineId = source.baselineId;
  const baseline = useQuery(baselineId ? () => api.baseline(baselineId) : null, [baselineId]);
  const requirements = baseline.data?.snapshot.requirements ?? [];
  const [reqId, setReqId] = useState<string | null>(null);

  useEffect(() => {
    setReqId(requirements[0]?.id ?? null);
  }, [baseline.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const trace = useQuery(
    baselineId && reqId ? () => api.trace(baselineId, reqId) : null,
    [baselineId, reqId],
  );

  if (!baselineId) return <PageState source={source} />;
  const grouped = groupByKind(trace.data?.nodes ?? []);
  const selected = requirements.find((r) => r.id === reqId);

  return (
    <div className="pt-12">
      <h1 className="text-3xl font-semibold">追溯漫游</h1>
      <p className="mt-2 text-muted">选一条需求，沿“精化、推导、验证、检出”四种关系一路追到缺陷。</p>

      <div className="mt-8 grid gap-6 lg:grid-cols-[18rem_1fr]">
        <nav aria-label="需求列表" className="max-h-[70vh] overflow-auto rounded-2xl border border-line bg-panel p-2">
          {baseline.loading && <div className="p-4"><Loader /></div>}
          <ul>
            {requirements.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => setReqId(r.id)}
                  aria-current={r.id === reqId}
                  className={`w-full rounded-xl px-3 py-2 text-left transition-colors ${
                    r.id === reqId ? "bg-ink text-paper" : "hover:bg-line/50"
                  }`}
                >
                  <div className="font-mono text-xs opacity-70">{r.id}</div>
                  <div className="line-clamp-2 text-sm">{r.text}</div>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <section aria-live="polite">
          {selected && (
            <blockquote className="rounded-2xl border border-line bg-panel p-6">
              <div className="font-mono text-sm text-kreq">{selected.id}</div>
              <p className="mt-2 text-lg leading-relaxed">{selected.text}</p>
            </blockquote>
          )}
          {trace.loading && <div className="mt-6"><Loader label="正在追溯" /></div>}
          {trace.error && <p className="mt-6 text-fail">追溯失败：{trace.error}</p>}
          {trace.data && (
            <div className="mt-6 grid gap-3 md:grid-cols-4">
              {TRACE_COLUMNS.slice(1).map((col, ci) => {
                const nodes = grouped[col.kind] ?? [];
                return (
                  <div key={col.kind} className="rounded-2xl border border-line bg-panel p-4">
                    <div className="flex items-baseline justify-between">
                      <h2 className="flex items-center gap-2 font-semibold"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: `rgb(var(--${KIND_VAR[col.kind]}))` }} aria-hidden="true" />{col.title}</h2>
                      <span className="font-mono text-sm text-muted">{nodes.length}</span>
                    </div>
                    <ul className="mt-3 space-y-1.5">
                      {nodes.slice(0, COLUMN_LIMIT).map((n, i) => (
                        <motion.li
                          key={`${reqId}-${n.id}`}
                          initial={{ opacity: 0, x: -8 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: ci * 0.12 + i * 0.03, duration: 0.25 }}
                          className="rounded-md border-l-2 bg-paper px-2 py-1"
                          style={{ borderColor: `rgb(var(--${KIND_VAR[col.kind]}))` }}
                          title={n.label ? `${n.id}\n${n.label}` : n.id}
                        >
                          <div className="truncate font-mono text-xs">{n.id}</div>
                          {n.label && n.label !== n.id && (
                            <div className="truncate text-xs text-muted">{n.label}</div>
                          )}
                        </motion.li>
                      ))}
                      {nodes.length === 0 && <li className="text-sm text-muted">无</li>}
                      {nodes.length > COLUMN_LIMIT && (
                        <li className="text-xs text-muted">另有 {nodes.length - COLUMN_LIMIT} 项</li>
                      )}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
