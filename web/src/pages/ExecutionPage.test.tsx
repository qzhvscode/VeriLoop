import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { ExecutionPage } from "./ExecutionPage";
import * as modelsApi from "@/api/models";
import * as runsApi from "@/api/runs";
import { ApiError } from "@/api/client";

describe("ExecutionPage 页面测试 (T13.3 第 2 项 / Issue #46)", () => {
  let container: HTMLDivElement;
  let root: Root;

  const mockModel: modelsApi.ModelSummary = {
    id: "trainlab-m1",
    imported_at: "2026-11-20T10:00:00Z",
    requirement_count: 26,
    item_count: 36,
    review_counts: { approved: 36 },
    latest_baseline_id: "TL-B1",
  };

  const mockBaseline: modelsApi.BaselineSummary = {
    id: "TL-B1",
    parent: null,
    created_at: "2026-11-20T10:30:00Z",
    approved_by: "演示数据",
    change_request: null,
    content_hash: "abc123",
    derived: true,
    derived_at: "2026-11-20T11:00:00Z",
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
    });
  };

  it("打开页面时只调用 GET 接口查询模型、基线与运行历史，绝不自动发起 POST 运行请求", async () => {
    const listModelsSpy = vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    const listBaselinesSpy = vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaseline]);
    const listRunsSpy = vi.spyOn(runsApi, "listBaselineRuns").mockResolvedValue([]);
    const listCasesSpy = vi.spyOn(runsApi, "listBaselineTestCases").mockResolvedValue([]);
    const startRunSpy = vi.spyOn(runsApi, "startRun").mockResolvedValue({} as runsApi.TestRun);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/execution"]}>
          <ExecutionPage />
        </MemoryRouter>
      );
    });

    await flushPromises();

    expect(listModelsSpy).toHaveBeenCalled();
    expect(listBaselinesSpy).toHaveBeenCalledWith("trainlab-m1");
    expect(listRunsSpy).toHaveBeenCalledWith("TL-B1");
    expect(listCasesSpy).toHaveBeenCalledWith("TL-B1");

    // 红线断言：进入页面绝不能自动触发 POST /api/baselines/{id}/runs
    expect(startRunSpy).not.toHaveBeenCalled();
    expect(container.textContent).toContain("发起测试运行");
  });

  it("当用户点击发起运行且后端返回 HTTP 503 时显示未配置靶场说明，绝不伪造运行结果", async () => {
    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaseline]);
    vi.spyOn(runsApi, "listBaselineRuns").mockResolvedValue([]);
    vi.spyOn(runsApi, "listBaselineTestCases").mockResolvedValue([]);
    const startRunSpy = vi
      .spyOn(runsApi, "startRun")
      .mockRejectedValue(new ApiError("未配置靶场地址", 503));

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/execution"]}>
          <ExecutionPage />
        </MemoryRouter>
      );
    });

    await flushPromises();

    const startBtn = container.querySelector("button[aria-label*='发起测试运行']") as HTMLButtonElement;
    expect(startBtn).not.toBeNull();
    expect(startBtn.disabled).toBe(false);

    await act(async () => {
      startBtn.click();
    });

    await flushPromises();

    expect(startRunSpy).toHaveBeenCalledWith("TL-B1", undefined);
    expect(container.textContent).toContain("未配置靶场实例地址（HTTP 503）");
    expect(container.textContent).toContain("VERILOOP_TRAINLAB_URL");
    expect(container.textContent).toContain("重试发起运行");
  });

  it("verdict 为空时在汇总条与执行明细中显示「待判定」，并正确展示 SKIPPED 与 FAIL 行", async () => {
    const mockRun: runsApi.TestRun = {
      id: "run-98765432-abcd",
      baseline_id: "TL-B1",
      mode: "deterministic",
      target: "http://127.0.0.1:8100",
      started_at: "2026-11-26T09:00:00Z",
      finished_at: "2026-11-26T09:00:05Z",
      status: "finished",
      selected_case_ids: [
        "TC-dom.passenger_count-ECP-02",
        "TC-dom.refund_lead-ECP-02",
        "TC-dom.other-ECP-01",
      ],
      counts: {
        PASS: 0,
        FAIL: 1,
        ERROR: 0,
        BLOCKED: 0,
        INCONCLUSIVE: 0,
        SKIPPED: 1,
        pending: 1,
      },
      skipped: [{ case_id: "TC-dom.other-ECP-01", reason: "暂不支持该字段域" }],
    };

    const mockExecutions: runsApi.ExecutionRecord[] = [
      {
        id: "exec-1",
        run_id: mockRun.id,
        case_id: "TC-dom.passenger_count-ECP-02",
        expected: "out.order_created",
        started_at: "2026-11-26T09:00:01Z",
        finished_at: "2026-11-26T09:00:02Z",
        prep: { status: "ready", steps: [], bindings: { "var.fare": "124.80" }, failure: null },
        actual: {
          transport: "ok",
          http_status: 201,
          error_code: null,
          observed: { "order.status": "待支付" },
          evidence: [],
        },
        verdict: null,
        verdict_detail: null,
      },
      {
        id: "exec-2",
        run_id: mockRun.id,
        case_id: "TC-dom.refund_lead-ECP-02",
        expected: "out.refund_rate20",
        started_at: "2026-11-26T09:00:03Z",
        finished_at: "2026-11-26T09:00:04Z",
        prep: { status: "ready", steps: [], bindings: { "var.fare": "124.80" }, failure: null },
        actual: {
          transport: "ok",
          http_status: 200,
          error_code: null,
          observed: { "refund.fee": "20.0" },
          evidence: [],
        },
        verdict: "FAIL",
        verdict_detail: {
          verdict: "FAIL",
          reason: "CHECK_FAILED",
          message: "退票手续费不一致",
          checks: [],
        },
      },
    ];

    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaseline]);
    vi.spyOn(runsApi, "listBaselineRuns").mockResolvedValue([mockRun]);
    vi.spyOn(runsApi, "listBaselineTestCases").mockResolvedValue([]);
    vi.spyOn(runsApi, "getRun").mockResolvedValue(mockRun);
    vi.spyOn(runsApi, "getRunExecutions").mockResolvedValue(mockExecutions);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/execution"]}>
          <ExecutionPage />
        </MemoryRouter>
      );
    });

    await flushPromises();

    // 运行进度状态为已完成
    expect(container.textContent).toContain("已完成");
    // 待判定存在时必须展示「待判定」
    expect(container.textContent).toContain("待判定");
    // 跳过用例与原因展示
    expect(container.textContent).toContain("TC-dom.other-ECP-01");
    expect(container.textContent).toContain("暂不支持该字段域");
    // FAIL 行必须带 4px 左侧竖条样式标识
    const failRow = container.querySelector("button[aria-label*='TC-dom.refund_lead-ECP-02']");
    expect(failRow?.className).toContain("border-l-[4px]");
  });

  it("执行范围全部取消勾选时禁用「发起测试运行」按钮并给出提示，绝不发起全量运行", async () => {
    const sampleCases: runsApi.BaselineTestCaseItem[] = [
      {
        test_case: {
          id: "TC-dom.passenger_count-ECP-02",
          method: "ECP",
          constraint: "dom.passenger_count",
          requirements: ["REQ-ORD-01"],
          expected: "out.order_created",
          baseline: "TL-B1",
        },
        outcome: { id: "out.order_created", kind: "accept" },
      },
    ];

    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaseline]);
    vi.spyOn(runsApi, "listBaselineRuns").mockResolvedValue([]);
    vi.spyOn(runsApi, "listBaselineTestCases").mockResolvedValue(sampleCases);
    const startRunSpy = vi.spyOn(runsApi, "startRun").mockResolvedValue({} as runsApi.TestRun);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/execution"]}>
          <ExecutionPage />
        </MemoryRouter>
      );
    });

    await flushPromises();

    // 打开执行范围挑选面板
    const scopeBtn = container.querySelector(
      "button[aria-label='选择本次执行的测试用例范围']"
    ) as HTMLButtonElement;
    expect(scopeBtn).not.toBeNull();

    await act(async () => {
      scopeBtn.click();
    });

    // 点击「清空」取消全部勾选
    const clearBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "清空"
    ) as HTMLButtonElement;
    expect(clearBtn).not.toBeUndefined();

    await act(async () => {
      clearBtn.click();
    });

    const startBtn = container.querySelector(
      "button[aria-label*='发起测试运行']"
    ) as HTMLButtonElement;
    expect(startBtn).not.toBeNull();
    expect(startBtn.disabled).toBe(true);
    expect(container.textContent).toContain("当前未勾选任何用例，「发起测试运行」已禁用");

    // 即使尝试触发点击也不会发起 POST 请求
    await act(async () => {
      startBtn.click();
    });
    expect(startRunSpy).not.toHaveBeenCalled();
  });

  it("返回 HTTP 409（靶场正忙与基线未推导）时分别显示明确中文说明", async () => {
    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaseline]);
    vi.spyOn(runsApi, "listBaselineRuns").mockResolvedValue([]);
    vi.spyOn(runsApi, "listBaselineTestCases").mockResolvedValue([]);
    const startRunSpy = vi
      .spyOn(runsApi, "startRun")
      .mockRejectedValueOnce(new ApiError("靶场已有运行", 409))
      .mockRejectedValueOnce(new ApiError("基线尚未推导用例", 409));

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/execution"]}>
          <ExecutionPage />
        </MemoryRouter>
      );
    });

    await flushPromises();

    const startBtn = container.querySelector(
      "button[aria-label*='发起测试运行']"
    ) as HTMLButtonElement;

    // 第一次点击：409 靶场正忙
    await act(async () => {
      startBtn.click();
    });
    await flushPromises();

    expect(startRunSpy).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("靶场实例正忙，存在进行中的运行（HTTP 409）");
    expect(container.textContent).toContain("刷新运行列表");

    // 第二次点击重试：409 基线尚未推导
    const retryBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "重试发起运行"
    ) as HTMLButtonElement;
    expect(retryBtn).not.toBeUndefined();

    await act(async () => {
      retryBtn.click();
    });
    await flushPromises();

    expect(container.textContent).toContain("基线尚未推导用例（HTTP 409）");
    expect(container.textContent).toContain("前往测试设计页推导用例");
  });

  it("返回 HTTP 404（missing_case_ids）时明确列出缺失用例编号并提供重置操作", async () => {
    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaseline]);
    vi.spyOn(runsApi, "listBaselineRuns").mockResolvedValue([]);
    vi.spyOn(runsApi, "listBaselineTestCases").mockResolvedValue([]);
    vi.spyOn(runsApi, "startRun").mockRejectedValue(
      new ApiError("缺失用例: TC-MISSING-01", 404, "Not Found", {
        detail: { missing_case_ids: ["TC-MISSING-01"] },
      })
    );

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/execution"]}>
          <ExecutionPage />
        </MemoryRouter>
      );
    });

    await flushPromises();

    const startBtn = container.querySelector(
      "button[aria-label*='发起测试运行']"
    ) as HTMLButtonElement;

    await act(async () => {
      startBtn.click();
    });
    await flushPromises();

    expect(container.textContent).toContain("所选用例不存在或不属于当前基线（HTTP 404）");
    expect(container.textContent).toContain("TC-MISSING-01");
    expect(container.textContent).toContain("重置为全部用例并刷新");
  });
});
