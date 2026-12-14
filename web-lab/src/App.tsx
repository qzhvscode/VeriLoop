import { useEffect, useState } from "react";
import { NavLink, Route, Routes } from "react-router-dom";
import { ThemeSwitch } from "./components/uiverse/ThemeSwitch";
import { useSource } from "./lib/useSource";
import { BoardPage } from "./pages/BoardPage";
import { FlowPage } from "./pages/FlowPage";
import { HomePage } from "./pages/HomePage";
import { TracePage } from "./pages/TracePage";

const NAV = [
  { to: "/", label: "闭环" },
  { to: "/flow", label: "流水线" },
  { to: "/board", label: "看板" },
  { to: "/trace", label: "追溯" },
];

function initialDark(): boolean {
  const saved = localStorage.getItem("lab-theme");
  if (saved) return saved === "dark";
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}

export function App() {
  const [dark, setDark] = useState(initialDark);
  const source = useSource();

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("lab-theme", dark ? "dark" : "light");
  }, [dark]);

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-line bg-paper/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-3 px-6 py-3">
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-semibold tracking-tight">VeriLoop</span>
            <span className="text-sm text-muted">展台</span>
          </div>
          <nav aria-label="主导航" className="flex gap-1">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                className={({ isActive }) =>
                  `rounded-full px-4 py-1.5 text-sm transition-colors ${
                    isActive ? "bg-signal text-paper" : "text-muted hover:text-ink"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-6">
            {source.baselines.length > 0 && (
              <label className="flex items-center gap-2 text-sm text-muted">
                基线
                <select
                  className="rounded-md border border-line bg-panel px-2 py-1 font-mono text-ink"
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
            <SourceBadge status={source.status} />
            <ThemeSwitch dark={dark} onChange={setDark} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 pb-24">
        <Routes>
          <Route path="/" element={<HomePage source={source} dark={dark} />} />
          {/* 以基线为 key：切换基线时重置所选的测试运行，避免拿旧运行去查新基线 */}
          <Route
            path="/board"
            element={<BoardPage key={source.baselineId ?? "none"} source={source} dark={dark} />}
          />
          <Route path="/flow" element={<FlowPage source={source} />} />
          <Route path="/trace" element={<TracePage source={source} />} />
        </Routes>
      </main>

      <footer className="border-t border-line py-6 text-center text-xs text-muted">
        只读展示，不发起推导、执行或任何修改。动画组件来自 React Bits 与 Uiverse，许可见 THIRD_PARTY_NOTICES.md。
      </footer>
    </div>
  );
}

function SourceBadge({ status }: { status: string }) {
  const text: Record<string, string> = {
    loading: "连接中",
    ready: "已连接",
    empty: "无数据",
    offline: "后端未连接",
  };
  const tone = status === "ready" ? "bg-pass" : status === "loading" ? "bg-warn" : "bg-fail";
  return (
    <span className="flex items-center gap-2 text-sm text-muted" role="status">
      <span className={`h-2 w-2 rounded-full ${tone}`} aria-hidden="true" />
      {text[status]}
    </span>
  );
}
