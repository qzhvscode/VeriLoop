import { motion } from "motion/react";
import { useState } from "react";
import { PageHead } from "../App";
import { PageState } from "../components/PageState";
import { STEPS, useStats } from "../lib/useStats";
import type { Source } from "../lib/useSource";

/**
 * 流程：按角色分泳道的七步流程图（借鉴 Archify 的 workflow 类型）。
 * 横向是步骤顺序，纵向是谁来做；连线只在载入时描一遍，第 07 步的回归线回到第 04 步。
 */

const LANES = [
  { key: "analyst", title: "需求分析员", en: "analyst" },
  { key: "llm", title: "大模型", en: "LLM, optional" },
  { key: "lead", title: "项目负责人", en: "project lead" },
  { key: "system", title: "VeriLoop 系统", en: "system" },
  { key: "sut", title: "被测系统", en: "system under test" },
];

// 每一步所在泳道（05 同时涉及系统与被测系统）
const PLACE: { lane: number; col: number; extra?: number }[] = [
  { lane: 0, col: 0 },
  { lane: 1, col: 1 },
  { lane: 2, col: 2 },
  { lane: 3, col: 3 },
  { lane: 3, col: 4, extra: 4 },
  { lane: 3, col: 5 },
  { lane: 2, col: 6 },
];

const LANE_H = 96;
const LABEL_W = 170;
const COL_W = 148;
const BOX_W = 118;
const BOX_H = 54;
const VB_W = LABEL_W + COL_W * 7 + 20;
const VB_H = LANE_H * LANES.length + 60;

const cx = (col: number) => LABEL_W + col * COL_W + COL_W / 2;
const cy = (lane: number) => lane * LANE_H + LANE_H / 2;

