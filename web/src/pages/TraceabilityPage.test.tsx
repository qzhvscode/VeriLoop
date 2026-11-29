import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { TraceabilityPage } from "./TraceabilityPage";
import * as modelsApi from "@/api/models";
import * as casesApi from "@/api/cases";
import * as defectsApi from "@/api/defects";
import * as traceApi from "@/api/trace";
import { ApiError } from "@/api/client";

describe("TraceabilityPage 页面测试 (T14.5 第 2 条 / SPEC-004)", () => {
  let container: HTMLDivElement;
  let root: Root;

  const mockModel: modelsApi.ModelSummary = {
    id: "trainlab-m1",
    imported_at: "2026-11-20T10:00:00Z",
    requirement_count: 2,
    item_count: 2,
    review_counts: { approved: 2 },
    latest_baseline_id: "TL-B1",
  };

  const mockBaselineSummary: modelsApi.BaselineSummary = {
    id: "TL-B1",
    parent: null,
    created_at: "2026-11-20T10:30:00Z",
    approved_by: "演示数据",
    change_request: null,
    content_hash: "deadbeef1234",
    derived: true,
    derived_at: "2026-11-20T11:00:00Z",
  };

  const mockBaselineSnapshot: modelsApi.BaselineResponse = {
    id: "TL-B1",
    parent: null,
    created_at: "2026-11-20T10:30:00Z",
    approved_by: "演示数据",
    change_request: null,
    content_hash: "deadbeef1234",
    snapshot: {
      requirements: [
        { id: "REQ-RFD-02", text: "开车前 24 至 48 小时退票按 10% 收取手续费" },
        { id: "REQ-ORPHAN-01", text: "尚无约束条目精化的需求" },
      ],
      variables: [],
      domains: [
        {
          id: "dom.refund_lead",
          refines: ["REQ-RFD-02"],
          origin: { kind: "manual" },
          review: { status: "approved" },
          excerpt: "退票提前时长区间划分",
          variable: "var.refund_lead",
          partitions: [],
          on_invalid: "out.invalid",
        },
      ],
      decision_tables: [],
      state_machines: [],
      outcomes: [{ id: "out.refund_rate10", kind: "accept" }],
      observations: [],
    },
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

  const flushPromises = async () => {
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
  };

  it("追溯接口返回 HTTP 501 时显示「追溯查询尚未实现」空状态，绝不展示示例数据", async () => {
    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaselineSummary]);
    vi.spyOn(modelsApi, "getBaseline").mockResolvedValue(mockBaselineSnapshot);
    vi.spyOn(casesApi, "getTestCases").mockResolvedValue([]);
    vi.spyOn(defectsApi, "listDefects").mockResolvedValue([]);

    const traceSpy = vi
      .spyOn(traceApi, "getBaselineTrace")
      .mockRejectedValue(new ApiError("追溯查询尚未实现", 501));
    const gapsSpy = vi
      .spyOn(traceApi, "getBaselineCoverageGaps")
      .mockRejectedValue(new ApiError("覆盖缺口查询尚未实现", 501));

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/traceability"]}>
          <TraceabilityPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    expect(traceSpy).toHaveBeenCalledWith("TL-B1", {
      node: "REQ-RFD-02",
      direction: "forward",
      max_depth: null,
    });
    expect(gapsSpy).toHaveBeenCalledWith("TL-B1");
    expect(container.textContent).toContain("追溯查询尚未实现");
    // 501 下绝不能渲染任何假命中节点数量或示例连线卡片
    expect(container.textContent).not.toContain("命中节点");
  });

  it("正向查询与覆盖缺口正常返回时渲染五层节点与缺口列表，并支持反向溯源切换", async () => {
    const forwardResult: traceApi.TraceResult = {
      start: "REQ-RFD-02",
      direction: "forward",
      nodes: [
        { kind: "requirement", id: "REQ-RFD-02", depth: 0, label: "开车前 24 至 48 小时退票按 10%" },
        { kind: "constraint", id: "dom.refund_lead", depth: 1, label: "退票提前时长区间划分" },
        { kind: "test_case", id: "TC-dom.refund_lead-ECP-02", depth: 2, label: "out.refund_rate10" },
        { kind: "execution", id: "exec-10002000", depth: 3, label: "FAIL" },
        { kind: "defect", id: "defect-aaaa1111", depth: 4, label: "待确认" },
      ],
      edges: [
        { kind: "refines", source: "REQ-RFD-02", target: "dom.refund_lead" },
        { kind: "derives", source: "dom.refund_lead", target: "TC-dom.refund_lead-ECP-02" },
        { kind: "verifies", source: "TC-dom.refund_lead-ECP-02", target: "exec-10002000" },
        { kind: "detects", source: "exec-10002000", target: "defect-aaaa1111" },
      ],
    };

    const backwardResult: traceApi.TraceResult = {
      start: "defect-aaaa1111",
      direction: "backward",
      nodes: [
        { kind: "defect", id: "defect-aaaa1111", depth: 0, label: "待确认" },
        { kind: "execution", id: "exec-10002000", depth: 1, label: "FAIL" },
        { kind: "test_case", id: "TC-dom.refund_lead-ECP-02", depth: 2, label: "out.refund_rate10" },
        { kind: "constraint", id: "dom.refund_lead", depth: 3, label: "退票提前时长区间划分" },
        { kind: "requirement", id: "REQ-RFD-02", depth: 4, label: "开车前 24 至 48 小时退票按 10%" },
      ],
      edges: forwardResult.edges,
    };

    const mockGaps: traceApi.CoverageGaps = {
      requirements_without_constraints: ["REQ-ORPHAN-01"],
      constraints_without_cases: ["dt.untested_rule"],
      cases_without_executions: ["TC-st.order-ST-01"],
    };

    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaselineSummary]);
    vi.spyOn(modelsApi, "getBaseline").mockResolvedValue(mockBaselineSnapshot);
    vi.spyOn(casesApi, "getTestCases").mockResolvedValue([
      {
        test_case: {
          id: "TC-dom.refund_lead-ECP-02",
          method: "ECP",
          constraint: "dom.refund_lead",
          requirements: ["REQ-RFD-02"],
          derivation: { class: "24h-48h", valid: true },
          derivation_key: "key-1",
          inputs: {},
          preconditions: [],
          expected: "out.refund_rate10",
          baseline: "TL-B1",
        },
        outcome: { id: "out.refund_rate10", kind: "accept" },
      },
    ]);
    vi.spyOn(defectsApi, "listDefects").mockResolvedValue([]);

    const traceSpy = vi
      .spyOn(traceApi, "getBaselineTrace")
      .mockResolvedValueOnce(forwardResult)
      .mockResolvedValueOnce(backwardResult);
    vi.spyOn(traceApi, "getBaselineCoverageGaps").mockResolvedValue(mockGaps);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/traceability"]}>
          <TraceabilityPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    // 五层节点全部渲染
    expect(container.textContent).toContain("REQ-RFD-02");
    expect(container.textContent).toContain("dom.refund_lead");
    expect(container.textContent).toContain("TC-dom.refund_lead-ECP-02");
    expect(container.textContent).toContain("exec-10002000");
    expect(container.textContent).toContain("defect-aaaa1111");
    // 三类覆盖缺口展示
    expect(container.textContent).toContain("REQ-ORPHAN-01");
    expect(container.textContent).toContain("dt.untested_rule");
    expect(container.textContent).toContain("TC-st.order-ST-01");

    // 从缺陷节点卡片直接点击「以此节点反向溯源」
    const selectDefectCardBtn = container.querySelector(
      "button[aria-label='选择追溯节点 缺陷 defect-aaaa1111']"
    ) as HTMLButtonElement;
    expect(selectDefectCardBtn).not.toBeNull();
    await act(async () => {
      selectDefectCardBtn.click();
    });

    const traceBackwardBtn = container.querySelector(
      "button[aria-label='以 defect-aaaa1111 为起点反向溯源']"
    ) as HTMLButtonElement;
    expect(traceBackwardBtn).not.toBeNull();
    await act(async () => {
      traceBackwardBtn.click();
    });
    await flushPromises();

    expect(traceSpy).toHaveBeenLastCalledWith("TL-B1", {
      node: "defect-aaaa1111",
      direction: "backward",
      max_depth: null,
    });
    expect(container.textContent).toContain("反向溯源：缺陷 → 需求");
  });

  it("listDefects 或 getTestCases 被拒绝时不显示「(0)」，而是提示加载失败并提供重试", async () => {
    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaselineSummary]);
    vi.spyOn(modelsApi, "getBaseline").mockResolvedValue(mockBaselineSnapshot);
    vi.spyOn(traceApi, "getBaselineTrace").mockRejectedValue(
      new ApiError("追溯查询尚未实现", 501)
    );
    vi.spyOn(traceApi, "getBaselineCoverageGaps").mockRejectedValue(
      new ApiError("覆盖缺口查询尚未实现", 501)
    );
    vi.spyOn(casesApi, "getTestCases")
      .mockRejectedValueOnce(new ApiError("查询用例超时", 504))
      .mockResolvedValueOnce([]);
    const defectsSpy = vi
      .spyOn(defectsApi, "listDefects")
      .mockRejectedValueOnce(new ApiError("缺陷库连接异常", 500))
      .mockResolvedValueOnce([]);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/traceability"]}>
          <TraceabilityPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    // 出错时不得以 (0) 冒充空数据
    expect(container.textContent).not.toContain("测试用例 (0)");
    expect(container.textContent).not.toContain("缺陷 (0)");
    expect(container.textContent).toContain("测试用例（加载失败）");
    expect(container.textContent).toContain("缺陷（加载失败）");
    expect(container.textContent).toContain("查询用例超时");
    expect(container.textContent).toContain("缺陷库连接异常");

    // 点击重试加载缺陷后恢复正常数量展示
    const retryDefectsBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("重试加载缺陷")
    ) as HTMLButtonElement;
    expect(retryDefectsBtn).not.toBeUndefined();
    await act(async () => {
      retryDefectsBtn.click();
    });
    await flushPromises();

    expect(defectsSpy).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain("缺陷 (0)");
  });
});
