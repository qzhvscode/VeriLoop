import type { EChartsOption } from "echarts";
import type { DerivedCase } from "../../api/cases";
import type { FieldDomain, StateMachine, DecisionTable, Variable } from "../../api/models";
import type { ExecutionRecord } from "../../api/runs";
import { customOf, methodLabel, verdictOf, type ReportData } from "../../lib/reportData";
import { VERDICT_HEX } from "../../lib/useStats";

export const VERDICTS = ["PASS", "FAIL", "ERROR", "BLOCKED", "INCONCLUSIVE", "SKIPPED"] as const;
export const VERDICT_CN: Record<string, string> = { PASS: "通过", FAIL: "失败", ERROR: "环境错误", BLOCKED: "前置未满足", INCONCLUSIVE: "需求不明确", SKIPPED: "未执行", pending: "待判定" };
const DEFECT_HEX: Record<string, string> = { 待确认: "#D99A0B", 已确认: "#E2486F", 已撤销: "#8A8FB0", 已关闭: "#1F9D5C" };

/** 用例在本次运行中的结论；本次未选中记为 SKIPPED */
export function caseVerdicts(d: ReportData): Map<string, string> {
  const m = new Map<string, string>();
  d.cases.forEach((c) => m.set(c.test_case.id, d.run ? "SKIPPED" : "未执行"));
  d.executions.forEach((e) => m.set(e.case_id, verdictOf(e)));
  return m;
}

export function methodColumns(d: ReportData) {
  const cols = ["ECP", "BVA", "DT", "ST"];
  d.cases.forEach((c) => {
    const l = methodLabel(c);
    if (!cols.includes(l)) cols.push(l);
  });
  return cols;
}

/** 1. 需求 × 方法覆盖热力矩阵：格内数字为用例数，颜色为本次运行通过率 */
export function coverageMatrix(d: ReportData): EChartsOption {
  const reqs = d.baseline.snapshot.requirements.map((r) => r.id);
  const cols = methodColumns(d);
  const v = caseVerdicts(d);
  const cell = new Map<string, { n: number; pass: number; run: number }>();
  d.cases.forEach((c) => {
    c.test_case.requirements.forEach((r) => {
      const k = `${r}|${methodLabel(c)}`;
      const x = cell.get(k) ?? { n: 0, pass: 0, run: 0 };
      x.n += 1;
      const vv = v.get(c.test_case.id);
      if (vv && vv !== "SKIPPED" && vv !== "未执行") x.run += 1;
      if (vv === "PASS") x.pass += 1;
      cell.set(k, x);
    });
  });
  const data: [number, number, number, number, number][] = [];
  reqs.forEach((r, y) => cols.forEach((m, x) => {
    const c = cell.get(`${r}|${m}`);
    data.push([x, y, c ? (c.run ? c.pass / c.run : -1) : -2, c?.n ?? 0, c?.run ?? 0]);
  }));
  return {
    grid: { left: 96, right: 24, top: 24, bottom: 64 },
    tooltip: {
      formatter: (p: unknown) => {
        const [x, y, rate, n, run] = (p as { data: number[] }).data;
        if (!n) return `${reqs[y]} · ${cols[x]}<br/>没有用例`;
        return `${reqs[y]} · ${cols[x]}<br/>用例 ${n} 条，本次执行 ${run} 条${run ? `<br/>通过率 ${(rate * 100).toFixed(0)}%` : ""}`;
      },
    },
    xAxis: { type: "category", data: cols, position: "top", axisLabel: { fontFamily: "JetBrains Mono Variable", fontSize: 11 }, splitArea: { show: true } },
    yAxis: { type: "category", data: reqs, inverse: true, axisLabel: { fontFamily: "JetBrains Mono Variable", fontSize: 10 } },
    visualMap: {
      type: "piecewise",
      dimension: 2,
      orient: "horizontal",
      left: "center",
      bottom: 8,
      pieces: [
        { value: -2, label: "无用例", color: "#F1F0F6" },
        { value: -1, label: "有用例未执行", color: "#D7E8F0" },
        { gte: 0, lt: 0.5, label: "通过率 < 50%", color: "#F2A7B9" },
        { gte: 0.5, lt: 1, label: "50%–99%", color: "#F3CF7A" },
        { value: 1, label: "全部通过", color: "#69C08E" },
      ],
      textStyle: { fontSize: 11 },
    },
    series: [{ type: "heatmap", data, label: { show: true, formatter: (p) => ((p.data as number[])[3] ? String((p.data as number[])[3]) : ""), fontSize: 10, color: "#1E2248" }, itemStyle: { borderColor: "#fff", borderWidth: 2, borderRadius: 4 } }],
  };
}

