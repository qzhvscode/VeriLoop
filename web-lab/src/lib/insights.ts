import { customOf, verdictOf, type ReportData } from "./reportData";

/**
 * 规则化报告解读：每条结论只由已经算好的接口数据得出，不做估计、不写自由文本。
 * 同一个结论有三种写法：statement 给读者，method 说明依据的统计量，principle 解释背后的道理。
 * level：info 说明、notice 注意、warning 警告。缺少数据时不产出结论，而不是给默认判断。
 */
export type Level = "info" | "notice" | "warning";

export interface Finding {
  code: string;
  topic: "覆盖" | "执行" | "缺陷" | "趋势" | "变更" | "方法" | "效率";
  level: Level;
  statement: string;
  method: string;
  principle: string;
  evidence: Record<string, number | string>;
  refs?: string[];
}

const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : "—");
const RAN = ["PASS", "FAIL", "ERROR", "BLOCKED", "INCONCLUSIVE"];

export function findings(d: ReportData): Finding[] {
  const out: Finding[] = [];
  const reqs = d.baseline.snapshot.requirements.map((r) => r.id);
  const caseById = new Map(d.cases.map((c) => [c.test_case.id, c]));
  const ran = d.executions.filter((e) => RAN.includes(verdictOf(e)));
  const count = (v: string) => ran.filter((e) => verdictOf(e) === v).length;

  // F1 设计覆盖
  const designed = new Set(d.cases.flatMap((c) => c.test_case.requirements));
  const uncovered = reqs.filter((r) => !designed.has(r));
  out.push({
    code: "F1",
    topic: "覆盖",
    level: uncovered.length ? "warning" : "info",
    statement: uncovered.length ? `${uncovered.length} 条需求没有任何用例：${uncovered.slice(0, 6).join("、")}${uncovered.length > 6 ? " 等" : ""}。` : `全部 ${reqs.length} 条需求都有用例覆盖。`,
    method: `设计层需求覆盖率 = 至少有一条用例追溯到的需求数 ÷ 需求总数 = ${designed.size}/${reqs.length}（${pct(designed.size, reqs.length)}）。`,
    principle: "没有用例的需求在本基线下完全没有被验证；通常是缺少约束细化，应回到 02–03 补约束。",
    evidence: { covered: designed.size, total: reqs.length },
    refs: uncovered,
  });

  // F2 执行覆盖与设计覆盖的差
  if (d.run) {
    const executedReq = new Set(ran.flatMap((e) => caseById.get(e.case_id)?.test_case.requirements ?? []));
    const gap = [...designed].filter((r) => !executedReq.has(r));
    out.push({
      code: "F2",
      topic: "覆盖",
      level: gap.length > designed.size / 2 ? "warning" : gap.length ? "notice" : "info",
      statement: gap.length ? `本次运行只执行到 ${executedReq.size} 条需求，另有 ${gap.length} 条已设计用例的需求没有执行。` : "已设计用例的需求在本次运行中都被执行到了。",
      method: `执行层需求覆盖 ${executedReq.size}/${reqs.length}（${pct(executedReq.size, reqs.length)}），设计层 ${designed.size}/${reqs.length}；按有结论（非未执行）的执行记录统计。`,
      principle: "设计覆盖只说明“准备了测”，执行覆盖才说明“测过了”；两者差距大时结论只对已执行部分成立。",
      evidence: { executed: executedReq.size, designed: designed.size },
      refs: gap,
    });
  }

  // F3 负向用例
  const reject = new Set(d.cases.filter((c) => c.outcome.kind === "reject").flatMap((c) => c.test_case.requirements));
  const noNeg = [...designed].filter((r) => !reject.has(r));
  if (designed.size) {
    out.push({
      code: "F3",
      topic: "方法",
      level: noNeg.length > designed.size / 3 ? "notice" : "info",
      statement: noNeg.length ? `${noNeg.length} 条需求只有“应受理”的正向用例，没有任何“应拒绝”的负向用例。` : "每条有用例的需求都至少有一条负向用例。",
      method: `按用例预期结果的 kind 统计：预期为 reject 的用例追溯到 ${reject.size} 条需求。`,
      principle: "只验证合法输入会漏掉“系统本应拒绝却接受了”的缺陷；等价类的无效类和边界外侧点就是为此设置的。",
      evidence: { with_negative: reject.size, designed: designed.size },
      refs: noNeg,
    });
  }

  if (d.run && ran.length) {
    // F4 前置未满足
    const blocked = count("BLOCKED");
    if (blocked) {
      const by: Record<string, number> = {};
      ran.filter((e) => verdictOf(e) === "BLOCKED").forEach((e) => {
        const k = caseById.get(e.case_id)?.test_case.constraint ?? "?";
        by[k] = (by[k] ?? 0) + 1;
      });
      const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 3);
      out.push({
        code: "F4",
        topic: "执行",
        level: blocked / ran.length > 0.1 ? "warning" : "notice",
        statement: `${blocked} 条用例前置未满足（占已执行 ${pct(blocked, ran.length)}），集中在 ${top.map(([k, n]) => `${k}（${n}）`).join("、")}。`,
        method: `BLOCKED ÷ 有结论的执行数 = ${blocked}/${ran.length}；按约束分组计数。`,
        principle: "前置未满足说明用例没能真正触达被测逻辑：可能是靶场数据或时钟无法构造，也可能是模型里缺少不可行组合的声明。它既不是通过也不是失败，不能计入质量结论。",
        evidence: { blocked, executed: ran.length },
        refs: top.map(([k]) => k),
      });
    }
    // F5 需求不明确
    const inc = count("INCONCLUSIVE");
    if (inc) {
      out.push({
        code: "F5",
        topic: "执行",
        level: "notice",
        statement: `${inc} 条用例判为需求不明确，相关需求应提交澄清。`,
        method: "INCONCLUSIVE 来自判定阶段：断言无法从需求推出唯一期望，或人工把结论修正为需求不明确。",
        principle: "需求不明确是需求缺陷而非实现缺陷，修复路径是澄清需求、修订约束，再建新基线。",
        evidence: { inconclusive: inc },
        refs: ran.filter((e) => verdictOf(e) === "INCONCLUSIVE").map((e) => e.case_id),
      });
    }
    // F6 失败与缺陷
    const fail = count("FAIL");
    const pending = d.defects.filter((x) => x.status === "待确认").length;
    const open = d.defects.filter((x) => x.status === "待确认" || x.status === "已确认").length;
    out.push({
      code: "F6",
      topic: "缺陷",
      level: fail || open ? "warning" : "info",
      statement: fail ? `本次运行有 ${fail} 条失败，基线上未关闭缺陷 ${open} 个${pending ? `，其中 ${pending} 个还待确认` : ""}。` : open ? `本次运行没有失败，但基线上仍有 ${open} 个未关闭缺陷。` : "本次运行没有失败，基线上也没有未关闭缺陷。",
      method: `FAIL 按执行记录的最终结论统计；未关闭 = 待确认 + 已确认，按 /defects?baseline_id 统计（共 ${d.defects.length} 个）。`,
      principle: "只有失败才产生缺陷；缺陷需人确认后才进入修复流程，回归通过后由系统自动关闭。",
      evidence: { fail, open, pending },
    });
    // F7 人工修正
    const corrected = d.executions.filter((e) => e.corrected_verdict).length;
    if (corrected) {
      out.push({
        code: "F7",
        topic: "执行",
        level: corrected / ran.length > 0.1 ? "warning" : "notice",
        statement: `${corrected} 条结论经过人工修正（占已执行 ${pct(corrected, ran.length)}）。`,
        method: "统计 corrected_verdict 非空的执行记录。",
        principle: "人工修正说明自动判定与人的判断不一致；比例偏高时应检查预期结果的定义是否准确，而不是逐条手改。",
        evidence: { corrected, executed: ran.length },
        refs: d.executions.filter((e) => e.corrected_verdict).map((e) => e.case_id),
      });
    }
    // F8 通过率
    const pass = count("PASS");
    out.push({
      code: "F8",
      topic: "执行",
      level: pass === ran.length ? "info" : pass / ran.length < 0.8 ? "warning" : "notice",
      statement: `已执行 ${ran.length} 条，通过 ${pass} 条，通过率 ${pct(pass, ran.length)}。`,
      method: "通过率 = PASS ÷ (PASS + FAIL + ERROR + BLOCKED + INCONCLUSIVE)，未执行不计入分母。",
      principle: "通过率只描述被执行的那部分；要结合 F2 的执行覆盖一起读。",
      evidence: { pass, executed: ran.length },
    });
  }

  // F9 趋势：最近两次运行在共同用例上的通过率
  const finished = d.runs.filter((r) => r.status === "finished");
  const latest = d.run && d.run.status === "finished" ? d.run : finished.at(-1);
  const judged = (id: string) => new Map((d.runExecutions[id] ?? []).filter((e) => RAN.includes(verdictOf(e))).map((e) => [e.case_id, verdictOf(e)]));
  const earlier = latest ? finished.filter((r) => r.started_at < latest.started_at).reverse() : [];
  if (latest && earlier.length) {
    const eb = judged(latest.id);
    // 往前找最近一次与本次有至少 3 条共同用例的运行（跳过只跑了一两条的脚本运行）
    const a = earlier.find((r) => [...judged(r.id).keys()].filter((k) => eb.has(k)).length >= 3) ?? earlier[0];
    const ea = judged(a.id);
    const common = [...eb.keys()].filter((k) => ea.has(k));
    if (common.length >= 3) {
      const pa = common.filter((k) => ea.get(k) === "PASS").length;
      const pb = common.filter((k) => eb.get(k) === "PASS").length;
      const fixed = common.filter((k) => ea.get(k) !== "PASS" && eb.get(k) === "PASS");
      const broke = common.filter((k) => ea.get(k) === "PASS" && eb.get(k) !== "PASS");
      out.push({
        code: "F9",
        topic: "趋势",
        level: broke.length ? "warning" : "info",
        statement: `与运行 ${a.id.slice(0, 8)} 相比，在 ${common.length} 条共同用例上通过数从 ${pa} 变为 ${pb}；${fixed.length} 条转为通过，${broke.length} 条由通过变为未通过。`,
        method: "取本次之前最近一次与本次有 3 条以上共同用例的运行；只比较两次都有结论的用例，避免选取范围不同造成的假趋势。",
        principle: "由通过变为未通过即回归缺陷信号，应优先排查；转为通过说明修复生效。",
        evidence: { common: common.length, before: pa, after: pb },
        refs: broke,
      });
    } else {
      out.push({ code: "F9", topic: "趋势", level: "info", statement: "最近两次运行的共同用例不足 3 条，不比较趋势。", method: `共同且都有结论的用例 ${common.length} 条。`, principle: "样本过少时的变化没有意义，宁可不下结论。", evidence: { common: common.length } });
    }
  }

  // F10 变更回归
  if (d.impact && !d.impact.identical) {
    const affected = d.impact.suspicious_cases.filter((s) => s.status === "affected").map((s) => s.id);
    const executedAny = new Set(Object.values(d.runExecutions).flat().filter((e) => RAN.includes(verdictOf(e))).map((e) => e.case_id));
    const missing = d.impact.regression_case_ids.filter((id) => !executedAny.has(id));
    out.push({
      code: "F10",
      topic: "变更",
      level: missing.length ? "warning" : "info",
      statement: missing.length ? `相对父基线 ${d.impact.from_baseline}，有 ${d.impact.regression_case_ids.length} 条需回归用例，其中 ${missing.length} 条在本基线上还没有执行。` : `相对父基线 ${d.impact.from_baseline} 的 ${d.impact.regression_case_ids.length} 条回归用例都已执行。`,
      method: `影响分析沿“变更条目 → 约束 → 用例”追溯：变更 ${d.impact.changes.length} 处，受影响用例 ${affected.length} 条。`,
      principle: "只回归受影响的用例是回归测试选择的核心；没跑完回归就发布，变更带来的问题可能漏掉。",
      evidence: { regression: d.impact.regression_case_ids.length, missing: missing.length },
      refs: missing,
    });
  }

  // F11 自定义方法
  const custom = d.cases.filter((c) => customOf(c));
  if (custom.length) {
    const exec = d.executions.filter((e) => customOf(caseById.get(e.case_id)!) && RAN.includes(verdictOf(e)));
    const blocked = exec.filter((e) => verdictOf(e) === "BLOCKED").length;
    const fail = exec.filter((e) => verdictOf(e) === "FAIL").length;
    out.push({
      code: "F11",
      topic: "方法",
      level: fail ? "warning" : blocked > exec.length / 2 && exec.length ? "notice" : "info",
      statement: `自定义方法追加了 ${custom.length} 条用例${exec.length ? `，本次执行 ${exec.length} 条：失败 ${fail}，前置未满足 ${blocked}` : "，本次运行没有执行它们"}。`,
      method: "按用例推导依据中的 custom_method 字段识别自定义方法的用例。",
      principle: blocked > exec.length / 2 ? "自定义组合大量前置未满足，通常说明约束模型漏声明了不可行组合，值得补进判定表的 infeasible。" : "内置方法之外的补充用例若发现失败，说明内置方法的取点不足以暴露该缺陷。",
      evidence: { custom: custom.length, executed: exec.length, fail, blocked },
    });
  }

  // F12 失败集中度（帕累托）
  const nonPass = ran.filter((e) => verdictOf(e) !== "PASS");
  if (nonPass.length >= 5) {
    const by: Record<string, number> = {};
    nonPass.forEach((e) => {
      const k = caseById.get(e.case_id)?.test_case.constraint ?? "?";
      by[k] = (by[k] ?? 0) + 1;
    });
    const sorted = Object.entries(by).sort((a, b) => b[1] - a[1]);
    const k = Math.max(1, Math.ceil(sorted.length * 0.2));
    const share = sorted.slice(0, k).reduce((s, [, n]) => s + n, 0) / nonPass.length;
    out.push({
      code: "F12",
      topic: "执行",
      level: share >= 0.8 ? "notice" : "info",
      statement: `前 ${k} 个约束集中了 ${pct(share * nonPass.length, nonPass.length)} 的未通过用例。`,
      method: `${nonPass.length} 条未通过按约束分组，取数量前 20% 的约束求占比。`,
      principle: "问题往往集中在少数约束（帕累托原则）；先处理这些约束，收益最大。",
      evidence: { share: +(share * 100).toFixed(1), constraints: sorted.length },
      refs: sorted.slice(0, k).map(([c]) => c),
    });
  }

  // F13 耗时异常
  const ms = d.executions.filter((e) => e.finished_at).map((e) => ({ id: e.case_id, t: Date.parse(e.finished_at!) - Date.parse(e.started_at) }));
  if (ms.length >= 10) {
    const sorted = ms.map((x) => x.t).sort((a, b) => a - b);
    const p90 = sorted[Math.floor(sorted.length * 0.9)];
    const slow = ms.filter((x) => x.t > Math.max(p90 * 3, 1000));
    if (slow.length) {
      out.push({ code: "F13", topic: "效率", level: "info", statement: `${slow.length} 条执行耗时超过 P90 的 3 倍，最长 ${Math.max(...slow.map((x) => x.t))} ms。`, method: `P90 = ${p90} ms，阈值取 max(3 × P90, 1000 ms)。`, principle: "个别执行明显偏慢常与靶场复位、时钟设置或超时重试有关，可在回放中查看准备步骤。", evidence: { p90, slow: slow.length }, refs: slow.map((x) => x.id) });
    }
  }

  const order: Record<Level, number> = { warning: 0, notice: 1, info: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level] || a.code.localeCompare(b.code, "en", { numeric: true }));
}

/** 交给大模型写综述的事实：只含数字和规则化结论 */
export function summaryFacts(d: ReportData, fs: Finding[]) {
  return {
    baseline: d.baseline.id,
    content_hash: d.baseline.content_hash,
    run: d.run ? { id: d.run.id, started_at: d.run.started_at, counts: d.run.counts, selected: d.run.selected_case_ids.length } : null,
    cases: d.cases.length,
    requirement_coverage: d.metrics.requirement_coverage,
    method_coverage: d.metrics.method_coverage.map((m) => ({ item: m.item, design: m.design.ratio, execution: m.execution?.ratio ?? null })),
    defects: d.metrics.defects.by_status,
    findings: fs.map((f) => ({ code: f.code, level: f.level, statement: f.statement })),
  };
}
