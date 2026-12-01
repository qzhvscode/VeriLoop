import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { ImpactAnalysisPage } from "./ImpactAnalysisPage";
import * as modelsApi from "@/api/models";
import * as traceApi from "@/api/trace";
import * as runsApi from "@/api/runs";
import { ApiError } from "@/api/client";

describe("ImpactAnalysisPage 页面测试 (T15.5 第 3 条 / SPEC-007)", () => {
  let container: HTMLDivElement;
  let root: Root;

  const mockModel: modelsApi.ModelSummary = {
    id: "trainlab-m1",
    imported_at: "2026-11-20T10:00:00Z",
    requirement_count: 5,
    item_count: 8,
    review_counts: { approved: 8 },
    latest_baseline_id: "TL-B2",
  };

  const baseline1: modelsApi.BaselineSummary = {
    id: "TL-B1",
    parent: null,
    created_at: "2026-11-28T10:00:00Z",
    approved_by: "演示数据",
    change_request: null,
    content_hash: "hash-b1",
    derived: true,
    derived_at: "2026-11-28T10:30:00Z",
  };

  const baseline2: modelsApi.BaselineSummary = {
    id: "TL-B2",
    parent: "TL-B1",
    created_at: "2026-11-30T10:00:00Z",
    approved_by: "演示数据",
    change_request: "CR-001",
    content_hash: "hash-b2",
    derived: true,
    derived_at: "2026-11-30T10:30:00Z",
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

  it("仅有一份基线时显示引导空状态，绝不发起影响分析或写操作", async () => {
    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([baseline1]);
    const impactSpy = vi.spyOn(traceApi, "getBaselineImpact");
    const runSpy = vi.spyOn(runsApi, "startRun");

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/impact"]}>
          <ImpactAnalysisPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    expect(impactSpy).not.toHaveBeenCalled();
    expect(runSpy).not.toHaveBeenCalled();
    expect(container.textContent).toContain("至少需要两份基线才能对比变更影响");
    expect(container.textContent).toContain("仅建立了 1 份需求基线（TL-B1）");
  });

  it("接口返回 HTTP 501 时展示「影响分析尚未实现」空状态，绝不展示示例数据，且只发 GET", async () => {
    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([baseline1, baseline2]);
    const impactSpy = vi
      .spyOn(traceApi, "getBaselineImpact")
      .mockRejectedValue(new ApiError("影响分析尚未实现", 501));
    const runSpy = vi.spyOn(runsApi, "startRun");

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/impact"]}>
          <ImpactAnalysisPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    expect(impactSpy).toHaveBeenCalledWith("TL-B2", { against: "TL-B1", max_depth: null });
    expect(runSpy).not.toHaveBeenCalled();
    expect(container.textContent).toContain("影响分析尚未实现");
    expect(container.textContent).toContain("不显示示例数据");
    expect(container.textContent).toContain("重试分析");
  });

  it("基线列表加载失败时显示错误提示与重试按钮，不展示成空状态", async () => {
    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    const listBaselinesSpy = vi
      .spyOn(modelsApi, "listBaselines")
      .mockRejectedValueOnce(new ApiError("数据库连接失败", 500))
      .mockResolvedValueOnce([baseline1, baseline2]);
    vi.spyOn(traceApi, "getBaselineImpact").mockResolvedValue({
      from_baseline: "TL-B1",
      to_baseline: "TL-B2",
      identical: true,
      changes: [],
      review_changed: ["dom.refund_lead"],
      constraints: [],
      suspicious_cases: [],
      defects: [],
      regression_case_ids: [],
      truncated: false,
      defect_status: {},
      old_baseline_derived: true,
    });

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/impact"]}>
          <ImpactAnalysisPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    expect(container.textContent).toContain("基线列表加载失败");
    expect(container.textContent).not.toContain("至少需要两份基线");

    const retryBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("重试加载基线")
    ) as HTMLButtonElement;
    expect(retryBtn).not.toBeUndefined();
    await act(async () => {
      retryBtn.click();
    });
    await flushPromises();

    expect(listBaselinesSpy).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain("两份基线内容无实质差异");
    expect(container.textContent).toContain("dom.refund_lead");
  });

  it("完整展现变更条目、可疑用例与影响路径、关联缺陷，并支持「在新基线上回归」调用 runs 接口", async () => {
    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([baseline1, baseline2]);
    vi.spyOn(traceApi, "getBaselineImpact").mockResolvedValue({
      from_baseline: "TL-B1",
      to_baseline: "TL-B2",
      identical: false,
      changes: [
        { id: "REQ-RFD-02", group: "requirement", change: "modified" },
        { id: "dom.new_rule", group: "domain", change: "added" },
      ],
      review_changed: [],
      constraints: ["dom.refund_lead", "dt.refund_fee"],
      suspicious_cases: [
        {
          id: "TC-dom.refund_lead-BVA-01",
          status: "affected",
          path: ["REQ-RFD-02", "dom.refund_lead", "TC-dom.refund_lead-BVA-01"],
        },
        {
          id: "TC-dom.old_rule-ECP-02",
          status: "obsolete",
          path: ["REQ-RFD-02", "TC-dom.old_rule-ECP-02"],
        },
      ],
      defects: ["defect-old-001"],
      regression_case_ids: ["TC-dom.refund_lead-BVA-01", "TC-dom.new_rule-ECP-01"],
      truncated: true,
      defect_status: { "defect-old-001": "已确认" },
      old_baseline_derived: true,
    });

    const regressionRunResult: runsApi.TestRun = {
      id: "run-reg-001",
      baseline_id: "TL-B2",
      mode: "deterministic",
      target: "http://127.0.0.1:8100",
      started_at: "2026-11-30T11:00:00Z",
      finished_at: "2026-11-30T11:00:03Z",
      status: "finished",
      selected_case_ids: ["TC-dom.refund_lead-BVA-01", "TC-dom.new_rule-ECP-01"],
      corrected_count: 0,
      counts: {
        PASS: 2,
        FAIL: 0,
        ERROR: 0,
        BLOCKED: 0,
        INCONCLUSIVE: 0,
        SKIPPED: 0,
        pending: 0,
      },
      skipped: [],
    };
    const startRunSpy = vi.spyOn(runsApi, "startRun").mockResolvedValue(regressionRunResult);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/impact"]}>
          <ImpactAnalysisPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    // 校验核心信息完整呈现
    expect(container.textContent).toContain("REQ-RFD-02");
    expect(container.textContent).toContain("dom.new_rule");
    expect(container.textContent).toContain("dom.refund_lead");
    expect(container.textContent).toContain("TC-dom.refund_lead-BVA-01");
    expect(container.textContent).toContain("TC-dom.old_rule-ECP-02");
    expect(container.textContent).toContain("affected");
    expect(container.textContent).toContain("obsolete");
    expect(container.textContent).toContain("defect-old-001");
    expect(container.textContent).toContain("已确认");
    expect(container.textContent).toContain("truncated: true");

    // 仅在点击「在新基线上回归」后才发起 POST runs 请求
    expect(startRunSpy).not.toHaveBeenCalled();

    const regressBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("在新基线上回归 (2 条)")
    ) as HTMLButtonElement;
    expect(regressBtn).not.toBeUndefined();

    await act(async () => {
      regressBtn.click();
    });
    await flushPromises();

    expect(startRunSpy).toHaveBeenCalledWith("TL-B2", [
      "TC-dom.refund_lead-BVA-01",
      "TC-dom.new_rule-ECP-01",
    ]);
    expect(container.textContent).toContain("回归运行 #run-reg-");
    expect(container.textContent).toContain("前往执行页查看回归证据与缺陷");
  });

  it("旧基线未推导时提示完整运行，且选择相同基线时阻止提交", async () => {
    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([
      { ...baseline1, derived: false, derived_at: null },
      baseline2,
    ]);
    vi.spyOn(traceApi, "getBaselineImpact").mockResolvedValue({
      from_baseline: "TL-B1",
      to_baseline: "TL-B2",
      identical: false,
      changes: [{ id: "REQ-RFD-02", group: "requirement", change: "modified" }],
      review_changed: [],
      constraints: ["dom.refund_lead"],
      suspicious_cases: [],
      defects: [],
      regression_case_ids: [],
      truncated: false,
      defect_status: {},
      old_baseline_derived: false,
    });

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/impact"]}>
          <ImpactAnalysisPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    expect(container.textContent).toContain("旧基线 [TL-B1] 尚未推导过测试用例，无法确定增量回归范围");
    const regressBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("在新基线上回归 (0 条)")
    ) as HTMLButtonElement;
    expect(regressBtn.disabled).toBe(true);

    // 将旧基线也选成 TL-B2 时出现校验提示
    const oldSelect = container.querySelector("#impact-old-baseline-select") as HTMLSelectElement;
    await act(async () => {
      oldSelect.value = "TL-B2";
      oldSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flushPromises();

    expect(container.textContent).toContain("旧基线与新基线不能相同");
  });
});