/** 2. 多次运行的结论趋势：堆叠柱 + 通过率折线 */
export function verdictTrend(d: ReportData): EChartsOption {
  const runs = d.runs;
  const labels = runs.map((r, i) => `#${i + 1} ${r.id.slice(0, 4)}`);
  return {
    grid: { left: 48, right: 48, top: 64, bottom: 40 },
    legend: { top: 0, type: "scroll", data: [...VERDICTS.map((v) => VERDICT_CN[v]), "通过率"] },
    tooltip: { trigger: "axis" },
    xAxis: { type: "category", data: labels, axisLabel: { fontFamily: "JetBrains Mono Variable", fontSize: 11 } },
    yAxis: [{ type: "value", name: "用例" }, { type: "value", name: "通过率", max: 100, axisLabel: { formatter: "{value}%" } }],
    series: [
      ...VERDICTS.filter((v) => v !== "SKIPPED").map((v) => ({
        name: VERDICT_CN[v],
        type: "bar" as const,
        stack: "v",
        barMaxWidth: 36,
        itemStyle: { color: VERDICT_HEX[v] },
        data: runs.map((r) => r.counts[v] ?? 0),
      })),
      {
        name: "通过率",
        type: "line",
        yAxisIndex: 1,
        smooth: true,
        symbolSize: 8,
        itemStyle: { color: "#EA5A26" },
        data: runs.map((r) => {
          const ran = r.counts.PASS + r.counts.FAIL + r.counts.ERROR + r.counts.BLOCKED + r.counts.INCONCLUSIVE;
          return ran ? +((r.counts.PASS / ran) * 100).toFixed(1) : null;
        }),
      },
    ],
  };
}

/** 3. 缺陷生命周期：累计发现与累计关闭/撤销（阶梯线），差值即未关闭缺陷 */
export function defectTimeline(d: ReportData): EChartsOption {
  type Ev = { t: number; open: number; close: number; label: string };
  const ev: Ev[] = [];
  d.defects.forEach((x) => {
    ev.push({ t: Date.parse(x.created_at), open: 1, close: 0, label: `发现 ${x.case_id}` });
    if (x.closed_at) ev.push({ t: Date.parse(x.closed_at), open: 0, close: 1, label: `${x.status} ${x.case_id}` });
  });
  ev.sort((a, b) => a.t - b.t);
  let found = 0;
  let closed = 0;
  const f: [number, number][] = [];
  const c: [number, number][] = [];
  const o: [number, number][] = [];
  ev.forEach((e) => {
    found += e.open;
    closed += e.close;
    f.push([e.t, found]);
    c.push([e.t, closed]);
    o.push([e.t, found - closed]);
  });
  return {
    grid: { left: 40, right: 24, top: 40, bottom: 40 },
    legend: { top: 0 },
    tooltip: { trigger: "axis" },
    xAxis: { type: "time" },
    yAxis: { type: "value", minInterval: 1 },
    series: [
      { name: "累计发现", type: "line", step: "end", data: f, itemStyle: { color: "#E2486F" }, areaStyle: { opacity: 0.06 } },
      { name: "累计关闭或撤销", type: "line", step: "end", data: c, itemStyle: { color: "#1F9D5C" } },
      { name: "未关闭", type: "line", step: "end", data: o, lineStyle: { type: "dashed" }, itemStyle: { color: "#D99A0B" } },
    ],
  };
}

