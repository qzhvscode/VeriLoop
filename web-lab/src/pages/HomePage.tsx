import { Link } from "react-router-dom";
import Counter from "../components/reactbits/Counter";
import DecryptedText from "../components/reactbits/DecryptedText";
import LiquidEther from "../components/reactbits/LiquidEther";
import GradientText from "../components/reactbits/GradientText";
import ScrollStack, { ScrollStackItem } from "../components/reactbits/ScrollStack";
import TextType from "../components/reactbits/TextType";
import { KIND_HEX, SIGNAL_HEX, STEPS, useStats } from "../lib/useStats";
import type { Source } from "../lib/useSource";

export function HomePage({ source }: { source: Source }) {
  const stats = useStats(source.baselineId);
  const model = source.model;
  const baseline = source.baselines.find((b) => b.id === source.baselineId);
  const outputs = [
    model ? `${model.requirement_count} 条需求` : "—",
    model ? `${model.item_count} 个约束条目` : "—",
    baseline ? `${baseline.id} · ${baseline.content_hash.slice(0, 10)}` : "—",
    stats.cases ? `${stats.cases.length} 条用例` : "—",
    stats.latest
      ? `${stats.latest.counts.PASS} 通过 · ${stats.latest.counts.FAIL} 失败 · ${stats.latest.counts.BLOCKED} 前置未满足`
      : "这条基线还没有执行",
    stats.metrics
      ? `设计层面需求覆盖 ${stats.metrics.requirement_coverage.design.covered}/${stats.metrics.requirement_coverage.design.total}`
      : "—",
    `${source.baselines.length} 条基线`,
  ];

  return (
    <>
      {/* 序章：星系背景 + 左对齐标题 */}
      <section className="relative isolate flex min-h-[100dvh] items-center overflow-hidden">
        <div className="absolute inset-0 -z-10">
          <LiquidEther
            colors={[KIND_HEX.requirement, SIGNAL_HEX, KIND_HEX.defect, KIND_HEX.constraint, KIND_HEX.test_case]}
            lightMode
            backgroundColor="#f7f8fc"
            autoDemo
            autoSpeed={0.45}
            autoIntensity={2.4}
            mouseForce={22}
            cursorSize={110}
            resolution={0.5}
          />
          <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(90deg,rgb(var(--paper)/0.85)_0%,rgb(var(--paper)/0.35)_55%,transparent_100%)]" />
        </div>

        <div className="mx-auto grid w-full max-w-[1400px] gap-12 px-6 pt-24 lg:grid-cols-[1.3fr_1fr] lg:items-end">
          <div>
            <p className="hud-label mb-8">requirement-driven · fully traceable · black-box testing</p>
            <h1 className="text-[clamp(2.6rem,6.5vw,6rem)] font-semibold leading-[1.02] tracking-tight">
              <DecryptedText text="需求进，结论出，" animateOn="view" sequential speed={45} revealDirection="start" />
              <br />
              <span className="text-muted">
                <DecryptedText text="每一步都能追回来。" animateOn="view" sequential speed={45} revealDirection="start" />
              </span>
            </h1>
            <div className="mt-8 min-h-[2em] text-xl text-ink/80">
              <TextType
                text={[
                  "大模型只起草，结论只来自人审过的约束。",
                  "预期结果不由模型推测，也不由被测系统反推。",
                  "失败才算缺陷，环境问题单独判为环境错误。",
                  "需求一变，只回归受影响的那部分用例。",
                ]}
                typingSpeed={45}
                pauseDuration={2200}
                cursorCharacter="_"
                cursorColor={SIGNAL_HEX}
              />
            </div>
            <Link
              to="/loop"
              className="mt-10 inline-flex items-center gap-3 rounded-full bg-signal px-7 py-3 font-medium text-paper transition-transform hover:scale-[1.03] active:scale-[0.98]"
            >
              进入闭环
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </Link>
          </div>

          <dl className="glass grid grid-cols-2 gap-px overflow-hidden rounded-3xl">
            {[
              { k: "需求", v: model?.requirement_count ?? 0, c: KIND_HEX.requirement },
              { k: "约束条目", v: model?.item_count ?? 0, c: KIND_HEX.constraint },
              { k: "用例", v: stats.cases?.length ?? 0, c: KIND_HEX.test_case },
              { k: "执行通过", v: stats.latest?.counts.PASS ?? 0, c: KIND_HEX.execution },
            ].map((s) => (
              <div key={s.k} className="bg-white/50 p-6">
                <dt className="hud-label flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.c, boxShadow: `0 0 8px ${s.c}` }} />
                  {s.k}
                </dt>
                <dd className="mt-3">
                  <Counter value={s.v} fontSize={52} fontWeight={600} textColor="rgb(var(--ink))" />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* 七步闭环：滚动堆叠卡片 */}
      <section className="relative mx-auto max-w-[1100px] px-6 pt-16">
        <p className="hud-label">the loop</p>
        <h2 className="mt-3 text-4xl font-semibold tracking-tight">七个工位，一个闭环</h2>
        <p className="mt-3 max-w-xl text-muted">往下滚，卡片会一张张压上来。每张卡右下角是当前基线上的真实产出。</p>
        <ScrollStack useWindowScroll itemDistance={120} itemStackDistance={28} stackPosition="18%" baseScale={0.86}>
          {STEPS.map((s, i) => (
            <ScrollStackItem
              key={s.no}
              itemClassName="!h-[22rem] border border-black/5 !p-10 overflow-hidden !shadow-[0_30px_80px_-30px_rgba(40,50,90,0.35)]"
              style={{
                background: `radial-gradient(120% 140% at 100% 0%, ${s.hex}38 0%, transparent 60%), radial-gradient(80% 90% at 0% 100%, ${s.hex}14 0%, transparent 60%), #ffffff`,
              }}
            >
              <div className="flex h-full flex-col">
                <div className="flex items-baseline justify-between">
                  <span className="font-mono text-7xl font-semibold" style={{ color: s.hex, textShadow: `0 8px 30px ${s.hex}55` }}>
                    {s.no}
                  </span>
                  <span className="hud-label">{s.en}</span>
                </div>
                <h3 className="mt-4 text-3xl font-semibold">{s.title}</h3>
                <p className="mt-3 max-w-xl text-lg leading-relaxed text-ink/75">{s.text}</p>
                <div className="mt-auto flex items-end justify-between gap-4">
                  <span className="text-sm text-muted">{s.who}</span>
                  <span className="rounded-full border px-4 py-1.5 font-mono text-sm" style={{ borderColor: `${s.hex}66`, color: s.hex }}>
                    {outputs[i]}
                  </span>
                </div>
              </div>
            </ScrollStackItem>
          ))}
        </ScrollStack>
      </section>

      <section className="mx-auto flex min-h-[60vh] max-w-[1400px] flex-col items-start justify-center px-6 pb-24">
        <GradientText
          colors={[KIND_HEX.requirement, SIGNAL_HEX, KIND_HEX.defect, KIND_HEX.constraint, KIND_HEX.test_case]}
          animationSpeed={6}
          className="text-[clamp(2rem,5vw,4.5rem)] font-semibold leading-tight tracking-tight"
        >
          每一个结论，都能追回到一条需求。
        </GradientText>
        <div className="mt-10 flex gap-4">
          <Link to="/graph" className="glass rounded-full px-6 py-3 hover:border-black/20">打开追溯星图</Link>
          <Link to="/board" className="glass rounded-full px-6 py-3 hover:border-black/20">看仪表</Link>
        </div>
      </section>
    </>
  );
}
