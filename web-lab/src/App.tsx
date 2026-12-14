import { NavLink, Route, Routes } from "react-router-dom";
import { useSource } from "./lib/useSource";
import { FlowPage } from "./pages/FlowPage";
import { OverviewPage } from "./pages/OverviewPage";
import { ReportPage } from "./pages/ReportPage";
import { TracePage } from "./pages/TracePage";

/**
 * v0.3「实验记录本」：介于 v0.1（简洁）与 v0.2（炫目）之间。
 * 旧版本见标签 web-lab-v0.1、web-lab-v0.2。仍然只读：所有数据来自 GET 接口。
 */
const NAV = [
  { to: "/", no: "I", label: "概览", en: "Overview" },
  { to: "/flow", no: "II", label: "流程", en: "Swimlanes" },
  { to: "/trace", no: "III", label: "流向", en: "Trace flow" },
  { to: "/report", no: "IV", label: "报表", en: "Report" },
];

export function App() {
  const source = useSource();

  return (
    <div className="min-h-[100dvh]">
      <header className="sticky top-0 z-30 border-b border-line bg-paper/85 backdrop-blur">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center gap-x-10 gap-y-3 px-8 py-4">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-2xl font-semibold tracking-tight text-ink [font-variation-settings:'opsz'_72,'SOFT'_100]">
              VeriLoop
            </span>
            <span className="eyebrow">a lab notebook</span>
          </div>

          <nav aria-label="主导航" className="flex gap-1">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.to === "/"}
                className={({ isActive }) =>
                  `group relative flex items-baseline gap-2 px-3 py-2 transition-colors ${
                    isActive ? "text-ink" : "text-muted hover:text-ink2"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span className="font-display text-sm italic text-signal">{n.no}</span>
                    <span className="font-medium">{n.label}</span>
                    <span
                      className={`absolute inset-x-3 -bottom-[17px] h-[2px] rounded-full bg-signal transition-transform duration-300 ${
                        isActive ? "scale-x-100" : "scale-x-0 group-hover:scale-x-50"
                      }`}
                    />
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-5">
            {source.baselines.length > 0 && (
              <label className="flex items-center gap-2 text-sm text-ink2">
                <span className="eyebrow !text-sm">baseline</span>
                <select
                  className="rounded-lg border border-line bg-panel px-2 py-1 font-mono text-sm text-ink"
                  value={source.baselineId ?? ""}
                  onChange={(e) => source.setBaselineId(e.target.value)}
                >
                  {source.baselines.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.id}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <span className="flex items-center gap-2 text-sm text-ink2" role="status">
              <span className={`h-2 w-2 rounded-full ${source.status === "ready" ? "bg-pass" : source.status === "loading" ? "bg-warn" : "bg-fail"}`} aria-hidden="true" />
              {source.status === "ready" ? "已连接" : source.status === "loading" ? "连接中" : "后端未连接"}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1320px] px-8 pb-24">
        <Routes>
          <Route path="/" element={<OverviewPage source={source} />} />
          <Route path="/flow" element={<FlowPage source={source} />} />
          <Route path="/trace" element={<TracePage source={source} />} />
          <Route path="/report" element={<ReportPage key={source.baselineId ?? "none"} source={source} />} />
        </Routes>
      </main>

      <footer className="border-t border-line py-8 text-center">
        <p className="note text-sm">只读展示，不发起推导、执行或任何修改。组件来自 React Bits 与 Uiverse，许可见 THIRD_PARTY_NOTICES.md。</p>
      </footer>
    </div>
  );
}

/** 页面标题：罗马序号 + 粗宋中文标题 + 英文斜体副题 + 楷体导语 */
export function PageHead({ no, title, en, lead }: { no: string; title: string; en: string; lead: string }) {
  return (
    <div className="pb-10 pt-14">
      <div className="flex items-baseline gap-4">
        <span className="font-display text-5xl italic text-signal [font-variation-settings:'opsz'_144,'WONK'_1]">{no}</span>
        <h1 className="font-display text-5xl font-black tracking-tight text-ink">{title}</h1>
        <span className="eyebrow !text-xl">{en}</span>
      </div>
      <p className="note mt-4 max-w-2xl text-lg">{lead}</p>
    </div>
  );
}