export function defectStatusPie(d: ReportData): EChartsOption {
  const by: Record<string, number> = {};
  d.defects.forEach((x) => (by[x.status] = (by[x.status] ?? 0) + 1));
  return {
    tooltip: {},
    series: [{ type: "pie", radius: ["52%", "78%"], label: { formatter: "{b}\n{c}" }, data: Object.entries(by).map(([k, v]) => ({ name: k, value: v, itemStyle: { color: DEFECT_HEX[k] } })) }],
  };
}

/** 4. 未通过用例按约束的帕累托图 */
export function failurePareto(d: ReportData): EChartsOption {
  const by = new Map<string, Record<string, number>>();
  d.executions.forEach((e) => {
    const v = verdictOf(e);
    if (v === "PASS") return;
    const c = d.cases.find((x) => x.test_case.id === e.case_id)?.test_case.constraint ?? "?";
    const r = by.get(c) ?? {};
    r[v] = (r[v] ?? 0) + 1;
    by.set(c, r);
  });
  const rows = [...by.entries()].map(([k, r]) => ({ k, r, n: Object.values(r).reduce((a, b) => a + b, 0) })).sort((a, b) => b.n - a.n);
  const total = rows.reduce((a, b) => a + b.n, 0) || 1;
  let acc = 0;
  const cum = rows.map((x) => +(((acc += x.n) / total) * 100).toFixed(1));
  const kinds = ["FAIL", "ERROR", "BLOCKED", "INCONCLUSIVE"];
  return {
    grid: { left: 48, right: 56, top: 64, bottom: 96 },
    legend: { top: 0, type: "scroll" },
    tooltip: { trigger: "axis" },
    xAxis: { type: "category", data: rows.map((x) => x.k), axisLabel: { rotate: 35, fontFamily: "JetBrains Mono Variable", fontSize: 10 } },
    yAxis: [{ type: "value", name: "未通过", minInterval: 1 }, { type: "value", name: "累计", max: 100, axisLabel: { formatter: "{value}%" } }],
    series: [
      ...kinds.map((k) => ({ name: VERDICT_CN[k], type: "bar" as const, stack: "n", barMaxWidth: 32, itemStyle: { color: VERDICT_HEX[k] }, data: rows.map((x) => x.r[k] ?? 0) })),
      { name: "累计占比", type: "line", yAxisIndex: 1, data: cum, itemStyle: { color: "#1E2248" }, markLine: { silent: true, symbol: "none", lineStyle: { type: "dashed", color: "#8A8FB0" }, data: [{ yAxis: 80 }], label: { formatter: "80%" } } },
    ],
  };
}

