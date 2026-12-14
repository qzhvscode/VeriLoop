import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import { useQuery, type Source } from "../lib/useSource";
import { PageState } from "./BoardPage";

/**
 * 业务流程的形象化展示：一条"需求流水线"。
 * 一个数据包从需求文档出发，依次经过七个工位，每个工位标出它在当前基线上的真实产出；
 * 第 07 步沿下方回路回到第 04 步，表示变更后只回归受影响的用例。
 * 画法借鉴 diagram-design：单线、无阴影、文字在图内；颜色沿用五类追溯对象的语义色。
 */

type Tone = "kreq" | "kcon" | "kcase" | "kexe" | "kdef" | "signal";

interface Station {
  no: string;
  title: string;
  tone: Tone;
  icon: ReactNode;
  who: string;
  detail: string;
}

const X0 = 80;
const GAP = 140;
const Y = 190;
const xOf = (i: number) => X0 + i * GAP;

const STATIONS: Station[] = [
  {
    no: "01", title: "导入需求", tone: "kreq", who: "需求分析员",
    detail: "需求文档按编号切成条目。每条需求是追溯图的起点，后面所有产物都能追回到它。",
    icon: <path d="M-10 -13h14l6 6v20h-20z M4 -13v6h6 M-6 -2h12 M-6 3h12 M-6 8h8" />,
  },
  {
    no: "02", title: "抽取约束", tone: "kcon", who: "大模型，可选",
    detail: "大模型只起草约束模型：值域、判定规则、状态机。它的输出一律是草稿，不直接进入基线。",
    icon: <path d="M-13 -11h26l-10 12v11l-6 -3v-8z" />,
  },
  {
    no: "03", title: "评审成基线", tone: "kcon", who: "需求分析员、项目负责人",
    detail: "人逐条评审约束，通过后冻结为基线并记录内容哈希。基线只读，改动必须走变更请求。",
    icon: <path d="M-10 -2h20v14h-20z M-6 -2v-5a6 6 0 0 1 12 0v5 M0 3v4" />,
  },
  {
    no: "04", title: "推导用例", tone: "kcase", who: "系统",
    detail: "等价类、边界值、判定表、状态转换四种方法从约束确定性推导用例，预期结果只来自约束。",
    icon: <path d="M-12 -12h10v10h-10z M2 -12h10v10h-10z M-12 2h10v10h-10z M2 2h10v10h-10z" />,
  },
  {
    no: "05", title: "执行判定", tone: "kexe", who: "系统、被测系统",
    detail: "每条用例先复位环境、设定时钟，再提交输入，把响应与预期比对，给出六类结论之一。",
    icon: <path d="M-8 -12l18 12l-18 12z" />,
  },
  {
    no: "06", title: "追溯度量", tone: "signal", who: "系统",
    detail: "需求、约束、用例、执行、缺陷连成一张图。覆盖率按定义自动计算，只有失败才产生缺陷。",
    icon: <path d="M-11 8a3 3 0 1 0 .1 0 M0 -10a3 3 0 1 0 .1 0 M11 6a3 3 0 1 0 .1 0 M-9 6l8 -13 M2 -5l8 9" />,
  },
  {
    no: "07", title: "变更回归", tone: "kdef", who: "项目负责人",
    detail: "需求变更产生新基线。比较两条基线找出受影响的用例，只回归这一部分，再回到第 04 步。",
    icon: <path d="M-8 -12v24 M-8 -4c0 6 16 2 16 10 M-8 -12a3 3 0 1 0 .1 0 M8 8a3 3 0 1 0 .1 0" />,
  },
];

const STEP_MS = 850;

