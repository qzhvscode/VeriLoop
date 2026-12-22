import { Link, NavLink, Route, Routes } from "react-router-dom";
import { version } from "../package.json";
import { useWorkbench } from "./lib/workbench";
import { useSource } from "./lib/useSource";
import { STEPS } from "./lib/useStats";
import { FlowPage } from "./pages/FlowPage";
import { OverviewPage } from "./pages/OverviewPage";
import { ReportPage } from "./pages/ReportPage";
import { TracePage } from "./pages/TracePage";
import { RequirementsPage } from "./pages/work/RequirementsPage";
import { ConstraintsPage } from "./pages/work/ConstraintsPage";
import { CasesPage } from "./pages/work/CasesPage";
import { RunsPage } from "./pages/work/RunsPage";
import { DefectsPage } from "./pages/work/DefectsPage";
import { ChangePage } from "./pages/work/ChangePage";
import { MethodsPage } from "./pages/work/MethodsPage";
import { AnalysisPage } from "./pages/AnalysisPage";
import { FullReportPage } from "./pages/FullReportPage";
import { ReplayPage } from "./pages/ReplayPage";

/**
 * v0.4「工作台」：在 v0.3 实验记录本的视觉上，把七步流程做成可操作的页面。
 * 展示页（I–IV）只读；工作台（01–07）通过后端正式接口完成导入、评审、建基线、推导、执行、修正、确认与变更。
 */
const SHOW = [
  { to: "/", no: "I", label: "概览" },
  { to: "/flow", no: "II", label: "流程" },
  { to: "/trace", no: "III", label: "流向" },
  { to: "/report", no: "IV", label: "报表" },
  { to: "/analysis", no: "V", label: "分析" },
  { to: "/replay", no: "VI", label: "回放" },
];

const WORK = [
  { to: "/w/requirements", no: "01", label: "需求", hex: STEPS[0].hex },
  { to: "/w/constraints", no: "02–03", label: "约束与基线", hex: STEPS[1].hex },
  { to: "/w/cases", no: "04", label: "用例与脚本", hex: STEPS[3].hex },
  { to: "/w/methods", no: "04+", label: "自定义方法", hex: "#EA5A26" },
  { to: "/w/runs", no: "05", label: "执行判定", hex: STEPS[4].hex },
  { to: "/w/defects", no: "06", label: "缺陷与覆盖", hex: STEPS[5].hex },
  { to: "/w/change", no: "07", label: "变更回归", hex: STEPS[6].hex },
];