/** 5. 边界值数轴：划分画成色带，测试点按结论着色；自定义方法的点用菱形 */
export function boundaryNumberLine(d: ReportData, domain: FieldDomain, variable: Variable): EChartsOption {
  const v = caseVerdicts(d);
  const pts = d.cases.filter((c) => c.test_case.constraint === domain.id && (c.test_case.method === "BVA" || c.test_case.method === "ECP"));
  const nums = pts.map((c) => Number(Object.values(c.test_case.inputs)[0])).filter((x) => Number.isFinite(x));
  const ends = domain.partitions.flatMap((p) => [p.interval?.lower, p.interval?.upper]).map(Number).filter((x) => Number.isFinite(x));
  const all = [...nums, ...ends];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const pad = Math.max(1, (hi - lo) * 0.08);
  const L = Math.floor(lo - pad);
  const R = Math.ceil(hi + pad);
  const spans = domain.partitions.filter((p) => p.interval).map((p) => ({
    a: p.interval!.lower == null ? L : Number(p.interval!.lower),
    b: p.interval!.upper == null ? R : Number(p.interval!.upper),
    name: p.name,
    valid: p.valid,
  })).sort((x, y) => x.a - y.a);
  // 模型只列出部分划分时，未列出的区间按无效处理（与推导一致：落在有效划分之外即走 on_invalid）
  const gaps: typeof spans = [];
  let cur = L;
  spans.forEach((x) => { if (x.a > cur) gaps.push({ a: cur, b: x.a, name: "无效（未列出）", valid: false }); cur = Math.max(cur, x.b); });
  if (cur < R) gaps.push({ a: cur, b: R, name: "无效（未列出）", valid: false });
  const bands = [...spans, ...gaps].map((x) => [{ xAxis: x.a, name: x.name, itemStyle: { color: x.valid ? "rgba(31,157,92,0.13)" : "rgba(226,72,111,0.11)" } }, { xAxis: x.b }]);
  const series = (kind: string, filter: (c: DerivedCase) => boolean, symbol: string, y: number) => ({
    name: kind,
    type: "scatter" as const,
    symbol,
    symbolSize: 14,
    data: pts.filter(filter).map((c) => {
      const verdict = v.get(c.test_case.id) ?? "";
      return { value: [Number(Object.values(c.test_case.inputs)[0]), y], name: c.test_case.id, verdict, itemStyle: { color: VERDICT_HEX[verdict] ?? "#C3C6D6", borderColor: "#1E2248", borderWidth: 1 } };
    }),
  });
  return {
    grid: { left: 80, right: 24, top: 30, bottom: 40 },
    tooltip: { formatter: (p: unknown) => { const x = p as { data: { name: string; value: number[]; verdict: string } }; return `${x.data.name}<br/>${variable.id} = ${x.data.value[0]} ${variable.unit ?? ""}<br/>${VERDICT_CN[x.data.verdict] ?? x.data.verdict}`; } },
    legend: { top: 0 },
    xAxis: { type: "value", min: L, max: R, name: variable.unit || variable.id },
    yAxis: { type: "category", data: ["ECP", "BVA", "自定义"], axisLabel: { fontFamily: "JetBrains Mono Variable" } },
    series: [
      { ...series("ECP", (c) => c.test_case.method === "ECP" && !customOf(c), "circle", 0), markArea: { silent: true, label: { color: "#484E78", fontSize: 11 }, data: bands as never } },
      series("BVA", (c) => c.test_case.method === "BVA" && !customOf(c), "rect", 1),
      series("自定义", (c) => !!customOf(c), "diamond", 2),
    ],
  };
}

/** 6. 判定表规则覆盖：规则 × 用例，格子按结论着色 */
export function decisionTableGrid(d: ReportData, table: DecisionTable): EChartsOption {
  const v = caseVerdicts(d);
  const cases = d.cases.filter((c) => c.test_case.constraint === table.id && c.test_case.method === "DT");
  const rules = table.rules.map((r) => r.id);
  const data = cases.map((c, x) => {
    const verdict = v.get(c.test_case.id) ?? "";
    return { value: [x, rules.indexOf(String((c.test_case.derivation as Record<string, unknown>).rule)), 1], name: c.test_case.id, verdict, cond: (c.test_case.derivation as Record<string, unknown>).conditions, itemStyle: { color: VERDICT_HEX[verdict] ?? "#D7E8F0" } };
  });
  return {
    grid: { left: 48, right: 24, top: 16, bottom: 72 },
    tooltip: { formatter: (p: unknown) => { const x = (p as { data: { name: string; verdict: string; cond: Record<string, string> } }).data; return `${x.name}<br/>${Object.entries(x.cond).map(([k, val]) => `${k}=${val}`).join("，")}<br/>${VERDICT_CN[x.verdict] ?? "未执行"}`; } },
    xAxis: { type: "category", data: cases.map((c) => c.test_case.id.replace(`TC-${table.id}-`, "")), axisLabel: { rotate: 45, fontSize: 10, fontFamily: "JetBrains Mono Variable" } },
    yAxis: { type: "category", data: rules, inverse: true },
    series: [{ type: "scatter", symbol: "roundRect", symbolSize: [18, 18], data }],
  };
}