export function FlowPage({ source }: { source: Source }) {
  const reduce = useReducedMotion();
  const baselineId = source.baselineId;
  const cases = useQuery(baselineId ? () => api.testCases(baselineId) : null, [baselineId]);
  const runs = useQuery(baselineId ? () => api.runs(baselineId) : null, [baselineId]);
  const metrics = useQuery(baselineId ? () => api.metrics(baselineId) : null, [baselineId]);

  const [reached, setReached] = useState(reduce ? STATIONS.length - 1 : -1);
  const [selected, setSelected] = useState(0);
  const [play, setPlay] = useState(0);

  // 数据包走完一遍就停，不做持续循环；"重播"按钮重新走一遍
  useEffect(() => {
    if (reduce) {
      setReached(STATIONS.length - 1);
      return;
    }
    setReached(-1);
    let i = -1;
    const timer = window.setInterval(() => {
      i += 1;
      setReached(i);
      if (i >= STATIONS.length - 1) window.clearInterval(timer);
    }, STEP_MS);
    return () => window.clearInterval(timer);
  }, [play, reduce]);

  if (!baselineId || !source.model) return <PageState source={source} />;

  const latest = runs.data?.at(-1);
  const baseline = source.baselines.find((b) => b.id === baselineId);
  const outputs = [
    `${source.model.requirement_count} 条需求`,
    `${source.model.item_count} 个约束条目`,
    `${baselineId} · ${baseline?.content_hash.slice(0, 8) ?? ""}`,
    cases.data ? `${cases.data.length} 条用例` : "读取中",
    latest ? `${latest.counts.PASS} 通过 · ${latest.counts.FAIL} 失败` : "尚无执行",
    metrics.data
      ? `需求覆盖 ${metrics.data.requirement_coverage.design.covered}/${metrics.data.requirement_coverage.design.total}`
      : "读取中",
    `${source.baselines.length} 条基线`,
  ];
  const station = STATIONS[selected];
  const packetIndex = Math.max(reached, 0);

  return (
    <div className="pt-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">需求流水线</h1>
          <p className="mt-2 max-w-2xl text-muted">
            一条需求从文档出发，经过七个工位变成可复查的测试结论。每个工位下方是它在基线
            <span className="mx-1 font-mono text-ink">{baselineId}</span>上的实际产出，点工位看说明。
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPlay((p) => p + 1)}
          className="rounded-full border border-line px-4 py-1.5 text-sm hover:border-ink"
        >
          重播
        </button>
      </div>

      <div className="mt-8 overflow-x-auto rounded-2xl border border-line bg-panel">
        <svg
          viewBox="0 0 1000 385"
          className="min-w-[760px]"
          role="group"
          aria-label="七步业务流程图"
        >
          <defs>
            <marker id="flow-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0L10 5L0 10z" fill="rgb(var(--muted))" />
            </marker>
          </defs>

          {/* 主干：已走过的部分用强调色覆盖 */}
          <line x1={xOf(0)} y1={Y} x2={xOf(6)} y2={Y} stroke="rgb(var(--line))" strokeWidth="3" />
          <path
            d={`M${xOf(0)} ${Y}H${xOf(6)}`}
            pathLength={1}
            fill="none"
            stroke="rgb(var(--signal))"
            strokeWidth="3"
            strokeDasharray="1"
            className="transition-[stroke-dashoffset] duration-[850ms] ease-in-out motion-reduce:transition-none"
            style={{ strokeDashoffset: 1 - packetIndex / 6 }}
          />

          {/* 回归回路：07 回到 04 */}
          <path
            d={`M${xOf(6)} ${Y + 76} C ${xOf(6)} 350, ${xOf(3)} 350, ${xOf(3)} ${Y + 78}`}
            fill="none"
            stroke="rgb(var(--muted))"
            strokeWidth="1.5"
            strokeDasharray="5 5"
            markerEnd="url(#flow-arrow)"
          />
          <text x={(xOf(3) + xOf(6)) / 2} y={362} textAnchor="middle" fontSize="13" fill="rgb(var(--muted))">
            变更后只回归受影响的用例
          </text>

          {STATIONS.map((s, i) => {
            const on = i <= reached;
            const color = `rgb(var(--${toneVar(s.tone)}))`;
            return (
              <g
                key={s.no}
                transform={`translate(${xOf(i)} ${Y})`}
                role="button"
                tabIndex={0}
                aria-label={`${s.no} ${s.title}：${outputs[i]}`}
                aria-pressed={selected === i}
                onClick={() => setSelected(i)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelected(i);
                  }
                }}
                className="cursor-pointer outline-none [&:focus-visible>circle:first-child]:stroke-[rgb(var(--signal))]"
              >
                <text y={-66} textAnchor="middle" fontSize="12" fontFamily="monospace" fill={color}>
                  {s.no}
                </text>
                <text y={-48} textAnchor="middle" fontSize="15" fontWeight="600" fill="rgb(var(--ink))">
                  {s.title}
                </text>
                <circle
                  r="36"
                  fill="rgb(var(--panel))"
                  stroke={selected === i ? "rgb(var(--ink))" : "rgb(var(--line))"}
                  strokeWidth={selected === i ? 2.5 : 1.5}
                />
                <motion.circle
                  r="30"
                  initial={false}
                  animate={{ opacity: on ? 1 : 0.12 }}
                  transition={{ duration: 0.3 }}
                  fill={color}
                />
                <g
                  stroke={on ? "rgb(var(--panel))" : "rgb(var(--muted))"}
                  fill="none"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {s.icon}
                </g>
                <text y={60} textAnchor="middle" fontSize="12.5" fill="rgb(var(--muted))">
                  {outputs[i]}
                </text>
              </g>
            );
          })}

          {/* 数据包 */}
          <g
            className="transition-[transform,opacity] duration-[850ms] ease-in-out motion-reduce:transition-none"
            style={{ transform: `translateX(${xOf(packetIndex)}px)`, opacity: reached >= 0 ? 1 : 0 }}
          >
            <rect x={-9} y={Y - 106} width={18} height={14} rx={3} fill="rgb(var(--signal))" />
            <line x1={0} y1={Y - 92} x2={0} y2={Y - 82} stroke="rgb(var(--signal))" strokeWidth="2" />
          </g>
        </svg>
      </div>

      <section
        aria-live="polite"
        className="mt-6 grid gap-6 rounded-2xl border border-line bg-panel p-6 md:grid-cols-[12rem_1fr]"
      >
        <div>
          <div className="font-mono text-sm" style={{ color: `rgb(var(--${toneVar(station.tone)}))` }}>{station.no}</div>
          <h2 className="mt-1 text-2xl font-semibold">{station.title}</h2>
          <p className="mt-2 text-sm text-muted">{station.who}</p>
        </div>
        <div>
          <p className="leading-relaxed">{station.detail}</p>
          <p className="mt-4 font-mono text-sm text-muted">当前产出：{outputs[selected]}</p>
        </div>
      </section>

      <Legend />
    </div>
  );
}

function toneVar(t: Tone) {
  return t === "signal" ? "signal" : `k-${t.slice(1)}`;
}

export const KIND_LEGEND: { tone: Tone; label: string }[] = [
  { tone: "kreq", label: "需求" },
  { tone: "kcon", label: "约束与基线" },
  { tone: "kcase", label: "用例" },
  { tone: "kexe", label: "执行" },
  { tone: "kdef", label: "缺陷与变更" },
];

function Legend() {
  return (
    <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted" aria-label="颜色图例">
      {KIND_LEGEND.map((k) => (
        <li key={k.tone} className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-sm" style={{ background: `rgb(var(--${toneVar(k.tone)}))` }} />
          {k.label}
        </li>
      ))}
    </ul>
  );
}
