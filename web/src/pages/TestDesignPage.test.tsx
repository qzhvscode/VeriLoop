import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import ReactDOMServer from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { TestDesignPage } from "./TestDesignPage";
import * as casesApi from "@/api/cases";
import * as modelsApi from "@/api/models";
import { ApiError } from "@/api/client";

describe("TestDesignPage 组件测试 (T12.3 / SPEC-002)", () => {
  let container: HTMLDivElement;
  let root: Root;

  const mockModel: modelsApi.ModelSummary = {
    id: "trainlab-m1",
    imported_at: "2026-11-01T10:00:00Z",
    requirement_count: 5,
    item_count: 15,
    review_counts: { approved: 15 },
    latest_baseline_id: "TL-B1",
  };

  const mockBaseline: modelsApi.BaselineSummary = {
    id: "TL-B1",
    parent: null,
    created_at: "2026-11-01T10:30:00Z",
    approved_by: "演示数据",
    change_request: null,
    content_hash: "hash123",
    derived: false,
    derived_at: null,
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

  it("默认渲染测试设计工作台头部与规范结构，并包含同一基线只能推导一次的提示", () => {
    const html = ReactDOMServer.renderToString(
      <MemoryRouter>
        <TestDesignPage />
      </MemoryRouter>
    );

    expect(html).toContain("测试设计");
    expect(html).toContain("M1 测试设计引擎");
    expect(html).toContain("执行黑盒推导");
    expect(html).toContain("同一基线只能推导一次，结果会保存");
    // 严格检查不得包含虚假写死结果
    expect(html).not.toContain("通过率 83%");
    expect(html).not.toContain("TC-RFD-003");
  });

  it("打开页面时只调用 GET 查询基线与模型，断言没有发出 POST 推导请求", async () => {
    const listModelsSpy = vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    const listBaselinesSpy = vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaseline]);
    const getCasesSpy = vi.spyOn(casesApi, "getTestCases").mockResolvedValue([]);
    const deriveSpy = vi.spyOn(casesApi, "deriveTestCases").mockResolvedValue([]);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/test-design"]}>
          <TestDesignPage />
        </MemoryRouter>
      );
    });

    // 等待所有异步数据拉取完成
    await act(async () => {
      await Promise.resolve();
    });

    // 1. 断言 GET /api/models 与 GET /api/models/{id}/baselines 被调用；未推导基线不额外发起 POST 或多余加载
    expect(listModelsSpy).toHaveBeenCalled();
    expect(listBaselinesSpy).toHaveBeenCalledWith("trainlab-m1");
    expect(getCasesSpy).not.toHaveBeenCalled();

    // 2. 核心红线断言：打开页面时绝不发出 POST 推导写入请求
    expect(deriveSpy).not.toHaveBeenCalled();

    // 3. 断言页面停留在未推导状态（State 4），展示执行黑盒推导按钮与约束提示
    expect(container.textContent).toContain("需求基线已就绪，尚未执行黑盒推导");
    expect(container.textContent).toContain("同一基线只能推导一次，结果会保存");
    expect(container.querySelector("button[aria-label*='执行黑盒推导']")).not.toBeNull();
  });

  it("支持调用 listBaselines 列出模型全部基线，按 derived 字段切换显示推导按钮或加载用例列表", async () => {
    const mockBaseline2: modelsApi.BaselineSummary = {
      id: "TL-B2",
      parent: "TL-B1",
      created_at: "2026-11-05T10:30:00Z",
      approved_by: "演示数据",
      change_request: "CR-001",
      content_hash: "hash456",
      derived: true,
      derived_at: "2026-11-05T11:00:00Z",
    };

    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    const listBaselinesSpy = vi
      .spyOn(modelsApi, "listBaselines")
      .mockResolvedValue([mockBaseline, mockBaseline2]);
    const getCasesSpy = vi.spyOn(casesApi, "getTestCases").mockResolvedValue([]);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/test-design"]}>
          <TestDesignPage />
        </MemoryRouter>
      );
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(listBaselinesSpy).toHaveBeenCalledWith("trainlab-m1");

    // 初始选中 TL-B1 (derived=false)，显示「执行黑盒推导」按钮
    expect(container.querySelector("button[aria-label*='执行黑盒推导']")).not.toBeNull();
    expect(getCasesSpy).not.toHaveBeenCalled();

    // 基线下拉选择框包含全部基线
    const baselineSelect = container.querySelector("#baseline-select") as HTMLSelectElement;
    expect(baselineSelect).not.toBeNull();
    expect(baselineSelect.options.length).toBe(2);
    expect(baselineSelect.textContent).toContain("TL-B1");
    expect(baselineSelect.textContent).toContain("TL-B2");

    // 切换到 TL-B2 (derived=true)
    await act(async () => {
      baselineSelect.value = "TL-B2";
      baselineSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });

    await act(async () => {
      await Promise.resolve();
    });

    // 断言根据切换后的已推导基线直接加载用例列表，且隐藏推导按钮
    expect(getCasesSpy).toHaveBeenCalledWith("TL-B2");
    expect(container.querySelector("button[aria-label*='执行黑盒推导']")).toBeNull();
    expect(container.textContent).toContain("基线已完成推导");
  });

  it("当用户手动触发推导且接口返回 HTTP 501 时，渲染规范的推导算法尚未实现空状态", async () => {
    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaseline]);
    vi.spyOn(casesApi, "getTestCases").mockResolvedValue([]);
    const deriveSpy = vi
      .spyOn(casesApi, "deriveTestCases")
      .mockRejectedValue(new ApiError("推导算法尚未实现", 501));

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/test-design"]}>
          <TestDesignPage />
        </MemoryRouter>
      );
    });

    await act(async () => {
      await Promise.resolve();
    });

    // 找到执行黑盒推导按钮并点击
    const deriveBtn = container.querySelector("button[aria-label*='执行黑盒推导']") as HTMLButtonElement;
    expect(deriveBtn).not.toBeNull();

    await act(async () => {
      deriveBtn.click();
    });

    await act(async () => {
      await Promise.resolve();
    });

    // 断言 POST 推导请求被触发
    expect(deriveSpy).toHaveBeenCalledWith("TL-B1");

    // 断言页面根据真实的 501 响应切换至推导算法尚未实现空状态
    expect(container.textContent).toContain("推导算法尚未实现");
    expect(container.textContent).toContain("POST /api/baselines/TL-B1/derivations");
    expect(container.textContent).toContain("重试推导接口");
    expect(container.textContent).toContain("SPEC-002");
  });

  it("加载包含 DT 与 ST 用例时在列表和详情展示前置状态、事件及快照条件文字，并在快照失败时提示重试", async () => {
    const derivedBaseline: modelsApi.BaselineSummary = {
      ...mockBaseline,
      derived: true,
      derived_at: "2026-11-30T10:00:00Z",
    };

    const stAndDtCases: casesApi.DerivedCase[] = [
      {
        test_case: {
          id: "TC-sm.order-ST-01",
          method: "ST",
          constraint: "sm.order",
          requirements: ["REQ-PAY-05"],
          derivation: {
            kind: "transition",
            transition: "T1",
            state: "待支付",
            event: "支付回执",
          },
          derivation_key: "st-01",
          inputs: {},
          preconditions: ["sm.order: 待支付"],
          expected: "out.sm_order_t1",
          baseline: "TL-B1",
        },
        outcome: {
          id: "out.sm_order_t1",
          kind: "accept",
          http_status: 200,
          error_code: null,
        },
      },
      {
        test_case: {
          id: "TC-dt.refund_fee-DT-01",
          method: "DT",
          constraint: "dt.refund_fee",
          requirements: ["REQ-RFD-01"],
          derivation: {
            rule: "R1",
            conditions: { C1: "否" },
          },
          derivation_key: "dt-01",
          inputs: {},
          preconditions: [],
          expected: "out.reject_req_rfd_01",
          baseline: "TL-B1",
        },
        outcome: {
          id: "out.reject_req_rfd_01",
          kind: "reject",
          http_status: 422,
          error_code: "NOT_REFUNDABLE",
        },
      },
    ];

    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([derivedBaseline]);
    vi.spyOn(casesApi, "getTestCases").mockResolvedValue(stAndDtCases);
    const getBaselineSpy = vi
      .spyOn(modelsApi, "getBaseline")
      .mockRejectedValueOnce(new ApiError("快照服务忙", 503))
      .mockResolvedValueOnce({
        id: "TL-B1",
        parent: null,
        created_at: "2026-11-01T10:30:00Z",
        approved_by: "演示数据",
        change_request: null,
        content_hash: "hash123",
        snapshot: {
          requirements: [{ id: "REQ-RFD-01", text: "退票条件校验" }],
          variables: [],
          domains: [],
          decision_tables: [
            {
              id: "dt.refund_fee",
              refines: ["REQ-RFD-01"],
              origin: { kind: "manual" },
              review: { status: "approved" },
              excerpt: "退票规则",
              conditions: [{ id: "C1", text: "订单是否允许退票", values: ["是", "否"] }],
              actions: [],
              rules: [],
            },
          ],
          state_machines: [],
          outcomes: [{ id: "out.reject_req_rfd_01", kind: "reject" }],
          observations: [],
        },
      });

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/test-design"]}>
          <TestDesignPage />
        </MemoryRouter>
      );
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    // 列表项展示 ST 前置状态/事件与 DT 规则摘要
    expect(container.textContent).toContain("前置: 待支付 · 事件: 支付回执");
    expect(container.textContent).toContain("规则 R1 · 1 项条件");
    // 默认选中第一条 ST 用例详情
    expect(container.textContent).toContain("有效状态迁移");

    // 切换到 DT 用例，首次快照失败应提示报错与重试按钮
    const dtCard = Array.from(container.querySelectorAll("[role='button']")).find((el) =>
      el.textContent?.includes("TC-dt.refund_fee-DT-01")
    ) as HTMLElement;
    expect(dtCard).not.toBeUndefined();
    await act(async () => {
      dtCard.click();
    });

    expect(container.textContent).toContain("基线快照加载失败");
    const retryBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("重试加载条件说明")
    ) as HTMLButtonElement;
    expect(retryBtn).not.toBeUndefined();

    // 点击重试后加载出快照中的条件说明文字
    await act(async () => {
      retryBtn.click();
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(getBaselineSpy).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain("订单是否允许退票");
    expect(container.textContent).not.toContain("基线快照加载失败");
  });
});
