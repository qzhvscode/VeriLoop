import * as echarts from "echarts";
import { useEffect, useRef } from "react";

/** 统一主题：与 v0.3 的墨色、字体和语义色一致 */
const FONT = '"Outfit Variable","Noto Sans SC Variable",sans-serif';
echarts.registerTheme("lab", {
  color: ["#0C9CC4", "#7B61E8", "#D99A0B", "#E2486F", "#1F9D5C", "#EA5A26", "#8A8FB0"],
  backgroundColor: "transparent",
  textStyle: { fontFamily: FONT, color: "#1E2248" },
  title: { textStyle: { fontFamily: '"Fraunces Variable","Noto Serif SC Variable",serif', color: "#1E2248" } },
  legend: { textStyle: { color: "#484E78" } },
  categoryAxis: { axisLine: { lineStyle: { color: "#C9C7D8" } }, axisLabel: { color: "#484E78" }, splitLine: { lineStyle: { color: "#ECEAF3" } } },
  valueAxis: { axisLine: { lineStyle: { color: "#C9C7D8" } }, axisLabel: { color: "#484E78" }, splitLine: { lineStyle: { color: "#ECEAF3" } } },
  timeAxis: { axisLabel: { color: "#484E78" }, splitLine: { lineStyle: { color: "#ECEAF3" } } },
  tooltip: { backgroundColor: "rgba(255,255,255,0.96)", borderColor: "#E2E0EC", textStyle: { color: "#1E2248", fontFamily: FONT } },
});

export function EChart({
  option,
  height = 320,
  onClick,
  className = "",
  renderer = "canvas",
}: {
  option: echarts.EChartsOption;
  height?: number | string;
  onClick?: (params: echarts.ECElementEvent) => void;
  className?: string;
  renderer?: "canvas" | "svg";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  const clickRef = useRef(onClick);
  clickRef.current = onClick;

  useEffect(() => {
    if (!ref.current) return;
    const c = echarts.init(ref.current, "lab", { renderer });
    chart.current = c;
    c.on("click", (p) => clickRef.current?.(p as echarts.ECElementEvent));
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      c.dispose();
      chart.current = null;
    };
  }, [renderer]);

  useEffect(() => {
    chart.current?.setOption({ animationDuration: 700, ...option }, true);
  }, [option]);

  return <div ref={ref} className={className} style={{ height, width: "100%" }} />;
}
