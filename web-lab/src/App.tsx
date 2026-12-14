import { useEffect } from "react";
import { Route, Routes, useLocation, useNavigate } from "react-router-dom";
import ClickSpark from "./components/reactbits/ClickSpark";
import GooeyNav from "./components/reactbits/GooeyNav";
import { useSource } from "./lib/useSource";
import { BoardPage } from "./pages/BoardPage";
import { GraphPage } from "./pages/GraphPage";
import { HomePage } from "./pages/HomePage";
import { LoopPage } from "./pages/LoopPage";

/**
 * v0.2「观测站」：深色电影感版本。v0.1 简洁版见标签 web-lab-v0.1。
 * 仍然只读：所有数据来自 GET 接口。
 */
const NAV = [
  { to: "/", label: "序章" },
  { to: "/loop", label: "闭环" },
  { to: "/graph", label: "追溯星图" },
  { to: "/board", label: "仪表" },
];

export function App() {
  const source = useSource();
  const location = useLocation();
  const navigate = useNavigate();
  const active = Math.max(
    0,
    NAV.findIndex((n) => (n.to === "/" ? location.pathname === "/" : location.pathname.startsWith(n.to))),
  );

  useEffect(() => {
    document.documentElement.classList.remove("dark");
  }, []);

  return (
    <ClickSpark sparkColor={["#F2622E", "#00A8D6", "#F0A000", "#7C5CFF"]} sparkCount={10} sparkRadius={22}>
      <div className="min-h-[100dvh]">
        <header className="pointer-events-none fixed inset-x-0 top-0 z-40">
          <div className="mx-auto flex max-w-[1400px] items-center gap-6 px-6 py-4">
            <div className="pointer-events-auto flex items-baseline gap-2">
              <span className="text-lg font-semibold tracking-tight">VeriLoop</span>
              <span className="hud-label">observatory</span>
            </div>
            <div className="pointer-events-auto mx-auto">
              <GooeyNav
                items={NAV.map((n) => ({ label: n.label }))}
                activeIndex={active}
                onChange={(i) => navigate(NAV[i].to)}
                theme="light"
                size="sm"
                colors={["#F2622E", "#00A8D6", "#F0A000", "#16B364"]}
              />
            </div>
            <div className="pointer-events-auto flex items-center gap-4">
              {source.baselines.length > 0 && (
                <label className="glass flex items-center gap-2 rounded-full px-3 py-1.5 text-sm text-muted">
                  基线
                  <select
                    className="bg-transparent font-mono text-ink outline-none"
                    value={source.baselineId ?? ""}
                    onChange={(e) => source.setBaselineId(e.target.value)}
                  >
                    {source.baselines.map((b) => (
                      <option key={b.id} value={b.id} className="bg-panel">
                        {b.id}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <span className="flex items-center gap-2 text-xs text-muted" role="status">
                <span
                  className={`h-2 w-2 rounded-full ${source.status === "ready" ? "bg-pass shadow-[0_0_10px_rgb(var(--pass))]" : "bg-fail"}`}
                  aria-hidden="true"
                />
                {source.status === "ready" ? "在线" : source.status === "loading" ? "连接中" : "离线"}
              </span>
            </div>
          </div>
        </header>

        <Routes>
          <Route path="/" element={<HomePage source={source} />} />
          <Route path="/loop" element={<LoopPage source={source} />} />
          <Route path="/graph" element={<GraphPage source={source} />} />
          <Route path="/board" element={<BoardPage key={source.baselineId ?? "none"} source={source} />} />
        </Routes>
      </div>
    </ClickSpark>
  );
}
