import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { ExecutionPage } from "./ExecutionPage";
import * as modelsApi from "@/api/models";
import * as runsApi from "@/api/runs";
import * as defectsApi from "@/api/defects";
import { ApiError } from "@/api/client";

function setNativeValue(
  element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string
) {
  const proto = Object.getPrototypeOf(element);
  const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
  descriptor?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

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

  // 点击「发起测试运行」只打开确认框，在确认框中点「确认发起」才发 POST
  const confirmRun = async () => {
    const dialog = document.querySelector('[role="dialog"][aria-labelledby="run-confirm-title"]');
    expect(dialog).not.toBeNull();
    const confirmBtn = Array.from(dialog!.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "确认发起"
    ) as HTMLButtonElement;
    await act(async () => {
      confirmBtn.click();
    });
  };

  it("点击发起运行先弹出确认框，取消后不发 POST", async () => {
    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaseline]);
    vi.spyOn(runsApi, "listBaselineRuns").mockResolvedValue([]);
    vi.spyOn(runsApi, "listBaselineTestCases").mockResolvedValue([]);
    const startRunSpy = vi.spyOn(runsApi, "startRun").mockResolvedValue({} as runsApi.TestRun);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/execution"]}>
          <ExecutionPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    const startBtn = container.querySelector("button[aria-label*='发起测试运行']") as HTMLButtonElement;
    await act(async () => {
      startBtn.click();
    });
    const dialog = document.querySelector('[role="dialog"][aria-labelledby="run-confirm-title"]');
    expect(dialog?.textContent).toContain("TL-B1");
    expect(dialog?.textContent).toContain("手写适配层");
    const cancelBtn = Array.from(dialog!.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "取消"
    ) as HTMLButtonElement;
    await act(async () => {
      cancelBtn.click();
    });
    expect(document.querySelector('[aria-labelledby="run-confirm-title"]')).toBeNull();
    expect(startRunSpy).not.toHaveBeenCalled();
  });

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
    await confirmRun();

    await flushPromises();

    expect(startRunSpy).toHaveBeenCalledWith("TL-B1", undefined, "adapter");
    expect(container.textContent).toContain("未配置靶场实例地址（HTTP 503）");
    expect(container.textContent).toContain("VERILOOP_TRAINLAB_URL");
    expect(container.textContent).toContain("重试发起运行");

    // 选择「已批准脚本」后以 executor=script 发起
    const executorSelect = container.querySelector("#run-executor-select") as HTMLSelectElement;
    expect(executorSelect).not.toBeNull();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
      setter?.call(executorSelect, "script");
      executorSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => {
      startBtn.click();
    });
    await confirmRun();
    await flushPromises();
    expect(startRunSpy).toHaveBeenLastCalledWith("TL-B1", undefined, "script");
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
      corrected_count: 0,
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
        corrected_verdict: null,
        correction_reason: null,
        corrected_by: null,
        corrected_at: null,
        defects: [],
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
        corrected_verdict: null,
        correction_reason: null,
        corrected_by: null,
        corrected_at: null,
        defects: [],
      },
    ];

    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaseline]);
    vi.spyOn(runsApi, "listBaselineRuns").mockResolvedValue([mockRun]);
    vi.spyOn(runsApi, "listBaselineTestCases").mockResolvedValue([]);
    vi.spyOn(runsApi, "getRun").mockResolvedValue(mockRun);
    vi.spyOn(runsApi, "getRunExecutions").mockResolvedValue(mockExecutions);
    vi.spyOn(defectsApi, "listDefects").mockResolvedValue([]);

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
    await confirmRun();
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
    await confirmRun();
    await flushPromises();

    expect(container.textContent).toContain("所选用例不存在或不属于当前基线（HTTP 404）");
    expect(container.textContent).toContain("TC-MISSING-01");
    expect(container.textContent).toContain("重置为全部用例并刷新");
  });

  it("支持对执行记录提交结论更正（表单必填校验 + 保留原结论与更正后结论两者）", async () => {
    const initialRun: runsApi.TestRun = {
      id: "run-correct-1",
      baseline_id: "TL-B1",
      mode: "deterministic",
      target: "http://127.0.0.1:8100",
      started_at: "2026-11-28T08:00:00Z",
      finished_at: "2026-11-28T08:00:03Z",
      status: "finished",
      selected_case_ids: ["TC-dom.refund_lead-ECP-02"],
      corrected_count: 0,
      counts: {
        PASS: 0,
        FAIL: 1,
        ERROR: 0,
        BLOCKED: 0,
        INCONCLUSIVE: 0,
        SKIPPED: 0,
        pending: 0,
      },
      skipped: [],
    };

    const failExec: runsApi.ExecutionRecord = {
      id: "exec-fail-corr",
      run_id: initialRun.id,
      case_id: "TC-dom.refund_lead-ECP-02",
      expected: "out.refund_rate20",
      started_at: "2026-11-28T08:00:01Z",
      finished_at: "2026-11-28T08:00:02Z",
      prep: { status: "ready", steps: [], bindings: {}, failure: null },
      actual: {
        transport: "ok",
        http_status: 500,
        error_code: null,
        observed: {},
        evidence: [],
      },
      verdict: "FAIL",
      verdict_detail: {
        verdict: "FAIL",
        reason: "CHECK_FAILED",
        message: "服务端 500",
        checks: [],
      },
      corrected_verdict: null,
      correction_reason: null,
      corrected_by: null,
      corrected_at: null,
      defects: [{ id: "def-11112222-3333", status: "待确认" }],
    };

    const correctedExec: runsApi.ExecutionRecord = {
      ...failExec,
      corrected_verdict: "ERROR",
      correction_reason: "靶场服务未就绪导致 500",
      corrected_by: "测试工程师甲",
      corrected_at: "2026-11-28T08:05:00Z",
      defects: [{ id: "def-11112222-3333", status: "已撤销" }],
    };

    const updatedRun: runsApi.TestRun = {
      ...initialRun,
      corrected_count: 1,
      counts: { ...initialRun.counts, FAIL: 0, ERROR: 1 },
    };

    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaseline]);
    vi.spyOn(runsApi, "listBaselineRuns").mockResolvedValue([initialRun]);
    vi.spyOn(runsApi, "listBaselineTestCases").mockResolvedValue([]);
    vi.spyOn(runsApi, "getRun")
      .mockResolvedValueOnce(initialRun)
      .mockResolvedValueOnce(updatedRun);
    vi.spyOn(runsApi, "getRunExecutions").mockResolvedValue([failExec]);
    vi.spyOn(defectsApi, "listDefects").mockResolvedValue([]);
    const correctSpy = vi
      .spyOn(defectsApi, "correctExecutionVerdict")
      .mockResolvedValue(correctedExec);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/execution"]}>
          <ExecutionPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    // 展开更正表单
    const toggleBtn = container.querySelector(
      "button[aria-label='更正当前执行记录判定结论']"
    ) as HTMLButtonElement;
    expect(toggleBtn).not.toBeNull();
    await act(async () => {
      toggleBtn.click();
    });

    // 空表单直接提交应被校验拦截
    const submitBtn = Array.from(container.querySelectorAll("button[type='submit']")).find(
      (b) => b.textContent?.includes("提交结论更正")
    ) as HTMLButtonElement;
    await act(async () => {
      submitBtn.click();
    });
    expect(correctSpy).not.toHaveBeenCalled();
    expect(container.textContent).toContain("请选择更正后的判定结论");

    // 选择 ERROR 但不填理由也应被拦截
    const verdictSelect = container.querySelector(
      "#correction-verdict-select"
    ) as HTMLSelectElement;
    const operatorInput = container.querySelector(
      "#correction-operator-input"
    ) as HTMLInputElement;
    const reasonInput = container.querySelector(
      "#correction-reason-textarea"
    ) as HTMLTextAreaElement;

    await act(async () => {
      setNativeValue(verdictSelect, "ERROR");
      setNativeValue(operatorInput, "测试工程师甲");
    });
    await act(async () => {
      submitBtn.click();
    });
    expect(correctSpy).not.toHaveBeenCalled();
    expect(container.textContent).toContain("请填写更正理由（不能为空）");

    // 补全理由并提交
    await act(async () => {
      setNativeValue(reasonInput, "靶场服务未就绪导致 500");
    });
    await act(async () => {
      submitBtn.click();
    });
    await flushPromises();

    expect(correctSpy).toHaveBeenCalledWith("exec-fail-corr", {
      verdict: "ERROR",
      reason: "靶场服务未就绪导致 500",
      corrected_by: "测试工程师甲",
    });
    // 同时保留原结论 FAIL 与更正后结论 ERROR
    expect(container.textContent).toContain("原结论:");
    expect(container.textContent).toContain("FAIL");
    expect(container.textContent).toContain("更正后:");
    expect(container.textContent).toContain("ERROR");
    expect(container.textContent).toContain("靶场服务未就绪导致 500");
    expect(container.textContent).toContain("已更正 1 条");
  });

  it("在「本次运行缺陷」面板展示待确认缺陷并校准确认说明必填后确认缺陷", async () => {
    const mockRun: runsApi.TestRun = {
      id: "run-def-1",
      baseline_id: "TL-B1",
      mode: "deterministic",
      target: "http://127.0.0.1:8100",
      started_at: "2026-11-28T08:00:00Z",
      finished_at: "2026-11-28T08:00:03Z",
      status: "finished",
      selected_case_ids: ["TC-dom.refund_lead-ECP-02"],
      corrected_count: 0,
      counts: {
        PASS: 0,
        FAIL: 1,
        ERROR: 0,
        BLOCKED: 0,
        INCONCLUSIVE: 0,
        SKIPPED: 0,
        pending: 0,
      },
      skipped: [],
    };

    const pendingDefect: defectsApi.Defect = {
      id: "defect-aaaa1111-bbbb",
      status: "待确认",
      execution_id: "exec-d1",
      case_id: "TC-dom.refund_lead-ECP-02",
      run_id: mockRun.id,
      baseline_id: "TL-B1",
      description: null,
      created_at: "2026-11-28T08:00:03Z",
      confirmed_at: null,
      closed_at: null,
      reason: null,
    };

    const confirmedDefect: defectsApi.Defect = {
      ...pendingDefect,
      status: "已确认",
      description: "经复核确认 TrainLab 退票费率取整存在错误",
      confirmed_at: "2026-11-28T08:10:00Z",
    };

    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaseline]);
    vi.spyOn(runsApi, "listBaselineRuns").mockResolvedValue([mockRun]);
    vi.spyOn(runsApi, "listBaselineTestCases").mockResolvedValue([]);
    vi.spyOn(runsApi, "getRun").mockResolvedValue(mockRun);
    vi.spyOn(runsApi, "getRunExecutions").mockResolvedValue([]);
    vi.spyOn(defectsApi, "listDefects").mockResolvedValue([pendingDefect]);
    const confirmSpy = vi
      .spyOn(defectsApi, "confirmDefect")
      .mockResolvedValue(confirmedDefect);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/execution"]}>
          <ExecutionPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    // 切换到「本次运行缺陷 (1)」页签
    const defectsTabBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("本次运行缺陷 (1)")
    ) as HTMLButtonElement;
    expect(defectsTabBtn).not.toBeUndefined();
    await act(async () => {
      defectsTabBtn.click();
    });

    expect(container.textContent).toContain("待确认");
    expect(container.textContent).toContain("TC-dom.refund_lead-ECP-02");

    // 确认缺陷状态徽章未复用判定结论颜色 hex
    const defectBadge = container.querySelector("[data-defect-status='PENDING_CONFIRM']");
    expect(defectBadge).not.toBeNull();
    expect(defectBadge?.className).not.toContain("#a1202d");

    // 展开确认表单
    const confirmOpenBtn = container.querySelector(
      "button[aria-label='确认缺陷 defect-a']"
    ) as HTMLButtonElement;
    expect(confirmOpenBtn).not.toBeNull();
    await act(async () => {
      confirmOpenBtn.click();
    });

    // 说明为空提交应被校验拦截
    const submitConfirmBtn = Array.from(
      container.querySelectorAll("button[type='submit']")
    ).find((b) => b.textContent?.includes("提交确认")) as HTMLButtonElement;
    await act(async () => {
      submitConfirmBtn.click();
    });
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(container.textContent).toContain("请填写缺陷确认说明（不能为空）");

    // 填写确认说明后提交
    const descArea = container.querySelector(
      `#defect-confirm-desc-${pendingDefect.id}`
    ) as HTMLTextAreaElement;
    await act(async () => {
      setNativeValue(descArea, "经复核确认 TrainLab 退票费率取整存在错误");
    });
    await act(async () => {
      submitConfirmBtn.click();
    });
    await flushPromises();

    expect(confirmSpy).toHaveBeenCalledWith(pendingDefect.id, {
      description: "经复核确认 TrainLab 退票费率取整存在错误",
    });
    expect(container.textContent).toContain("已确认");
    expect(container.textContent).toContain("经复核确认 TrainLab 退票费率取整存在错误");
  });

  it("listDefects 被拒绝时不显示「(0)」或「暂无缺陷」，而是展示加载失败提示并提供重试", async () => {
    const mockRun: runsApi.TestRun = {
      id: "run-err-defects-1",
      baseline_id: "TL-B1",
      mode: "deterministic",
      target: "http://127.0.0.1:8100",
      started_at: "2026-11-28T08:00:00Z",
      finished_at: "2026-11-28T08:00:03Z",
      status: "finished",
      selected_case_ids: ["TC-dom.refund_lead-ECP-02"],
      corrected_count: 0,
      counts: {
        PASS: 0,
        FAIL: 1,
        ERROR: 0,
        BLOCKED: 0,
        INCONCLUSIVE: 0,
        SKIPPED: 0,
        pending: 0,
      },
      skipped: [],
    };

    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaseline]);
    vi.spyOn(runsApi, "listBaselineRuns").mockResolvedValue([mockRun]);
    vi.spyOn(runsApi, "listBaselineTestCases").mockResolvedValue([]);
    vi.spyOn(runsApi, "getRun").mockResolvedValue(mockRun);
    vi.spyOn(runsApi, "getRunExecutions").mockResolvedValue([]);
    const listDefectsSpy = vi
      .spyOn(defectsApi, "listDefects")
      .mockRejectedValueOnce(new ApiError("服务器内部错误", 500))
      .mockResolvedValueOnce([]);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/execution"]}>
          <ExecutionPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    // 不得出现误导性的 (0) 或 0 条
    expect(container.textContent).not.toContain("本次运行缺陷 (0)");
    expect(container.textContent).not.toContain("本次运行缺陷 0 条");
    expect(container.textContent).toContain("本次运行缺陷（加载失败）");
    expect(container.textContent).toContain("缺陷列表加载失败");

    // 切换到缺陷页签，应看到错误提示与重试按钮而非「暂无符合条件的缺陷」
    const defectsTabBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("本次运行缺陷（加载失败）")
    ) as HTMLButtonElement;
    expect(defectsTabBtn).not.toBeUndefined();
    await act(async () => {
      defectsTabBtn.click();
    });

    expect(container.textContent).not.toContain("本次运行暂无符合条件的缺陷");
    expect(container.textContent).toContain("服务器内部错误");

    // 点击「重试加载缺陷」成功后恢复正常 (0) 与空状态
    const retryBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("重试加载缺陷")
    ) as HTMLButtonElement;
    expect(retryBtn).not.toBeUndefined();
    await act(async () => {
      retryBtn.click();
    });
    await flushPromises();

    expect(listDefectsSpy).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain("本次运行缺陷 (0)");
    expect(container.textContent).toContain("本次运行暂无符合条件的缺陷");
  });

  it("执行页展示状态转换用例的准备步骤，并在 BLOCKED 时醒目显示阻塞原因", async () => {
    const stRun: runsApi.TestRun = {
      id: "run-st-blocked-1",
      baseline_id: "TL-B1",
      mode: "deterministic",
      target: "http://127.0.0.1:8100",
      started_at: "2026-11-30T10:00:00Z",
      finished_at: "2026-11-30T10:00:04Z",
      status: "finished",
      selected_case_ids: ["TC-sm.order-ST-01", "TC-sm.refund_request-ST-05"],
      corrected_count: 0,
      counts: {
        PASS: 1,
        FAIL: 0,
        ERROR: 0,
        BLOCKED: 1,
        INCONCLUSIVE: 0,
        SKIPPED: 0,
        pending: 0,
      },
      skipped: [],
    };

    const stCases: runsApi.BaselineTestCaseItem[] = [
      {
        test_case: {
          id: "TC-sm.order-ST-01",
          method: "ST",
          constraint: "sm.order",
          requirements: ["REQ-PAY-05"],
          expected: "out.sm_order_t1",
          baseline: "TL-B1",
          preconditions: ["sm.order: 待支付"],
          derivation: { kind: "transition", transition: "T1", state: "待支付", event: "支付回执" },
        },
        outcome: { id: "out.sm_order_t1", kind: "accept" },
      },
      {
        test_case: {
          id: "TC-sm.refund_request-ST-05",
          method: "ST",
          constraint: "sm.refund_request",
          requirements: ["REQ-RFD-03"],
          expected: "out.sm_refund_t5",
          baseline: "TL-B1",
          preconditions: ["sm.refund_request: 退款处理中"],
          derivation: { kind: "transition", transition: "T5", state: "退款处理中", event: "退款成功" },
        },
        outcome: { id: "out.sm_refund_t5", kind: "accept" },
      },
    ];

    const execPass: runsApi.ExecutionRecord = {
      id: "exec-st-pass",
      run_id: stRun.id,
      case_id: "TC-sm.order-ST-01",
      expected: "out.sm_order_t1",
      started_at: "2026-11-30T10:00:00Z",
      finished_at: "2026-11-30T10:00:01Z",
      prep: {
        status: "ready",
        steps: [
          { name: "登录购票账户", ok: true, detail: "HTTP 200" },
          { name: "下单建立待支付订单", ok: true, detail: "HTTP 201" },
        ],
        bindings: { order_id: "ORD-1001" },
        failure: null,
      },
      actual: { transport: "ok", http_status: 200, error_code: null, observed: {}, evidence: [] },
      verdict: "PASS",
      verdict_detail: { verdict: "PASS", reason: "OK", message: "状态迁移与观察值均符合预期", checks: [] },
      corrected_verdict: null,
      correction_reason: null,
      corrected_by: null,
      corrected_at: null,
      defects: [],
    };

    const execBlocked: runsApi.ExecutionRecord = {
      id: "exec-st-blocked",
      run_id: stRun.id,
      case_id: "TC-sm.refund_request-ST-05",
      expected: "out.sm_refund_t5",
      started_at: "2026-11-30T10:00:02Z",
      finished_at: "2026-11-30T10:00:03Z",
      prep: {
        status: "failed",
        steps: [
          { name: "准备退款前置状态", ok: false, detail: "不可独立停留在退款处理中" },
        ],
        bindings: {},
        failure: {
          step: "准备退款前置状态",
          kind: "precondition_unmet",
          message: "退款处理中不可独立建立，提交或重试会立即处理结果",
        },
      },
      actual: null,
      verdict: "BLOCKED",
      verdict_detail: {
        verdict: "BLOCKED",
        reason: "PRECONDITION_UNMET",
        message: "前置状态「退款处理中」无法建立，无法触发目标事件",
        checks: [],
      },
      corrected_verdict: null,
      correction_reason: null,
      corrected_by: null,
      corrected_at: null,
      defects: [],
    };

    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaseline]);
    vi.spyOn(runsApi, "listBaselineRuns").mockResolvedValue([stRun]);
    vi.spyOn(runsApi, "listBaselineTestCases").mockResolvedValue(stCases);
    vi.spyOn(runsApi, "getRun").mockResolvedValue(stRun);
    vi.spyOn(runsApi, "getRunExecutions").mockResolvedValue([execPass, execBlocked]);
    vi.spyOn(defectsApi, "listDefects").mockResolvedValue([]);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/execution"]}>
          <ExecutionPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    // 列表摘要展示 ST 准备步数及 BLOCKED 阻塞原因
    expect(container.textContent).toContain("准备 2 步");
    expect(container.textContent).toContain("准备 1 步");
    expect(container.textContent).toContain("阻塞原因: 前置状态「退款处理中」无法建立");

    // 选中 PASS 状态转换用例：显示状态转换上下文与带序号的准备步骤
    expect(container.textContent).toContain("状态转换上下文");
    expect(container.textContent).toContain("支付回执");
    expect(container.textContent).toContain("登录购票账户");
    expect(container.textContent).toContain("下单建立待支付订单");

    // 点击切换到 BLOCKED 执行记录，显示专用的 BLOCKED 原因说明与失败步骤
    const blockedBtn = container.querySelector(
      "button[aria-label='展开用例 TC-sm.refund_request-ST-05 执行证据']"
    ) as HTMLButtonElement;
    expect(blockedBtn).not.toBeNull();
    await act(async () => {
      blockedBtn.click();
    });

    expect(container.textContent).toContain("执行被阻塞（BLOCKED）：前置条件无法满足");
    expect(container.textContent).toContain("PRECONDITION_UNMET");
    expect(container.textContent).toContain("退款处理中不可独立建立");
  });

  it("左侧基线运行列表卡片展示 BLOCKED、INCONCLUSIVE 与 ERROR 等全部结论数量", async () => {
    const mixedRun: runsApi.TestRun = {
      id: "run-card-counts-1",
      baseline_id: "TL-B1",
      mode: "deterministic",
      target: "http://127.0.0.1:8100",
      started_at: "2026-12-01T10:00:00Z",
      finished_at: "2026-12-01T10:00:05Z",
      status: "finished",
      selected_case_ids: Array.from({ length: 12 }, (_, i) => `TC-${i + 1}`),
      corrected_count: 1,
      counts: {
        PASS: 2,
        FAIL: 1,
        ERROR: 1,
        BLOCKED: 5,
        INCONCLUSIVE: 2,
        SKIPPED: 1,
        pending: 0,
      },
      skipped: [{ case_id: "TC-12", reason: "暂不支持判定表用例" }],
    };

    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([mockBaseline]);
    vi.spyOn(runsApi, "listBaselineRuns").mockResolvedValue([mixedRun]);
    vi.spyOn(runsApi, "listBaselineTestCases").mockResolvedValue([]);
    vi.spyOn(runsApi, "getRun").mockResolvedValue(mixedRun);
    vi.spyOn(runsApi, "getRunExecutions").mockResolvedValue([]);
    vi.spyOn(defectsApi, "listDefects").mockResolvedValue([]);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/execution"]}>
          <ExecutionPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    const runCardBtn = container.querySelector(
      "button[aria-label*='查看运行 run-card']"
    ) as HTMLButtonElement;
    expect(runCardBtn).not.toBeNull();
    expect(runCardBtn.textContent).toContain("FAIL 1");
    expect(runCardBtn.textContent).toContain("PASS 2");
    expect(runCardBtn.textContent).toContain("ERROR 1");
    expect(runCardBtn.textContent).toContain("BLOCKED 5");
    expect(runCardBtn.textContent).toContain("INCONCLUSIVE 2");
    expect(runCardBtn.textContent).toContain("SKIPPED 1");
  });
});
