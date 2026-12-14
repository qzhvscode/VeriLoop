import { Link } from "react-router-dom";
import AnimatedContent from "../components/reactbits/AnimatedContent";
import Aurora from "../components/reactbits/Aurora";
import BlurText from "../components/reactbits/BlurText";
import CountUp from "../components/reactbits/CountUp";
import ShinyText from "../components/reactbits/ShinyText";
import SpotlightCard from "../components/reactbits/SpotlightCard";
import { Loader } from "../components/uiverse/Loader";
import type { Source } from "../lib/useSource";

const STEPS = [
  { no: "01", title: "导入需求", who: "需求分析员", text: "需求文档按编号切成条目，作为追溯的起点。" },
  { no: "02", title: "抽取约束", who: "大模型，可选", text: "大模型只起草约束模型，输出一律是草稿。" },
  { no: "03", title: "评审与基线", who: "需求分析员、项目负责人", text: "人逐条评审约束，通过后冻结为不可修改的基线。" },
  { no: "04", title: "推导用例", who: "系统", text: "四种黑盒方法由约束确定性推导，预期只来自约束。" },
  { no: "05", title: "执行与判定", who: "系统、被测系统", text: "复位、设时钟、提交输入，按六类结论判定。" },
  { no: "06", title: "追溯与度量", who: "系统", text: "需求、约束、用例、执行、缺陷连成一张图，自动计算覆盖率。" },
  { no: "07", title: "变更与回归", who: "项目负责人", text: "比较两条基线，只回归受影响的用例，然后回到第 04 步。" },
];

export function HomePage({ source, dark }: { source: Source; dark: boolean }) {
  return (
    <>
      <section className="relative isolate pb-16 pt-20 sm:pt-28">
        {/* 只在首页使用的背景：WebGL 极光，配色取五类追溯对象的语义色，减少动态效果时静止 */}
        <div className="pointer-events-none absolute inset-x-[-1.5rem] top-0 -z-10 h-[420px] overflow-hidden opacity-70" aria-hidden="true">
          <Aurora colorStops={dark ? ["#FABE46", "#A78BFA", "#38CFEB"] : ["#F2B33D", "#9D7BF0", "#3BC4DE"]} lightMode={!dark} amplitude={0.9} speed={0.6} />
        </div>
        <p className="mb-6 font-mono text-sm text-muted">需求驱动、全程可追溯的自动化测试</p>
        <h1 className="max-w-4xl text-4xl font-semibold leading-tight tracking-tight sm:text-6xl">
          <BlurText text="需求进，结论出，" animateBy="letters" delay={40} className="text-ink" />
          <BlurText text="每一步都能追回来。" animateBy="letters" delay={40} className="text-muted" />
        </h1>
        <p className="mt-8 max-w-2xl text-lg leading-relaxed text-muted">
          大模型可以起草，但测试结论只来自人审过的约束。
          <ShinyText
            text="预期结果不由模型推测，也不由被测系统的响应反推。"
            className="ml-1"
            color={dark ? "#9696a4" : "#646470"}
            shineColor={dark ? "#ffffff" : "#18181b"}
            speed={3.2}
          />
        </p>
        <LiveStrip source={source} />
      </section>

      <section aria-labelledby="loop-title">
        <h2 id="loop-title" className="mb-2 text-2xl font-semibold">
          七步闭环
        </h2>
        <p className="mb-8 text-muted">把光标移到卡片上看每一步由谁负责。</p>
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.no}>
              <AnimatedContent distance={40} duration={0.6} delay={(i % 3) * 0.08} className="h-full">
              <SpotlightCard
                theme={dark ? "dark" : "light"}
                className="h-full !rounded-2xl !p-6"
                spotlightColor={dark ? "rgba(96,165,250,0.22)" : "rgba(37,99,235,0.14)"}
              >
                <div className="flex items-baseline justify-between">
                  <span className="font-mono text-sm text-signal">{step.no}</span>
                  <span className="text-xs text-muted">{step.who}</span>
                </div>
                <h3 className="mt-4 text-xl font-semibold">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{step.text}</p>
              </SpotlightCard>
              </AnimatedContent>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

function LiveStrip({ source }: { source: Source }) {
  if (source.status === "loading") return <div className="mt-12"><Loader label="正在连接后端" /></div>;
  if (source.status !== "ready" || !source.model) {
    return (
      <p className="mt-12 text-sm text-muted">
        {source.status === "offline" ? `后端未连接：${source.error ?? ""}` : "后端没有已导入的模型。"}
      </p>
    );
  }
  const items = [
    { label: "条需求", value: source.model.requirement_count },
    { label: "个约束条目", value: source.model.item_count },
    { label: "条基线", value: source.baselines.length },
  ];
  return (
    <div className="mt-12 flex flex-wrap items-end gap-x-12 gap-y-6">
      {items.map((item) => (
        <div key={item.label}>
          <CountUp to={item.value} className="text-4xl font-semibold" duration={1.2} />
          <span className="ml-2 text-muted">{item.label}</span>
        </div>
      ))}
      <Link to="/flow" className="rounded-full bg-signal px-5 py-2 text-sm text-paper hover:opacity-90">
        看需求流水线
      </Link>
    </div>
  );
}
