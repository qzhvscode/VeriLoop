import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { MetricsPage } from "./MetricsPage";
import * as modelsApi from "@/api/models";
import * as metricsApi from "@/api/metrics";
import * as runsApi from "@/api/runs";
import { ApiError } from "@/api/client";

describe("MetricsPage 页面测试 (T15.5 第 4 条 / SPEC-008)", () => {
  let container: HTMLDivElement;
  let root: Root;

  const mockModel: modelsApi.ModelSummary = {
    id: "trainlab-m1",
    imported_at: "2026-11-28T10:00:00Z",
    requirement_count: 26,
    item_count: 36,
    review_counts: { approved: 36 },
    latest_baseline_id: "TL-B1",
  };

  const mockBaseline: modelsApi.BaselineSummary = {
    id: "TL-B1",
    parent: null,
    created_at: "2026-11-28T10:30:00Z",
    approved_by: "演示数据",
    change_request: null,
    content_hash: "hash-b1",
    derived: true,
    derived_at: "2026-11-28T11:00:00Z",
  };

  const flushPromises = async () => {
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
  };

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("模型列表为空时渲染规范引导空状态，绝不伪造指标数字", async () => {
    vi.spyOn(modelsApi, "listModels").mockResolvedValue([]);
    const metricsSpy = vi.spyOn(metricsApi, "getBaselineMetrics");

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/metrics"]}>
          <MetricsPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    expect(metricsSpy).not.toHaveBeenCalled();
    expect(container.textContent).toContain("暂无可用的约束模型");
    expect(container.textContent).not.toContain("ECharts 环形图");
  });

  it("没有可用运行时（UC14 扩展 1a）只显示设计层面覆盖率并说明原因，同时展示基线存量缺陷", async () => {
    const designOnlyMetrics: metricsApi.MetricsResponse = {
      baseline_id: "TL-B1",
      run_id: null,
      requirement_coverage: {
        design: {
          covered: 26,
          total: 26,
          ratio: "1.0000",
          definition: "基线中至少有一条推导用例的需求数 ÷ 基线需求总数",
        },
        execution: null,
      },
      method_coverage: [
        {
          key: "partition",
          method: "ECP",
          item: "划分",
          design: {
            covered: 29,
            total: 29,
            ratio: "1.0000",
            definition: "声明的划分中有对应等价类用例的数量 ÷ 声明的划分总数；M1 自动补出的补集无效类不计入",
          },
          execution: null,
        },
        {
          key: "boundary",
          method: "BVA",
          item: "边界点",
          design: {
            covered: 39,
            total: 39,
            ratio: "1.0000",
            definition: "边界点由 M1 按 SPEC-002 第 5 节产生，设计层面恒为 100%",
          },
          execution: null,
        },
        {
          key: "rule",
          method: "DT",
          item: "判定规则",
          design: {
            covered: 8,
            total: 8,
            ratio: "1.0000",
            definition: "有对应判定表用例的规则数 ÷ 规则总数",
          },
          execution: null,
        },
        {
          key: "transition",
          method: "ST",
          item: "状态迁移",
          design: {
            covered: 14,
            total: 14,
            ratio: "1.0000",
            definition: "有对应状态转换用例的迁移数 ÷ 迁移总数",
          },
          execution: null,
        },
        {
          key: "illegal_event",
          method: "ST",
          item: "非法事件",
          design: {
            covered: 25,
            total: 25,
            ratio: "1.0000",
            definition: "有对应用例的非法事件组合数 ÷ 非法事件组合总数",
          },
          execution: null,
        },
      ],
      verdicts: null,
      verdicts_definition: null,
      defects: {
        created_in_run: null,
        open: 1,
        by_status: { 待确认: 1, 已确认: 0, 已撤销: 0, 已关闭: 0 },
        definition: "缺陷只由 FAIL 产生（T14.3），ERROR 等其他结论不产生缺陷",
      },
      previous: null,
    };

    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaseline]);
    vi.spyOn(runsApi, "listBaselineRuns").mockResolvedValue([]);
    vi.spyOn(metricsApi, "getBaselineMetrics").mockResolvedValue(designOnlyMetrics);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/metrics"]}>
          <MetricsPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    expect(container.textContent).toContain("只显示设计层面的覆盖率与基线缺陷状态（UC14 扩展 1a）");
    expect(container.textContent).toContain("100.00%");
    expect(container.textContent).toContain("基线中至少有一条推导用例的需求数 ÷ 基线需求总数");
    expect(container.textContent).toContain("判定规则");
    expect(container.textContent).toContain("暂无包含执行记录的已完成运行，执行层面需求覆盖率暂不计算");
    expect(container.textContent).toContain("未产生运行判定结论分布");
  });

  it("完整渲染需求与方法学双维度覆盖率、接口口径原文、六类结论及与上次运行对比差值", async () => {
    const fullMetrics: metricsApi.MetricsResponse = {
      baseline_id: "TL-B1",
      run_id: "run-curr-002",
      requirement_coverage: {
        design: {
          covered: 26,
          total: 26,
          ratio: "1.0000",
          definition: "需求设计口径文本",
        },
        execution: {
          covered: 6,
          total: 26,
          ratio: "0.2308",
          definition: "需求执行口径文本：ERROR、BLOCKED、INCONCLUSIVE、SKIPPED 不计入",
        },
      },
      method_coverage: [
        {
          key: "partition",
          method: "ECP",
          item: "划分",
          design: { covered: 29, total: 29, ratio: "1.0000", definition: "ECP 设计口径" },
          execution: { covered: 7, total: 29, ratio: "0.2414", definition: "ECP 执行口径" },
        },
        {
          key: "boundary",
          method: "BVA",
          item: "边界点",
          design: { covered: 39, total: 39, ratio: "1.0000", definition: "BVA 设计口径" },
          execution: { covered: 18, total: 39, ratio: "0.4615", definition: "BVA 执行口径" },
        },
        {
          key: "rule",
          method: "DT",
          item: "判定规则",
          design: { covered: 8, total: 8, ratio: "1.0000", definition: "DT 设计口径" },
          execution: { covered: 0, total: 8, ratio: "0.0000", definition: "DT 执行口径" },
        },
        {
          key: "transition",
          method: "ST",
          item: "状态迁移",
          design: { covered: 14, total: 14, ratio: "1.0000", definition: "迁移设计口径" },
          execution: { covered: 8, total: 14, ratio: "0.5714", definition: "迁移执行口径" },
        },
        {
          key: "illegal_event",
          method: "ST",
          item: "非法事件",
          design: { covered: 25, total: 25, ratio: "1.0000", definition: "非法事件设计口径" },
          execution: { covered: 12, total: 25, ratio: "0.4800", definition: "非法事件执行口径" },
        },
      ],
      verdicts: {
        PASS: 42,
        FAIL: 3,
        ERROR: 0,
        BLOCKED: 5,
        INCONCLUSIVE: 2,
        SKIPPED: 74,
        pending: 0,
      },
      verdicts_definition: "六类结论按有效结论统计，有更正时取更正后的结论",
      defects: {
        created_in_run: 2,
        open: 3,
        by_status: { 待确认: 1, 已确认: 2, 已撤销: 0, 已关闭: 1 },
        definition: "缺陷口径说明文本",
      },
      previous: {
        run_id: "run-prev-001",
        requirement_coverage: {
          covered: 4,
          total: 26,
          ratio: "0.1538",
          definition: "需求执行口径文本",
        },
        method_coverage: [
          {
            key: "partition",
            method: "ECP",
            item: "划分",
            execution: { covered: 5, total: 29, ratio: "0.1724", definition: "ECP 执行口径" },
          },
          {
            key: "boundary",
            method: "BVA",
            item: "边界点",
            execution: { covered: 18, total: 39, ratio: "0.4615", definition: "BVA 执行口径" },
          },
          {
            key: "rule",
            method: "DT",
            item: "判定规则",
            execution: { covered: 0, total: 8, ratio: "0.0000", definition: "DT 执行口径" },
          },
          {
            key: "transition",
            method: "ST",
            item: "状态迁移",
            execution: { covered: 0, total: 14, ratio: "0.0000", definition: "迁移执行口径" },
          },
          {
            key: "illegal_event",
            method: "ST",
            item: "非法事件",
            execution: { covered: 0, total: 25, ratio: "0.0000", definition: "非法事件执行口径" },
          },
        ],
        verdicts: {
          PASS: 26,
          FAIL: 2,
          ERROR: 0,
          BLOCKED: 0,
          INCONCLUSIVE: 0,
          SKIPPED: 90,
          pending: 0,
        },
      },
    };

    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaseline]);
    vi.spyOn(runsApi, "listBaselineRuns").mockResolvedValue([]);
    vi.spyOn(metricsApi, "getBaselineMetrics").mockResolvedValue(fullMetrics);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/metrics"]}>
          <MetricsPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    // 覆盖率与口径
    expect(container.textContent).toContain("23.08%");
    expect(container.textContent).toContain("较上次 +7.70% (+2 项)");
    expect(container.textContent).toContain("需求设计口径文本");
    expect(container.textContent).toContain("需求执行口径文本");
    expect(container.textContent).toContain("迁移执行口径");
    expect(container.textContent).toContain("较上次 +57.14% (+8 项)");

    // 结论统计、口径与对比差值
    expect(container.textContent).toContain("六类结论按有效结论统计，有更正时取更正后的结论");
    expect(container.textContent).toContain("42");
    expect(container.textContent).toContain("上次 +16");
    expect(container.textContent).toContain("上次 +1");

    // 缺陷统计与口径
    expect(container.textContent).toContain("缺陷口径说明文本");
    expect(container.textContent).toContain("run-prev");
  });

  it("度量接口请求失败时显示错误提示与重试按钮，绝不渲染成 0%", async () => {
    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaseline]);
    vi.spyOn(runsApi, "listBaselineRuns").mockResolvedValue([]);
    const metricsSpy = vi
      .spyOn(metricsApi, "getBaselineMetrics")
      .mockRejectedValueOnce(new ApiError("统计查询超时", 500))
      .mockResolvedValueOnce({
        baseline_id: "TL-B1",
        run_id: null,
        requirement_coverage: {
          design: { covered: 25, total: 26, ratio: "0.9615", definition: "设计口径" },
          execution: null,
        },
        method_coverage: [],
        verdicts: null,
        verdicts_definition: null,
        defects: {
          created_in_run: null,
          open: 0,
          by_status: { 待确认: 0, 已确认: 0, 已撤销: 0, 已关闭: 0 },
          definition: "缺陷口径",
        },
        previous: null,
      });

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/metrics"]}>
          <MetricsPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    expect(container.textContent).toContain("度量报告加载失败");
    expect(container.textContent).toContain("统计查询超时");
    expect(container.textContent).not.toContain("需求覆盖率（设计层面）");

    const retryBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("重试加载度量")
    ) as HTMLButtonElement;
    expect(retryBtn).not.toBeUndefined();
    await act(async () => {
      retryBtn.click();
    });
    await flushPromises();

    expect(metricsSpy).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain("96.15%");
  });

  it("运行列表加载失败时在下拉框位置提示「运行列表加载失败」并提供重试，绝不当成空列表", async () => {
    const runsMock: runsApi.TestRun[] = [
      {
        id: "run-curr-002",
        baseline_id: "TL-B1",
        mode: "deterministic",
        target: "http://127.0.0.1:8100",
        started_at: "2026-12-01T10:00:00Z",
        finished_at: "2026-12-01T10:00:05Z",
        status: "finished",
        selected_case_ids: ["TC-1"],
        corrected_count: 0,
        counts: {
          PASS: 1,
          FAIL: 0,
          ERROR: 0,
          BLOCKED: 0,
          INCONCLUSIVE: 0,
          SKIPPED: 0,
          pending: 0,
        },
        skipped: [],
      },
      {
        id: "run-prev-001",
        baseline_id: "TL-B1",
        mode: "deterministic",
        target: "http://127.0.0.1:8100",
        started_at: "2026-12-01T09:00:00Z",
        finished_at: "2026-12-01T09:00:05Z",
        status: "finished",
        selected_case_ids: ["TC-1"],
        corrected_count: 0,
        counts: {
          PASS: 1,
          FAIL: 0,
          ERROR: 0,
          BLOCKED: 0,
          INCONCLUSIVE: 0,
          SKIPPED: 0,
          pending: 0,
        },
        skipped: [],
      },
    ];

    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaseline]);
    const listRunsSpy = vi
      .spyOn(runsApi, "listBaselineRuns")
      .mockRejectedValueOnce(new ApiError("运行历史查询超时", 503))
      .mockResolvedValueOnce(runsMock);
    vi.spyOn(metricsApi, "getBaselineMetrics").mockResolvedValue({
      baseline_id: "TL-B1",
      run_id: "run-curr-002",
      requirement_coverage: {
        design: { covered: 25, total: 26, ratio: "0.9615", definition: "设计口径" },
        execution: { covered: 1, total: 26, ratio: "0.0385", definition: "执行口径" },
      },
      method_coverage: [],
      verdicts: {
        PASS: 1,
        FAIL: 0,
        ERROR: 0,
        BLOCKED: 0,
        INCONCLUSIVE: 0,
        SKIPPED: 0,
        pending: 0,
      },
      verdicts_definition: "结论口径",
      defects: {
        created_in_run: 0,
        open: 0,
        by_status: { 待确认: 0, 已确认: 0, 已撤销: 0, 已关闭: 0 },
        definition: "缺陷口径",
      },
      previous: null,
    });

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/metrics"]}>
          <MetricsPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    // 度量主数据照常展示，但运行下拉位置展示失败警示与重试按钮
    expect(container.textContent).toContain("当前运行 #run-curr");
    expect(container.textContent).toContain("运行列表加载失败");
    expect(container.querySelector("#metrics-run-select")).toBeNull();

    const retryRunsBtn = container.querySelector(
      "button[aria-label='重试加载运行列表']"
    ) as HTMLButtonElement;
    expect(retryRunsBtn).not.toBeNull();
    await act(async () => {
      retryRunsBtn.click();
    });
    await flushPromises();

    expect(listRunsSpy).toHaveBeenCalledTimes(2);
    expect(container.textContent).not.toContain("运行列表加载失败");
    const runSelect = container.querySelector("#metrics-run-select") as HTMLSelectElement;
    expect(runSelect).not.toBeNull();
    expect(runSelect.options.length).toBe(3); // 默认选项 + 2 条历史运行
  });
});