export function App() {
  const wb = useWorkbench();
  const source = useSource();

  return (
    <div className="min-h-[100dvh]">
      <header className="sticky top-0 z-30 border-b print:hidden border-line bg-paper/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-4 md:flex-nowrap xl:gap-x-6 xl:px-8">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-2xl font-semibold tracking-tight text-ink [font-variation-settings:'opsz'_72,'SOFT'_100]">VeriLoop</span>
            <span className="eyebrow hidden whitespace-nowrap min-[1400px]:inline">a lab notebook · workbench</span>
          </div>

          <nav aria-label="展示" className="flex max-w-full shrink-0 overflow-x-auto xl:gap-1">
            {SHOW.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.to === "/" || n.to === "/report"} className={({ isActive }) => `flex shrink-0 items-baseline gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-sm transition xl:px-3 ${isActive ? "bg-ink text-paper" : "text-muted hover:text-ink"}`}>
                <span className="hidden font-display italic opacity-70 lg:inline">{n.no}</span>
                {n.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex min-w-0 items-center gap-2 text-sm text-ink2 xl:gap-4">
            {wb.models.length > 1 && (
              <select className="w-24 min-w-0 rounded-lg border border-line bg-panel px-2 py-1 font-mono text-xs xl:w-40" value={wb.model?.id ?? ""} onChange={(e) => wb.setModelId(e.target.value)} aria-label="模型">
                {wb.models.map((m) => (
                  <option key={m.id} value={m.id}>{m.id.slice(0, 8)} · {m.requirement_count} 条需求</option>
                ))}
              </select>
            )}
            {source.baselines.length > 0 && (
              <label className="flex items-center gap-2">
                <span className="eyebrow hidden !text-sm xl:inline">baseline</span>
                <select className="rounded-lg border border-line bg-panel px-2 py-1 font-mono text-sm text-ink" aria-label="基线" value={source.baselineId ?? ""} onChange={(e) => source.setBaselineId(e.target.value)}>
                  {source.baselines.map((b) => (
                    <option key={b.id} value={b.id}>{b.id}{b.derived ? "" : "（未推导）"}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="flex items-center gap-2">
              <span className="eyebrow hidden !text-sm xl:inline">operator</span>
              <input aria-label="操作人" className="w-20 min-w-0 rounded-lg border border-line bg-panel px-2 py-1 text-sm" placeholder="你的名字" value={wb.operator} onChange={(e) => wb.setOperator(e.target.value)} />
            </label>
            <span className="flex shrink-0 items-center gap-2 whitespace-nowrap" role="status">
              <span className={`h-2 w-2 rounded-full ${wb.status === "ready" || wb.status === "empty" ? "bg-pass" : wb.status === "loading" ? "bg-warn" : "bg-fail"}`} aria-hidden="true" />
              {wb.status === "offline" ? "后端未连接" : wb.status === "loading" ? "连接中" : "已连接"}
            </span>
          </div>
        </div>

        <nav aria-label="工作台七步" className="mx-auto mt-3 flex max-w-[1320px] overflow-x-auto px-4 xl:gap-1 xl:px-8">
          <span className="eyebrow hidden self-center pr-2 xl:inline">workbench</span>
          {WORK.map((n) => (
            <NavLink key={n.to} to={n.to} className={({ isActive }) => `group relative flex shrink-0 items-baseline gap-1 whitespace-nowrap px-1.5 pb-3 pt-1 text-sm transition-colors lg:gap-2 lg:px-3 lg:text-base ${isActive ? "text-ink" : "text-muted hover:text-ink2"}`}>
              {({ isActive }) => (
                <>
                  <span className="font-mono text-xs" style={{ color: n.hex }}>{n.no}</span>
                  <span className="font-medium">{n.label}</span>
                  <span className={`absolute inset-x-3 bottom-0 h-[3px] rounded-full transition-transform duration-300 ${isActive ? "scale-x-100" : "scale-x-0 group-hover:scale-x-50"}`} style={{ background: n.hex }} />
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-[1320px] px-4 pb-24 md:px-8">
        <Routes>
          <Route path="/" element={<OverviewPage key={wb.version} source={source} />} />
          <Route path="/flow" element={<FlowPage key={wb.version} source={source} />} />
          <Route path="/trace" element={<TracePage key={wb.version} source={source} />} />
          <Route path="/report" element={<ReportPage key={`${source.baselineId}-${wb.version}`} source={source} />} />
          <Route path="/w/requirements" element={<RequirementsPage />} />
          <Route path="/w/constraints" element={<ConstraintsPage />} />
          <Route path="/w/cases" element={<CasesPage />} />
          <Route path="/w/runs" element={<RunsPage />} />
          <Route path="/w/defects" element={<DefectsPage />} />
          <Route path="/w/change" element={<ChangePage />} />
          <Route path="/w/methods" element={<MethodsPage />} />
          <Route path="/analysis" element={<AnalysisPage />} />
          <Route path="/replay" element={<ReplayPage />} />
          <Route path="/report/full" element={<FullReportPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>

      <footer className="border-t border-line py-8 text-center">
        <p className="note text-sm">所有修改都通过后端正式接口完成。版本 {version}。组件来自 React Bits 与 Uiverse，许可见 THIRD_PARTY_NOTICES.md。</p>
      </footer>
    </div>
  );
}

function NotFoundPage() {
  return (
    <>
      <PageHead no="404" title="页面不存在" en="Not found" lead="地址可能写错了，或者页面已经移走。" />
      <Link to="/" className="text-signal hover:underline">返回概览</Link>
    </>
  );
}

/** 页面标题：序号 + 粗宋中文标题 + 英文斜体副题 + 楷体导语 */
export function PageHead({ no, title, en, lead, hex }: { no: string; title: string; en: string; lead: string; hex?: string }) {
  return (
    <div className="pb-8 pt-12">
      <div className="flex flex-wrap items-baseline gap-4">
        <span className="font-display text-5xl italic [font-variation-settings:'opsz'_144,'WONK'_1]" style={{ color: hex ?? "rgb(var(--signal))" }}>{no}</span>
        <h1 className="font-display text-5xl font-black tracking-tight text-ink">{title}</h1>
        <span className="eyebrow !text-xl">{en}</span>
      </div>
      <p className="note mt-4 max-w-3xl text-lg">{lead}</p>
    </div>
  );
}