/** 7. 状态机迁移覆盖：节点是状态，边是迁移，边色按覆盖用例的结论 */
export function stateMachineGraph(d: ReportData, machine: StateMachine): EChartsOption {
  const v = caseVerdicts(d);
  const byTransition = new Map<string, string>();
  const illegal: Record<string, string[]> = {};
  d.cases.filter((c) => c.test_case.constraint === machine.id).forEach((c) => {
    const der = c.test_case.derivation as Record<string, string>;
    const verdict = v.get(c.test_case.id) ?? "";
    if (der.kind === "transition") byTransition.set(der.transition, verdict);
    else (illegal[der.state] ??= []).push(verdict);
  });
  const n = machine.states.length;
  const nodes = machine.states.map((s, i) => {
    const bad = (illegal[s.name] ?? []).filter((x) => x !== "PASS").length;
    return {
      name: s.name,
      x: Math.cos((2 * Math.PI * i) / n) * 200,
      y: Math.sin((2 * Math.PI * i) / n) * 140,
      symbolSize: s.initial || s.final ? 56 : 48,
      itemStyle: { color: s.initial ? "#E7F4EC" : s.final ? "#F3EFFD" : "#FFFFFF", borderColor: bad ? "#E2486F" : "#7B61E8", borderWidth: 2 },
      label: { show: true, color: "#1E2248", fontSize: 12 },
      illegal: (illegal[s.name] ?? []).length,
      bad,
    };
  });
  const links = machine.transitions.map((t) => {
    const verdict = byTransition.get(t.id) ?? "";
    return { source: t.source, target: t.target, name: t.id, event: t.event, verdict, lineStyle: { color: VERDICT_HEX[verdict] ?? "#C3C6D6", width: 2.5, curveness: 0.2 }, label: { show: true, formatter: t.event, fontSize: 10, color: "#484E78" } };
  });
  return {
    tooltip: {
      formatter: (p: unknown) => {
        const x = p as { dataType: string; data: { name: string; event?: string; verdict?: string; illegal?: number; bad?: number } };
        return x.dataType === "edge" ? `${x.data.name} · ${x.data.event}<br/>${VERDICT_CN[x.data.verdict ?? ""] ?? "未执行"}` : `${x.data.name}<br/>非法事件用例 ${x.data.illegal}，未通过 ${x.data.bad}`;
      },
    },
    series: [{ type: "graph", layout: "none", roam: true, edgeSymbol: ["none", "arrow"], edgeSymbolSize: 9, data: nodes, links, lineStyle: { opacity: 0.9 } }],
  };
}

/** 8. 执行时间线：每条执行一根横条（开始到结束），按方法分泳道 */
export function executionTimeline(d: ReportData, executions: ExecutionRecord[] = d.executions): EChartsOption {
  const lanes = methodColumns(d);
  const caseOf = new Map(d.cases.map((c) => [c.test_case.id, c]));
  const data = executions.map((e) => {
    const c = caseOf.get(e.case_id);
    const lane = c ? lanes.indexOf(methodLabel(c)) : 0;
    const s = Date.parse(e.started_at);
    const f = e.finished_at ? Date.parse(e.finished_at) : s;
    const verdict = verdictOf(e);
    return { value: [lane, s, Math.max(f, s + 30), f - s], name: e.case_id, verdict, itemStyle: { color: VERDICT_HEX[verdict] ?? "#C3C6D6" } };
  });
  return {
    grid: { left: 88, right: 24, top: 16, bottom: 40 },
    tooltip: { formatter: (p: unknown) => { const x = (p as { data: { name: string; verdict: string; value: number[] } }).data; return `${x.name}<br/>${VERDICT_CN[x.verdict] ?? x.verdict} · ${x.value[3]} ms`; } },
    xAxis: { type: "time", splitNumber: 6, axisLabel: { hideOverlap: true } },
    yAxis: { type: "category", data: lanes, axisLabel: { fontFamily: "JetBrains Mono Variable" } },
    dataZoom: [{ type: "inside" }],
    series: [
      {
        type: "custom",
        renderItem: (_params, api) => {
          const lane = api.value(0) as number;
          const start = api.coord([api.value(1), lane]);
          const end = api.coord([api.value(2), lane]);
          const h = (api.size?.([0, 1]) as number[])[1] * 0.5;
          return { type: "rect", shape: { x: start[0], y: start[1] - h / 2, width: Math.max(2, end[0] - start[0]), height: h }, style: api.style() };
        },
        encode: { x: [1, 2], y: 0 },
        data,
      },
    ],
  };
}

