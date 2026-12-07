import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { OverviewPage } from "./OverviewPage";
import * as modelsApi from "@/api/models";
import * as metricsApi from "@/api/metrics";
import * as runsApi from "@/api/runs";
import { modelLabel, runLabel, shortTime } from "@/utils/labels";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const counts = {
  PASS: 8,
  FAIL: 1,
  ERROR: 0,
  BLOCKED: 1,
  INCONCLUSIVE: 0,
  SKIPPED: 2,
  pending: 0,
};

const model: modelsApi.ModelSummary = {
  id: "4662153f-e248-4978-80c5-fc5c5e48df9d",
  imported_at: "2026-11-20T08:30:00Z",
  requirement_count: 12,
  item_count: 40,
  review_counts: {},
  latest_baseline_id: "TL-B2",
};

const ratio = (covered: number, total: number) => ({
  covered,
  total,
  ratio: null,
  definition: "",
});

const metrics = {
  baseline_id: "TL-B2",
  run_id: "run-1",
  requirement_coverage: { design: ratio(12, 12), execution: ratio(9, 12) },
  method_coverage: [],
  verdicts: counts,
  verdicts_definition: null,
  defects: {
    created_in_run: 1,
    open: 1,
    by_status: { 待确认: 1, 已确认: 0, 已撤销: 0, 已关闭: 0 },
    definition: "",
  },
  previous: null,
} as unknown as metricsApi.MetricsResponse;

const run = {
  id: "abcd1234-0000",
  baseline_id: "TL-B2",
  mode: "deterministic",
  executor: "adapter",
  target: "http://127.0.0.1:8100",
  started_at: "2026-11-21T09:00:00Z",
  finished_at: "2026-11-21T09:01:00Z",
  status: "completed",
  selected_case_ids: [],
  corrected_count: 0,
  counts,
  skipped: [],
} as unknown as runsApi.TestRun;

describe("OverviewPage", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  const render = async () => {
    await act(async () => {
      root.render(
        <MemoryRouter>
          <OverviewPage />
        </MemoryRouter>
      );
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
  };

  it("用最新基线的度量填充统计卡片，只发 GET", async () => {
    vi.spyOn(modelsApi, "listModels").mockResolvedValue([model]);
    const metricsSpy = vi.spyOn(metricsApi, "getBaselineMetrics").mockResolvedValue(metrics);
    vi.spyOn(runsApi, "listBaselineRuns").mockResolvedValue([run]);
    const startSpy = vi.spyOn(runsApi, "startRun");

    await render();

    expect(metricsSpy).toHaveBeenCalledWith("TL-B2");
    expect(startSpy).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="overview-fail"]')?.textContent).toBe("1");
    expect(container.querySelector('[data-testid="overview-coverage"]')?.textContent).toBe("75.0%");
    // PASS 8 ÷ (8 + 1 + 0 + 1 + 0) = 80%，SKIPPED 不计入分母
    expect(container.querySelector('[data-testid="overview-pass"]')?.textContent).toBe("80.0%");
    expect(container.textContent).toContain(runLabel(run));
    expect(container.textContent).not.toContain("4662153f");
  });

  it("没有已建基线的模型时显示 “--”，不显示示例数字", async () => {
    vi.spyOn(modelsApi, "listModels").mockResolvedValue([{ ...model, latest_baseline_id: null }]);
    const metricsSpy = vi.spyOn(metricsApi, "getBaselineMetrics");

    await render();

    expect(metricsSpy).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="overview-fail"]')?.textContent).toBe("--");
    expect(container.textContent).toContain("尚无已建基线的模型");
  });

  it("加载失败时显示错误并可重试", async () => {
    vi.spyOn(modelsApi, "listModels").mockRejectedValue(new Error("网络不可达"));

    await render();

    expect(container.querySelector('[role="alert"]')?.textContent).toContain("网络不可达");
  });
});

describe("labels", () => {
  it("模型标签不含 UUID，包含需求数与基线", () => {
    const label = modelLabel(model);
    expect(label).toContain("12 条需求");
    expect(label).toContain("最新 TL-B2");
    expect(label).not.toContain("4662153f");
    expect(modelLabel({ ...model, latest_baseline_id: null })).toContain("未封版");
  });

  it("时间无法解析时原样返回，缺失时显示时间未知", () => {
    expect(shortTime("not-a-date")).toBe("not-a-date");
    expect(shortTime(null)).toBe("时间未知");
    expect(shortTime("2026-11-21T09:00:00Z")).toMatch(/^\d{2}-\d{2} \d{2}:\d{2}$/);
  });

  it("脚本运行在标签中注明", () => {
    expect(runLabel({ ...run, executor: "script" })).toContain("脚本");
    expect(runLabel(run)).toContain("#abcd");
  });
});
