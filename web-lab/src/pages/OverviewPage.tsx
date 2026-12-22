import { motion } from "motion/react";
import { useState } from "react";
import { Link } from "react-router-dom";
import DotGrid from "../components/reactbits/DotGrid";
import SplitText from "../components/reactbits/SplitText";
import { PageState } from "../components/PageState";
import { KIND_HEX, SIGNAL_HEX, useStats } from "../lib/useStats";
import type { Source } from "../lib/useSource";

/**
 * 概览：把追溯链画成一摞轴测图层（借鉴 diagram-design 的 axonometric 类型）。
 * 自上而下是需求、约束、用例、执行、缺陷，每层标出当前基线的真实数量；
 * 载入时图层展开一次，悬停某层会抬起并显示说明。
 */

interface Layer {
  key: string;
  title: string;
  en: string;
  hex: string;
  count: number | null;
  text: string;
}

const W = 300;
const D = 150;
const T = 12;
const GAP = 78;

export function OverviewPage({ source }: { source: Source }) {
  const stats = useStats(source.baselineId);
  const [hover, setHover] = useState<number | null>(null);
  if (!source.baselineId || !source.model) return <PageState source={source} />;

  const counts = stats.latest?.counts;
  const executed = counts ? counts.PASS + counts.FAIL + counts.ERROR + counts.BLOCKED + counts.INCONCLUSIVE : null;
  const defects = stats.metrics ? Object.values(stats.metrics.defects.by_status).reduce((a, b) => a + b, 0) : null;

  const layers: Layer[] = [
    { key: "req", title: "需求", en: "requirements", hex: KIND_HEX.requirement, count: source.model.requirement_count, text: "需求文档按编号切成条目，是整条链的起点。" },
    { key: "con", title: "约束", en: "constraints", hex: KIND_HEX.constraint, count: source.model.item_count, text: "值域、判定规则、状态机。经人评审后冻结为基线。" },
    { key: "case", title: "用例", en: "test cases", hex: KIND_HEX.test_case, count: stats.cases?.length ?? null, text: "四种黑盒方法从约束确定性推导，预期只来自约束。" },
    { key: "exe", title: "执行", en: "executions", hex: KIND_HEX.execution, count: executed, text: "最近一次运行中实际执行（未跳过）的用例数。" },
    { key: "def", title: "缺陷", en: "defects", hex: KIND_HEX.defect, count: defects, text: "只有失败才产生缺陷；含已撤销和已关闭的。" },
  ];

  return (
    <div className="grid gap-10 pt-10 lg:grid-cols-[1fr_1.05fr] lg:items-center">
      <section className="relative">
        <div className="pointer-events-auto absolute -inset-x-4 -inset-y-10 -z-10 md:-inset-x-8 opacity-70" aria-hidden="true">
          <DotGrid dotSize={4} gap={22} baseColor="#DCD9E8" activeColor={SIGNAL_HEX} proximity={110} shockRadius={180} shockStrength={4} />
        </div>
        <p className="eyebrow text-lg">requirement-driven, fully traceable black-box testing</p>
        <SplitText
          text="需求进，结论出。"
          tag="h1"
          className="mt-4 font-display text-[clamp(2.8rem,5.6vw,5rem)] font-black leading-[1.05] tracking-tight text-ink"
          splitType="chars"
          delay={45}
          duration={0.7}
          textAlign="left"
        />
        <SplitText
          text="每一步都能追回来。"
          tag="h2"
          className="font-display text-[clamp(2.2rem,4.6vw,4rem)] font-bold leading-[1.1] tracking-tight text-ink2"
          splitType="chars"
          delay={45}
          duration={0.7}
          textAlign="left"
        />
        <p className="note mt-8 max-w-lg text-lg">
          大模型只负责起草，测试结论只来自人审过的约束。预期结果不由模型推测，也不由被测系统的响应反推。
        </p>

        <div className="mt-10 flex flex-wrap gap-3">
          <Link to="/flow" className="rounded-full bg-ink px-6 py-3 font-medium text-paper transition hover:bg-ink2">
            看七步流程
          </Link>
          <Link to="/report" className="rounded-full border border-ink/20 bg-panel px-6 py-3 font-medium text-ink transition hover:border-ink/50">
            看测试报告
          </Link>
        </div>

        <p className="mt-10 font-mono text-xs text-muted">
          baseline {source.baselineId} · {source.baselines.find((b) => b.id === source.baselineId)?.content_hash.slice(0, 12)}
        </p>
      </section>

      <section aria-label="追溯链图层">
        <svg viewBox="0 0 560 580" className="w-full" role="img" aria-label={layers.map((l) => `${l.title} ${l.count ?? "未知"}`).join("，")}>
          <defs>
            <pattern id="ov-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
              <line x1="0" y1="0" x2="0" y2="6" stroke="rgb(30 34 72 / 0.08)" strokeWidth="2" />
            </pattern>
          </defs>
          {/* 贯穿各层的追溯轴 */}
          <motion.line
            x1={200} y1={96} x2={200} y2={96 + GAP * 4 + D / 2}
            stroke={SIGNAL_HEX} strokeWidth="1.5" strokeDasharray="4 5"
            initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, delay: 0.6 }}
          />
          {[...layers].reverse().map((l, ri) => {
            const i = layers.length - 1 - ri;
            const lifted = hover === i;
            const cy = 96 + i * GAP;
            return (
              <motion.g
                key={l.key}
                initial={{ y: -i * GAP + 40, opacity: 0 }}
                animate={{ y: lifted ? -14 : 0, opacity: hover !== null && !lifted ? 0.45 : 1 }}
                transition={{ type: "spring", stiffness: 140, damping: 20, delay: hover === null ? 0.15 * i : 0 }}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                tabIndex={0}
                style={{ cursor: "default", outline: "none" }}
              >
                <Plate cx={200} cy={cy} hex={l.hex} />
                {/* 引线与标注 */}
                <line x1={200 + W / 2} y1={cy} x2={420} y2={cy} stroke={l.hex} strokeWidth="1" />
                <circle cx={200 + W / 2} cy={cy} r={3} fill={l.hex} />
                <text x={428} y={cy - 6} className="font-display" fontSize="34" fontWeight="600" fill={l.hex}>
                  {l.count ?? "—"}
                </text>
                <text x={428} y={cy + 16} fontSize="15" fill="rgb(30 34 72)" fontFamily="'Outfit Variable','Noto Sans SC Variable'">
                  {l.title}
                </text>
                <text x={470} y={cy + 16} fontSize="13" fontStyle="italic" fill="rgb(72 78 120)" fontFamily="'Instrument Serif'">
                  {l.en}
                </text>
              </motion.g>
            );
          })}
        </svg>
        <p className="note min-h-[3.5em] text-center">
          {hover === null ? "把光标移到某一层，看它代表什么。" : layers[hover].text}
        </p>
      </section>
    </div>
  );
}

function Plate({ cx, cy, hex }: { cx: number; cy: number; hex: string }) {
  const top = `M${cx - W / 2} ${cy} L${cx} ${cy - D / 2} L${cx + W / 2} ${cy} L${cx} ${cy + D / 2} Z`;
  const left = `M${cx - W / 2} ${cy} L${cx} ${cy + D / 2} L${cx} ${cy + D / 2 + T} L${cx - W / 2} ${cy + T} Z`;
  const right = `M${cx + W / 2} ${cy} L${cx} ${cy + D / 2} L${cx} ${cy + D / 2 + T} L${cx + W / 2} ${cy + T} Z`;
  return (
    <g>
      <path d={left} fill={hex} opacity={0.55} />
      <path d={right} fill={hex} opacity={0.8} />
      <path d={top} fill={`${hex}26`} stroke={hex} strokeWidth="1.5" />
      <path d={top} fill="url(#ov-hatch)" />
    </g>
  );
}