export function durationHistogram(d: ReportData): EChartsOption {
  const ms = d.executions.filter((e) => e.finished_at).map((e) => Date.parse(e.finished_at!) - Date.parse(e.started_at));
  if (ms.length === 0) return {};
  const max = Math.max(...ms);
  const bins = 12;
  const w = Math.max(1, Math.ceil(max / bins));
  const counts = Array.from({ length: bins }, () => 0);
  ms.forEach((x) => (counts[Math.min(bins - 1, Math.floor(x / w))] += 1));
  const sorted = [...ms].sort((a, b) => a - b);
  const p = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return {
    grid: { left: 40, right: 24, top: 40, bottom: 40 },
    title: { text: `P50 ${p(0.5)} ms · P90 ${p(0.9)} ms · 最长 ${max} ms`, left: "center", textStyle: { fontSize: 12, fontWeight: "normal" } },
    tooltip: {},
    xAxis: { type: "category", data: counts.map((_, i) => `${i * w}–${(i + 1) * w}`), name: "ms", axisLabel: { fontSize: 10 } },
    yAxis: { type: "value", minInterval: 1 },
    series: [{ type: "bar", data: counts, itemStyle: { color: "#0C9CC4", borderRadius: [4, 4, 0, 0] } }],
  };
}

/** 9. 用例构成旭日图：方法 → 约束 → 结论 */
export function compositionSunburst(d: ReportData): EChartsOption {
  const v = caseVerdicts(d);
  const tree: Record<string, Record<string, Record<string, number>>> = {};
  d.cases.forEach((c) => {
    const m = methodLabel(c);
    const k = c.test_case.constraint;
    const vv = v.get(c.test_case.id) ?? "未执行";
    ((tree[m] ??= {})[k] ??= {})[vv] = (tree[m][k][vv] ?? 0) + 1;
  });
  const MHEX: Record<string, string> = { ECP: "#0C9CC4", BVA: "#7B61E8", DT: "#D99A0B", ST: "#E2486F" };
  const data = Object.entries(tree).map(([m, ks]) => ({
    name: m,
    itemStyle: { color: MHEX[m] ?? "#EA5A26" },
    children: Object.entries(ks).map(([k, vs]) => ({
      name: k,
      children: Object.entries(vs).map(([vv, n]) => ({ name: VERDICT_CN[vv] ?? vv, value: n, itemStyle: { color: VERDICT_HEX[vv] ?? "#C3C6D6" } })),
    })),
  }));
  return {
    tooltip: {},
    series: [{ type: "sunburst", data, radius: ["12%", "95%"], sort: undefined, label: { fontSize: 10, minAngle: 8 }, levels: [{}, { label: { rotate: 0, fontSize: 12 } }, { label: { fontSize: 9 } }, { label: { show: false } }], itemStyle: { borderColor: "#fff", borderWidth: 1.5 } }],
  };
}

/** 10. 变更影响：变更条目 → 约束 → 受影响用例 的桑基 */
export function impactSankey(d: ReportData): EChartsOption {
  const imp = d.impact;
  if (!imp || imp.identical) return {};
  const nodes = new Map<string, { name: string; itemStyle: { color: string } }>();
  const links = new Map<string, number>();
  const add = (n: string, color: string) => nodes.set(n, { name: n, itemStyle: { color } });
  imp.suspicious_cases.forEach((s) => {
    const path = s.path;
    path.forEach((p, i) => add(p, i === 0 ? "#D99A0B" : i === path.length - 1 ? (s.status === "affected" ? "#E2486F" : "#8A8FB0") : "#7B61E8"));
    for (let i = 0; i + 1 < path.length; i++) {
      const k = `${path[i]}\u0000${path[i + 1]}`;
      links.set(k, (links.get(k) ?? 0) + 1);
    }
  });
  return {
    tooltip: {},
    series: [{ type: "sankey", data: [...nodes.values()], links: [...links.entries()].map(([k, value]) => { const [source, target] = k.split("\u0000"); return { source, target, value }; }), emphasis: { focus: "adjacency" }, nodeGap: 6, label: { fontSize: 10, fontFamily: "JetBrains Mono Variable" }, lineStyle: { color: "gradient", opacity: 0.35 } }],
  };
}