export function FlowPage({ source }: { source: Source }) {
  const stats = useStats(source.baselineId);
  const [sel, setSel] = useState(3);
  if (!source.baselineId || !source.model) return <PageState source={source} />;

  const baseline = source.baselines.find((b) => b.id === source.baselineId);
  const outputs = [
    `${source.model.requirement_count} 条需求`,
    `${source.model.item_count} 个约束条目草稿`,
    `${source.baselineId} · ${baseline?.content_hash.slice(0, 8) ?? ""}`,
    stats.cases ? `${stats.cases.length} 条用例` : "读取中",
    stats.latest ? `${stats.latest.counts.PASS} 通过 / ${stats.latest.counts.FAIL} 失败` : "尚无执行",
    stats.metrics ? `需求覆盖 ${stats.metrics.requirement_coverage.design.covered}/${stats.metrics.requirement_coverage.design.total}` : "读取中",
    `${source.baselines.length} 条基线`,
  ];

  // 相邻步骤之间的连线（直角折线）
  const links = PLACE.slice(0, -1).map((p, i) => {
    const q = PLACE[i + 1];
    const x1 = cx(p.col) + BOX_W / 2;
    const y1 = cy(p.lane);
    const x2 = cx(q.col) - BOX_W / 2;
    const y2 = cy(q.lane);
    const mx = (x1 + x2) / 2;
    return `M${x1} ${y1} H${mx} V${y2} H${x2}`;
  });
  const back = `M${cx(6)} ${cy(2) + BOX_H / 2} V${VB_H - 22} H${cx(3)} V${cy(3) + BOX_H / 2 + 4}`;
  const step = STEPS[sel];

  return (
    <>
      <PageHead
        no="II"
        title="七步流程"
        en="Swimlanes"
        lead="横向是步骤顺序，纵向是由谁来做。大模型只出现在第二步，而且只产出草稿；结论全部由系统依据人审过的基线给出。"
      />

      <div className="card overflow-x-auto p-4">
        <svg viewBox={`0 0 ${VB_W} ${VB_H}`} className="min-w-[980px]" role="group" aria-label="按角色分泳道的七步流程">
          <defs>
            <marker id="fl-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M0 0L10 5L0 10z" fill="rgb(72 78 120)" />
            </marker>
            <marker id="fl-arrow-r" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M0 0L10 5L0 10z" fill="rgb(226 72 111)" />
            </marker>
          </defs>

          {LANES.map((l, i) => (
            <g key={l.key}>
              <rect x={0} y={i * LANE_H} width={VB_W} height={LANE_H} fill={i % 2 ? "rgb(246 245 250)" : "rgb(255 255 255)"} />
              <line x1={0} x2={VB_W} y1={(i + 1) * LANE_H} y2={(i + 1) * LANE_H} stroke="rgb(226 224 236)" />
              <text x={18} y={cy(i) - 4} fontSize="16" fontWeight="600" fill="rgb(30 34 72)" fontFamily="'Noto Serif SC Variable'">{l.title}</text>
              <text x={18} y={cy(i) + 16} fontSize="14" fontStyle="italic" fill="rgb(72 78 120)" fontFamily="'Instrument Serif'">{l.en}</text>
            </g>
          ))}
          <line x1={LABEL_W - 10} x2={LABEL_W - 10} y1={0} y2={LANE_H * LANES.length} stroke="rgb(226 224 236)" />

          {links.map((d, i) => (
            <motion.path
              key={i}
              d={d}
              fill="none"
              stroke="rgb(72 78 120)"
              strokeWidth="1.5"
              markerEnd="url(#fl-arrow)"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.45, delay: 0.3 + i * 0.25 }}
            />
          ))}
          {/* 05 与被测系统之间的往返 */}
          <path d={`M${cx(4) - 14} ${cy(3) + BOX_H / 2} V${cy(4) - BOX_H / 2}`} stroke="rgb(31 157 92)" strokeWidth="1.5" markerEnd="url(#fl-arrow)" />
          <path d={`M${cx(4) + 14} ${cy(4) - BOX_H / 2} V${cy(3) + BOX_H / 2}`} stroke="rgb(31 157 92)" strokeWidth="1.5" markerEnd="url(#fl-arrow)" />
          <rect x={cx(4) - BOX_W / 2} y={cy(4) - BOX_H / 2} width={BOX_W} height={BOX_H} rx={10} fill="white" stroke="rgb(31 157 92)" strokeDasharray="4 3" />
          <text x={cx(4)} y={cy(4) + 5} textAnchor="middle" fontSize="13" fill="rgb(30 34 72)" fontFamily="'LXGW WenKai Screen'">复位 · 设时钟 · 响应</text>

          <motion.path
            d={back}
            fill="none"
            stroke="rgb(226 72 111)"
            strokeWidth="1.5"
            strokeDasharray="6 5"
            markerEnd="url(#fl-arrow-r)"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.9, delay: 2.1 }}
          />
          <text x={(cx(3) + cx(6)) / 2} y={VB_H - 30} textAnchor="middle" fontSize="15" fontStyle="italic" fill="rgb(226 72 111)" fontFamily="'Instrument Serif'">
            regression: only affected cases
          </text>

          {PLACE.map((p, i) => {
            const s = STEPS[i];
            const on = sel === i;
            return (
              <motion.g
                key={s.no}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: 0.15 + i * 0.25 }}
                role="button"
                tabIndex={0}
                aria-pressed={on}
                aria-label={`${s.no} ${s.title}`}
                onClick={() => setSel(i)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSel(i);
                  }
                }}
                style={{ cursor: "pointer", outline: "none" }}
              >
                <rect
                  x={cx(p.col) - BOX_W / 2}
                  y={cy(p.lane) - BOX_H / 2}
                  width={BOX_W}
                  height={BOX_H}
                  rx={12}
                  fill={on ? s.hex : "white"}
                  stroke={s.hex}
                  strokeWidth={on ? 0 : 1.5}
                  style={{ filter: on ? `drop-shadow(0 8px 14px ${s.hex}66)` : undefined, transition: "fill .25s" }}
                />
                <text x={cx(p.col) - BOX_W / 2 + 12} y={cy(p.lane) - 5} fontSize="13" fontStyle="italic" fill={on ? "white" : s.hex} fontFamily="'Fraunces Variable'">
                  {s.no}
                </text>
                <text x={cx(p.col) - BOX_W / 2 + 12} y={cy(p.lane) + 15} fontSize="15" fontWeight="600" fill={on ? "white" : "rgb(30 34 72)"} fontFamily="'Noto Sans SC Variable'">
                  {s.title}
                </text>
              </motion.g>
            );
          })}
        </svg>
      </div>

      <section className="mt-6 grid gap-6 md:grid-cols-[18rem_1fr]">
        <div className="card relative overflow-hidden p-7">
          <div className="absolute inset-x-0 top-0 h-1" style={{ background: step.hex }} />
          <div className="font-display text-6xl italic" style={{ color: step.hex }}>{step.no}</div>
          <h2 className="mt-2 font-display text-3xl font-black">{step.title}</h2>
          <p className="eyebrow mt-1">{step.en.toLowerCase()}</p>
        </div>
        <div className="card p-7">
          <p className="note text-xl">{step.text}</p>
          <dl className="mt-6 grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="eyebrow">who</dt>
              <dd className="mt-1 font-medium">{step.who}</dd>
            </div>
            <div>
              <dt className="eyebrow">output on this baseline</dt>
              <dd className="mt-1 font-mono text-lg" style={{ color: step.hex }}>{outputs[sel]}</dd>
            </div>
          </dl>
        </div>
      </section>
    </>
  );
}
