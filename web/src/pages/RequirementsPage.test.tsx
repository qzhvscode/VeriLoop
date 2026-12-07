import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import ReactDOMServer from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { RequirementsPage } from "./RequirementsPage";
import * as modelsApi from "@/api/models";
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

describe("RequirementsPage 组件测试 (T14.5 第 3 条)", () => {
  let container: HTMLDivElement;
  let root: Root;

  const sampleModel: modelsApi.ConstraintModel = {
    requirements: [
      { id: "REQ-01", text: "订单人数必须在 1 至 5 人之间" },
      { id: "REQ-02", text: "退票手续费按梯次计算" },
    ],
    variables: [],
    domains: [
      {
        id: "dom.passenger_count",
        refines: ["REQ-01"],
        origin: { kind: "manual" },
        review: { status: "approved", reviewer: "演示数据", comment: "通过" },
        excerpt: "订单人数必须在 1 至 5 人之间",
        variable: "var.passenger_count",
        partitions: [
          {
            name: "valid_count",
            valid: true,
            interval: { lower: 1, lower_closed: true, upper: 5, upper_closed: true },
          },
        ],
        on_invalid: "out.reject",
      },
    ],
    decision_tables: [],
    state_machines: [],
    outcomes: [{ id: "out.reject", kind: "reject", http_status: 422 }],
    observations: [],
  };

  const sampleReqViews: modelsApi.RequirementView[] = [
    {
      id: "REQ-01",
      text: "订单人数必须在 1 至 5 人之间",
      status: "已精化",
      clarification_question: null,
    },
    {
      id: "REQ-02",
      text: "退票手续费按梯次计算",
      status: "未精化",
      clarification_question: null,
    },
  ];

  const sampleBaselineSummary: modelsApi.BaselineSummary = {
    id: "TL-B1",
    parent: null,
    created_at: "2026-11-28T10:00:00Z",
    approved_by: "演示数据",
    change_request: null,
    content_hash: "hash-b1",
    derived: true,
    derived_at: "2026-11-28T10:10:00Z",
  };

  const flushPromises = async () => {
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
  };

  beforeEach(() => {
    localStorage.clear();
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

  it("默认无模型时呈现规范空状态与引导操作", () => {
    const html = ReactDOMServer.renderToString(
      <MemoryRouter>
        <RequirementsPage />
      </MemoryRouter>
    );
    expect(html).toContain("需求评审");
    expect(html).toContain("暂无载入的约束模型");
    expect(html).toContain("导入约束模型");
    expect(html).toContain("建立需求基线");
    expect(html).toContain("基线差异比对");
  });

  it("支持单条编辑，校验失败 422 时逐条显示违反的规则，保存成功后更新提示", async () => {
    vi.spyOn(modelsApi, "getModel").mockResolvedValue({
      id: "m-edit-1",
      model: sampleModel,
    });
    vi.spyOn(modelsApi, "validateModel").mockResolvedValue({ valid: true, errors: [] });
    vi.spyOn(modelsApi, "listRequirements").mockResolvedValue(sampleReqViews);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([]);
    vi.spyOn(modelsApi, "listChangeRequests").mockResolvedValue([]);

    const updateSpy = vi
      .spyOn(modelsApi, "updateConstraintItem")
      .mockRejectedValueOnce(
        new ApiError("模型校验失败", 422, "Unprocessable Content", {
          errors: [
            {
              rule: "V5",
              path: "domains.dom.passenger_count.partitions",
              message: "区间上下界重叠",
            },
          ],
        })
      )
      .mockResolvedValueOnce({
        category: "domains",
        content: {
          ...sampleModel.domains[0]!,
          review: { status: "draft" },
        },
        review_status: "draft",
      });

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/requirements?id=m-edit-1"]}>
          <RequirementsPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    // 点击「编辑条目 dom.passenger_count」
    const editBtn = container.querySelector(
      "button[aria-label='编辑条目 dom.passenger_count']"
    ) as HTMLButtonElement;
    expect(editBtn).not.toBeNull();
    await act(async () => {
      editBtn.click();
    });

    // 提交触发 422 规则违反提示
    const saveBtn = Array.from(container.querySelectorAll("button[type='submit']")).find((b) =>
      b.textContent?.includes("保存条目并重新校验")
    ) as HTMLButtonElement;
    expect(saveBtn).not.toBeUndefined();
    await act(async () => {
      saveBtn.click();
    });
    await flushPromises();

    expect(container.textContent).toContain("V5");
    expect(container.textContent).toContain("domains.dom.passenger_count.partitions");
    expect(container.textContent).toContain("区间上下界重叠");

    // 第二次提交成功
    await act(async () => {
      saveBtn.click();
    });
    await flushPromises();

    expect(updateSpy).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain("已保存并退回「草稿 (draft)」");
  });

  it("支持标记需求「需澄清」并校验澄清问题非空", async () => {
    vi.spyOn(modelsApi, "getModel").mockResolvedValue({
      id: "m-clarify-1",
      model: sampleModel,
    });
    vi.spyOn(modelsApi, "validateModel").mockResolvedValue({ valid: true, errors: [] });
    vi.spyOn(modelsApi, "listRequirements").mockResolvedValue(sampleReqViews);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([]);
    vi.spyOn(modelsApi, "listChangeRequests").mockResolvedValue([]);

    const clarifySpy = vi
      .spyOn(modelsApi, "markRequirementClarification")
      .mockResolvedValue({
        id: "REQ-01",
        text: sampleModel.requirements[0]!.text,
        status: "需澄清",
        clarification_question: "节假日高峰期人数上限是否仍然为 5 人？",
      });

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/requirements?id=m-clarify-1"]}>
          <RequirementsPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    const clarifyBtn = container.querySelector(
      "button[aria-label='标记需求 REQ-01 需澄清']"
    ) as HTMLButtonElement;
    expect(clarifyBtn).not.toBeNull();
    await act(async () => {
      clarifyBtn.click();
    });

    // 空问题直接提交应被拦截
    const submitClarifyBtn = Array.from(
      container.querySelectorAll("button[type='submit']")
    ).find((b) => b.textContent?.includes("确认标记需澄清")) as HTMLButtonElement;
    await act(async () => {
      submitClarifyBtn.click();
    });
    expect(clarifySpy).not.toHaveBeenCalled();
    expect(container.textContent).toContain("请填写澄清问题（不能为空）");

    // 填写问题并提交
    const qArea = container.querySelector(
      "#clarification-question-input"
    ) as HTMLTextAreaElement;
    await act(async () => {
      setNativeValue(qArea, "节假日高峰期人数上限是否仍然为 5 人？");
    });
    await act(async () => {
      submitClarifyBtn.click();
    });
    await flushPromises();

    expect(clarifySpy).toHaveBeenCalledWith(
      "m-clarify-1",
      "REQ-01",
      "节假日高峰期人数上限是否仍然为 5 人？"
    );
    expect(container.textContent).toContain("需澄清");
    expect(container.textContent).toContain("节假日高峰期人数上限是否仍然为 5 人？");
  });

  it("支持提交变更请求，并在建立非首个基线时从列表选择已登记的变更请求", async () => {
    const openCr: modelsApi.ChangeRequest = {
      id: "CR-001",
      legacy: false,
      problem: "乘客上限需随活动放宽至 6 人",
      change: "调整 REQ-01 与 dom.passenger_count 上界",
      affected: ["REQ-01"],
      created_at: "2026-11-29T08:00:00Z",
      from_baseline: "TL-B1",
      to_baseline: null,
    };

    vi.spyOn(modelsApi, "getModel").mockResolvedValue({
      id: "m-cr-1",
      model: sampleModel,
    });
    vi.spyOn(modelsApi, "validateModel").mockResolvedValue({ valid: true, errors: [] });
    vi.spyOn(modelsApi, "listRequirements").mockResolvedValue(sampleReqViews);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([sampleBaselineSummary]);
    vi.spyOn(modelsApi, "getBaseline").mockResolvedValue({
      id: "TL-B1",
      parent: null,
      created_at: "2026-11-28T10:00:00Z",
      approved_by: "演示数据",
      change_request: null,
      content_hash: "hash-b1",
      snapshot: sampleModel,
    });
    vi.spyOn(modelsApi, "listChangeRequests").mockResolvedValue([]);

    const createCrSpy = vi
      .spyOn(modelsApi, "createChangeRequest")
      .mockResolvedValue(openCr);
    const createBaselineSpy = vi
      .spyOn(modelsApi, "createBaseline")
      .mockResolvedValue({
        id: "TL-B2",
        parent: "TL-B1",
        created_at: "2026-11-29T09:00:00Z",
        approved_by: "测试负责人",
        change_request: "CR-001",
        content_hash: "hash-b2",
        snapshot: sampleModel,
      });

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/requirements?id=m-cr-1"]}>
          <RequirementsPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    // 1. 打开变更请求弹窗并填写提交
    const openCrBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("提交变更请求")
    ) as HTMLButtonElement;
    expect(openCrBtn).not.toBeUndefined();
    await act(async () => {
      openCrBtn.click();
    });

    const submitCrBtn = Array.from(container.querySelectorAll("button[type='submit']")).find(
      (b) => b.textContent?.includes("提交变更请求")
    ) as HTMLButtonElement;

    // 必填校验
    await act(async () => {
      submitCrBtn.click();
    });
    expect(createCrSpy).not.toHaveBeenCalled();
    expect(container.textContent).toContain("请填写变更问题描述（不能为空）");

    const problemInput = container.querySelector("#cr-problem-input") as HTMLTextAreaElement;
    const changeInput = container.querySelector("#cr-change-input") as HTMLTextAreaElement;
    await act(async () => {
      setNativeValue(problemInput, "乘客上限需随活动放宽至 6 人");
      setNativeValue(changeInput, "调整 REQ-01 与 dom.passenger_count 上界");
    });
    await act(async () => {
      submitCrBtn.click();
    });
    await flushPromises();

    expect(createCrSpy).toHaveBeenCalledWith("m-cr-1", {
      problem: "乘客上限需随活动放宽至 6 人",
      change: "调整 REQ-01 与 dom.passenger_count 上界",
      affected: ["REQ-01"],
      from_baseline: "TL-B1",
    });
    expect(container.textContent).toContain("CR-001");

    // 2. 打开建立基线对话框（非首个基线），选择父基线 TL-B1 与变更请求 CR-001 建立 TL-B2
    const openBaselineBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("建立需求基线")
    ) as HTMLButtonElement;
    await act(async () => {
      openBaselineBtn.click();
    });

    expect(container.textContent).toContain("建立迭代需求基线");
    const crSelect = container.querySelector("#change-request-select") as HTMLSelectElement;
    expect(crSelect).not.toBeNull();
    expect(crSelect.value).toBe("CR-001");

    const approvedByInput = container.querySelector("#approved-by-input") as HTMLInputElement;
    const confirmBaselineBtn = Array.from(
      container.querySelectorAll("button[type='submit']")
    ).find((b) => b.textContent?.includes("确认封版并建立基线")) as HTMLButtonElement;

    // 校验 1：批准人为空时拦截提交
    await act(async () => {
      confirmBaselineBtn.click();
    });
    expect(createBaselineSpy).not.toHaveBeenCalled();
    expect(container.textContent).toContain("请填写批准人姓名（approved_by）");

    // 校验 2：填上批准人但清空变更请求选择时拦截提交
    await act(async () => {
      setNativeValue(approvedByInput, "测试负责人");
      setNativeValue(crSelect, "");
    });
    await act(async () => {
      confirmBaselineBtn.click();
    });
    expect(createBaselineSpy).not.toHaveBeenCalled();
    expect(container.textContent).toContain("非首个基线必须选择一个源基线一致且尚未绑定目标基线的变更请求");

    // 选中 CR-001 后提交成功
    await act(async () => {
      setNativeValue(crSelect, "CR-001");
    });
    await act(async () => {
      confirmBaselineBtn.click();
    });
    await flushPromises();

    expect(createBaselineSpy).toHaveBeenCalledWith("m-cr-1", {
      id: "TL-B2",
      approved_by: "测试负责人",
      parent: "TL-B1",
      change_request: "CR-001",
    });
  });

  it("修订基线内需求原文前校验需选择变更请求，且 legacy 变更请求显示为「历史引用」", async () => {
    const legacyCr: modelsApi.ChangeRequest = {
      id: "CR-LEGACY-99",
      legacy: true,
      problem: null,
      change: null,
      affected: [],
      created_at: null,
      from_baseline: null,
      to_baseline: "TL-B1",
    };

    const activeCr: modelsApi.ChangeRequest = {
      id: "CR-002",
      legacy: false,
      problem: "乘客上限需说明特殊购票渠道",
      change: "补充 REQ-01 描述",
      affected: ["REQ-01"],
      created_at: "2026-11-29T09:10:00Z",
      from_baseline: "TL-B1",
      to_baseline: null,
    };

    vi.spyOn(modelsApi, "getModel").mockResolvedValue({
      id: "m-edit-req-1",
      model: sampleModel,
    });
    vi.spyOn(modelsApi, "validateModel").mockResolvedValue({ valid: true, errors: [] });
    vi.spyOn(modelsApi, "listRequirements").mockResolvedValue(sampleReqViews);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([sampleBaselineSummary]);
    vi.spyOn(modelsApi, "getBaseline").mockResolvedValue({
      id: "TL-B1",
      parent: null,
      created_at: "2026-11-28T10:00:00Z",
      approved_by: "演示数据",
      change_request: null,
      content_hash: "hash-b1",
      snapshot: sampleModel,
    });
    vi.spyOn(modelsApi, "listChangeRequests").mockResolvedValue([activeCr, legacyCr]);

    const updateReqSpy = vi
      .spyOn(modelsApi, "updateRequirementText")
      .mockResolvedValue({
        id: "REQ-01",
        text: "订单人数必须在 1 至 5 人之间（含儿童票）",
        status: "已精化",
        clarification_question: null,
      });

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/requirements?id=m-edit-req-1"]}>
          <RequirementsPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    // 1. 展开变更请求列表，校验 legacy 显示为「历史引用」
    const toggleCrBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("展开查看变更请求")
    ) as HTMLButtonElement;
    expect(toggleCrBtn).not.toBeUndefined();
    await act(async () => {
      toggleCrBtn.click();
    });
    expect(container.textContent).toContain("CR-LEGACY-99");
    expect(container.textContent).toContain("历史引用");

    // 2. 点击「修订需求 REQ-01 原文」
    const editReqBtn = container.querySelector(
      "button[aria-label='修订需求 REQ-01 原文']"
    ) as HTMLButtonElement;
    expect(editReqBtn).not.toBeNull();
    await act(async () => {
      editReqBtn.click();
    });

    const textArea = container.querySelector("#edit-req-text-input") as HTMLTextAreaElement;
    const reqCrSelect = container.querySelector("#edit-req-cr-select") as HTMLSelectElement;
    const saveReqBtn = Array.from(container.querySelectorAll("button[type='submit']")).find(
      (b) => b.textContent?.includes("保存需求原文")
    ) as HTMLButtonElement;

    // 校验 1：原文为空被拦截
    await act(async () => {
      setNativeValue(textArea, "   ");
    });
    await act(async () => {
      saveReqBtn.click();
    });
    expect(updateReqSpy).not.toHaveBeenCalled();
    expect(container.textContent).toContain("需求原文不能为空");

    // 校验 2：已入基线需求修改原文但未选变更请求时被拦截
    await act(async () => {
      setNativeValue(textArea, "订单人数必须在 1 至 5 人之间（含儿童票）");
      setNativeValue(reqCrSelect, "");
    });
    await act(async () => {
      saveReqBtn.click();
    });
    expect(updateReqSpy).not.toHaveBeenCalled();
    expect(container.textContent).toContain("修订基线内的需求原文时必须先选择一个变更请求");

    // 选中 CR-002 后成功提交
    await act(async () => {
      setNativeValue(reqCrSelect, "CR-002");
    });
    await act(async () => {
      saveReqBtn.click();
    });
    await flushPromises();

    expect(updateReqSpy).toHaveBeenCalledWith("m-edit-req-1", "REQ-01", {
      text: "订单人数必须在 1 至 5 人之间（含儿童票）",
      change_request: "CR-002",
    });
  });

  it("基线快照加载失败时展示错误与重试，且在成功前所有需求按已进入基线从严拦截原文修订", async () => {
    const req02Cr: modelsApi.ChangeRequest = {
      id: "CR-003",
      legacy: false,
      problem: "退票手续费描述需微调",
      change: "补充 REQ-02 梯次说明",
      affected: ["REQ-02"],
      created_at: "2026-11-29T09:20:00Z",
      from_baseline: "TL-B1",
      to_baseline: null,
    };

    const snapshotOnlyReq01: modelsApi.ConstraintModel = {
      ...sampleModel,
      requirements: sampleModel.requirements.slice(0, 1),
    };

    vi.spyOn(modelsApi, "getModel").mockResolvedValue({
      id: "m-snap-err-1",
      model: sampleModel,
    });
    vi.spyOn(modelsApi, "validateModel").mockResolvedValue({ valid: true, errors: [] });
    vi.spyOn(modelsApi, "listRequirements").mockResolvedValue(sampleReqViews);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([sampleBaselineSummary]);
    const getBaselineSpy = vi
      .spyOn(modelsApi, "getBaseline")
      .mockRejectedValueOnce(new ApiError("快照服务暂时不可用", 503))
      .mockResolvedValueOnce({
        id: "TL-B1",
        parent: null,
        created_at: "2026-11-28T10:00:00Z",
        approved_by: "演示数据",
        change_request: null,
        content_hash: "hash-b1",
        snapshot: snapshotOnlyReq01,
      });
    vi.spyOn(modelsApi, "listChangeRequests").mockResolvedValue([req02Cr]);
    const updateReqSpy = vi
      .spyOn(modelsApi, "updateRequirementText")
      .mockResolvedValue({
        id: "REQ-02",
        text: "退票手续费按距发车时间梯次计算",
        status: "未精化",
        clarification_question: null,
      });

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/requirements?id=m-snap-err-1"]}>
          <RequirementsPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    // 1. 页面展示基线快照加载失败提示与「重试加载快照」按钮
    expect(container.textContent).toContain("基线快照加载失败");
    expect(container.textContent).toContain("按「已进入基线」处理");
    const retrySnapshotBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("重试加载快照")
    ) as HTMLButtonElement;
    expect(retrySnapshotBtn).not.toBeUndefined();

    // 2. 切换到 REQ-02，在快照失败状态下尝试修订未包含在 TL-B1 的 REQ-02：仍必须选择变更请求，否则本地拦截
    const selectReq02Btn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("REQ-02")
    ) as HTMLButtonElement;
    expect(selectReq02Btn).not.toBeUndefined();
    await act(async () => {
      selectReq02Btn.click();
    });

    const editReq02Btn = container.querySelector(
      "button[aria-label='修订需求 REQ-02 原文']"
    ) as HTMLButtonElement;
    expect(editReq02Btn).not.toBeNull();
    await act(async () => {
      editReq02Btn.click();
    });

    expect(container.textContent).toContain("所有需求均按已进入基线处理，修订原文必须先选择变更请求");
    const textArea1 = container.querySelector("#edit-req-text-input") as HTMLTextAreaElement;
    const crSelect1 = container.querySelector("#edit-req-cr-select") as HTMLSelectElement;
    const saveReqBtn1 = Array.from(container.querySelectorAll("button[type='submit']")).find((b) =>
      b.textContent?.includes("保存需求原文")
    ) as HTMLButtonElement;

    await act(async () => {
      setNativeValue(textArea1, "退票手续费按距发车时间梯次计算");
      setNativeValue(crSelect1, "");
    });
    await act(async () => {
      saveReqBtn1.click();
    });
    expect(updateReqSpy).not.toHaveBeenCalled();
    expect(container.textContent).toContain("修订基线内的需求原文时必须先选择一个变更请求");

    // 关闭对话框并点击「重试加载快照」
    const cancelBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "取消"
    ) as HTMLButtonElement;
    await act(async () => {
      cancelBtn.click();
    });

    await act(async () => {
      retrySnapshotBtn.click();
    });
    await flushPromises();

    expect(getBaselineSpy).toHaveBeenCalledTimes(2);
    expect(container.textContent).not.toContain("基线快照加载失败");

    // 3. 重试加载全部快照成功后，确认 REQ-02 不在任何基线内，不选变更请求即可保存
    const editReq02BtnAfter = container.querySelector(
      "button[aria-label='修订需求 REQ-02 原文']"
    ) as HTMLButtonElement;
    await act(async () => {
      editReq02BtnAfter.click();
    });

    expect(container.textContent).not.toContain("基线快照加载失败");
    const textArea2 = container.querySelector("#edit-req-text-input") as HTMLTextAreaElement;
    const crSelect2 = container.querySelector("#edit-req-cr-select") as HTMLSelectElement;
    const saveReqBtn2 = Array.from(container.querySelectorAll("button[type='submit']")).find((b) =>
      b.textContent?.includes("保存需求原文")
    ) as HTMLButtonElement;

    await act(async () => {
      setNativeValue(textArea2, "退票手续费按距发车时间梯次计算");
      setNativeValue(crSelect2, "");
    });
    await act(async () => {
      saveReqBtn2.click();
    });
    await flushPromises();

    expect(updateReqSpy).toHaveBeenCalledWith("m-snap-err-1", "REQ-02", {
      text: "退票手续费按距发车时间梯次计算",
      change_request: null,
    });
  });

  it("支持新增与编辑预期结果，422 校验失败时逐条显示规则和路径，保存后提示受影响条目退回草稿", async () => {
    const modelWithDefs: modelsApi.ConstraintModel = {
      ...sampleModel,
      outcomes: [
        {
          id: "out.reject",
          kind: "reject",
          http_status: 422,
          error_code: "INVALID_PASSENGER",
          assertions: [{ target: "order.status", op: "eq", expr: "'已取消'" }],
        },
      ],
      observations: [
        {
          id: "order.status",
          type: "string",
          definition: "订单状态文字",
        },
      ],
    };

    vi.spyOn(modelsApi, "getModel").mockResolvedValue({
      id: "m-def-1",
      model: modelWithDefs,
    });
    vi.spyOn(modelsApi, "validateModel").mockResolvedValue({ valid: true, errors: [] });
    vi.spyOn(modelsApi, "listRequirements").mockResolvedValue(sampleReqViews);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([]);
    vi.spyOn(modelsApi, "listChangeRequests").mockResolvedValue([]);
    vi.spyOn(modelsApi, "listDefinitionChanges").mockResolvedValue([]);

    const createOutcomeSpy = vi
      .spyOn(modelsApi, "createOutcome")
      .mockRejectedValueOnce(
        new ApiError("模型校验失败", 422, "Unprocessable Entity", {
          errors: [
            {
              rule: "V9",
              path: "outcomes.out.bad.assertions.0.target",
              message: "观察量未声明",
            },
          ],
        })
      )
      .mockResolvedValueOnce({
        content: {
          id: "out.new_accept",
          kind: "accept",
          http_status: 200,
          error_code: null,
          assertions: [{ target: "order.status", op: "eq", expr: "'已支付'" }],
        },
        affected_item_ids: [],
        change: {
          id: "chg-1",
          target_id: "out.new_accept",
          kind: "outcome",
          changed_by: "负责人",
          changed_at: "2026-12-01T13:00:00Z",
          operation: "create",
          before: null,
          after: {
            id: "out.new_accept",
            kind: "accept",
            http_status: 200,
            error_code: null,
            assertions: [{ target: "order.status", op: "eq", expr: "'已支付'" }],
          },
        },
      });

    const updateOutcomeSpy = vi.spyOn(modelsApi, "updateOutcome").mockResolvedValue({
      content: {
        id: "out.reject",
        kind: "reject",
        http_status: 409,
        error_code: "INVALID_PASSENGER",
        assertions: [{ target: "order.status", op: "eq", expr: "'已取消'" }],
      },
      affected_item_ids: ["dom.passenger_count"],
      change: {
        id: "chg-2",
        target_id: "out.reject",
        kind: "outcome",
        changed_by: "负责人",
        changed_at: "2026-12-01T13:05:00Z",
        operation: "update",
        before: modelWithDefs.outcomes[0]!,
        after: {
          id: "out.reject",
          kind: "reject",
          http_status: 409,
          error_code: "INVALID_PASSENGER",
          assertions: [{ target: "order.status", op: "eq", expr: "'已取消'" }],
        },
      },
    });

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/requirements?id=m-def-1"]}>
          <RequirementsPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    // 1. 点击「新增预期结果」
    const newOutcomeBtn = container.querySelector(
      "button[aria-label='新增预期结果']"
    ) as HTMLButtonElement;
    expect(newOutcomeBtn).not.toBeNull();
    await act(async () => {
      newOutcomeBtn.click();
    });

    const changedByInput = container.querySelector("#def-changed-by-input") as HTMLInputElement;
    const idInput = container.querySelector("#def-id-input") as HTMLInputElement;
    const submitBtn = Array.from(container.querySelectorAll("button[type='submit']")).find((b) =>
      b.textContent?.includes("确认新增并校验")
    ) as HTMLButtonElement;

    // 修改人为空应先被前端校验拦截
    await act(async () => {
      setNativeValue(idInput, "out.new_accept");
      submitBtn.click();
    });
    expect(createOutcomeSpy).not.toHaveBeenCalled();
    expect(container.textContent).toContain("请填写修改人姓名或标识（changed_by）");

    // 填入修改人并添加一条引用未声明观察量的断言，触发 422 并校验 rule/path 显示
    const addAstBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("添加断言")
    ) as HTMLButtonElement;
    await act(async () => {
      setNativeValue(changedByInput, "负责人");
      addAstBtn.click();
    });
    const astTarget = container.querySelector("#ast-target-0") as HTMLInputElement;
    const astExpr = container.querySelector("#ast-expr-0") as HTMLInputElement;
    await act(async () => {
      setNativeValue(astTarget, "obs.unknown");
      setNativeValue(astExpr, "'ok'");
    });
    await act(async () => {
      submitBtn.click();
    });
    await flushPromises();

    expect(createOutcomeSpy).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("规则 V9");
    expect(container.textContent).toContain("outcomes.out.bad.assertions.0.target");
    expect(container.textContent).toContain("观察量未声明");

    // 修正观察量为 order.status 后再次提交成功
    await act(async () => {
      setNativeValue(astTarget, "order.status");
      setNativeValue(astExpr, "'已支付'");
    });
    await act(async () => {
      submitBtn.click();
    });
    await flushPromises();

    expect(createOutcomeSpy).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain("已新增定义 out.new_accept");

    // 2. 点击「编辑预期结果 out.reject」，保存后提示受影响条目退回草稿
    const editOutcomeBtn = container.querySelector(
      "button[aria-label='编辑预期结果 out.reject']"
    ) as HTMLButtonElement;
    expect(editOutcomeBtn).not.toBeNull();
    await act(async () => {
      editOutcomeBtn.click();
    });

    const httpInput = container.querySelector("#outcome-http-status-input") as HTMLInputElement;
    const saveEditBtn = Array.from(container.querySelectorAll("button[type='submit']")).find((b) =>
      b.textContent?.includes("保存修改并校验")
    ) as HTMLButtonElement;
    await act(async () => {
      setNativeValue(httpInput, "409");
    });
    await act(async () => {
      saveEditBtn.click();
    });
    await flushPromises();

    expect(updateOutcomeSpy).toHaveBeenCalledWith("m-def-1", "out.reject", {
      changed_by: "负责人",
      content: {
        id: "out.reject",
        kind: "reject",
        http_status: 409,
        error_code: "INVALID_PASSENGER",
        assertions: [{ target: "order.status", op: "eq", expr: "'已取消'" }],
      },
    });
    expect(container.textContent).toContain("dom.passenger_count");
    expect(container.textContent).toContain("已退回「草稿」");
  });

  it("预期结果类型用中性标签，页签带读屏标注；切到拒绝清空默认 200，编辑时不允许在 JSON 中改编号", async () => {
    const modelWithDefs: modelsApi.ConstraintModel = {
      ...sampleModel,
      outcomes: [
        { id: "out.ok", kind: "accept", http_status: 200, error_code: null, assertions: [] },
        { id: "out.reject", kind: "reject", http_status: 422, error_code: null, assertions: [] },
      ],
      observations: [],
    };
    vi.spyOn(modelsApi, "getModel").mockResolvedValue({ id: "m-def-2", model: modelWithDefs });
    vi.spyOn(modelsApi, "validateModel").mockResolvedValue({ valid: true, errors: [] });
    vi.spyOn(modelsApi, "listRequirements").mockResolvedValue(sampleReqViews);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([]);
    vi.spyOn(modelsApi, "listChangeRequests").mockResolvedValue([]);
    vi.spyOn(modelsApi, "listDefinitionChanges").mockResolvedValue([]);
    const updateOutcomeSpy = vi.spyOn(modelsApi, "updateOutcome");

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/requirements?id=m-def-2&panel=definitions"]}>
          <RequirementsPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    // 类型标签：中文 + 原值，且不使用判定结论 PASS / BLOCKED 的配色
    expect(container.textContent).toContain("接受 accept");
    expect(container.textContent).toContain("拒绝 reject");
    expect(container.innerHTML).not.toContain("#2e7346");
    expect(container.innerHTML).not.toContain("#835600");

    // 页签的读屏标注
    expect(container.querySelector("[role='tablist']")).not.toBeNull();
    const tabs = Array.from(container.querySelectorAll("[role='tab']"));
    expect(tabs).toHaveLength(3);
    expect(tabs[0]!.getAttribute("aria-selected")).toBe("true");
    await act(async () => {
      (tabs[1] as HTMLButtonElement).click();
    });
    expect(tabs[0]!.getAttribute("aria-selected")).toBe("false");
    expect(tabs[1]!.getAttribute("aria-selected")).toBe("true");
    await act(async () => {
      (tabs[0] as HTMLButtonElement).click();
    });

    // 新增时切到拒绝，默认 200 被清空
    await act(async () => {
      (container.querySelector("button[aria-label='新增预期结果']") as HTMLButtonElement).click();
    });
    const httpInput = container.querySelector("#outcome-http-status-input") as HTMLInputElement;
    expect(httpInput.value).toBe("200");
    await act(async () => {
      setNativeValue(container.querySelector("#outcome-kind-select") as HTMLSelectElement, "reject");
    });
    expect(httpInput.value).toBe("");
    const cancelBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "取消"
    ) as HTMLButtonElement;
    await act(async () => {
      cancelBtn.click();
    });

    // 编辑时在 JSON 模式改编号，前端拦截，不调用接口
    await act(async () => {
      (
        container.querySelector("button[aria-label='编辑预期结果 out.reject']") as HTMLButtonElement
      ).click();
    });
    await act(async () => {
      setNativeValue(container.querySelector("#def-changed-by-input") as HTMLInputElement, "负责人");
    });
    const toggleBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("切换 JSON 模式")
    ) as HTMLButtonElement;
    await act(async () => {
      toggleBtn.click();
    });
    const editor = container.querySelector("#def-json-editor") as HTMLTextAreaElement;
    await act(async () => {
      setNativeValue(editor, editor.value.replace('"out.reject"', '"out.renamed"'));
    });
    const saveBtn = Array.from(container.querySelectorAll("button[type='submit']")).find((b) =>
      b.textContent?.includes("保存修改并校验")
    ) as HTMLButtonElement;
    await act(async () => {
      saveBtn.click();
    });
    await flushPromises();
    expect(updateOutcomeSpy).not.toHaveBeenCalled();
    expect(container.textContent).toContain("编辑时不能修改编号，请保持为 out.reject");
  });

  it("修改记录加载失败时提示错误与重试且不显示成 0 条，重试后可浏览记录并编辑观察量", async () => {
    const modelWithObs: modelsApi.ConstraintModel = {
      ...sampleModel,
      observations: [
        {
          id: "order.status",
          type: "string",
          definition: "订单状态文字",
        },
      ],
    };

    const changesList: modelsApi.ModelDefinitionChange[] = [
      {
        id: "chg-obs-1",
        target_id: "order.status",
        kind: "observation",
        changed_by: "审查员",
        changed_at: "2026-12-01T12:00:00Z",
        operation: "update",
        before: { id: "order.status", type: "string", definition: "旧定义" },
        after: { id: "order.status", type: "string", definition: "订单状态文字" },
      },
    ];

    vi.spyOn(modelsApi, "getModel").mockResolvedValue({
      id: "m-obs-1",
      model: modelWithObs,
    });
    vi.spyOn(modelsApi, "validateModel").mockResolvedValue({ valid: true, errors: [] });
    vi.spyOn(modelsApi, "listRequirements").mockResolvedValue(sampleReqViews);
    vi.spyOn(modelsApi, "listBaselines").mockResolvedValue([]);
    vi.spyOn(modelsApi, "listChangeRequests").mockResolvedValue([]);
    const listChangesSpy = vi
      .spyOn(modelsApi, "listDefinitionChanges")
      .mockRejectedValueOnce(new ApiError("查询审计表失败", 503))
      .mockResolvedValue(changesList);
    const updateObsSpy = vi.spyOn(modelsApi, "updateObservation").mockResolvedValue({
      content: { id: "order.status", type: "string", definition: "订单状态实时值" },
      affected_item_ids: [],
      change: changesList[0]!,
    });

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/requirements?id=m-obs-1&panel=definitions"]}>
          <RequirementsPage />
        </MemoryRouter>
      );
    });
    await flushPromises();

    // 1. 失败时不显示 "修改记录 0 条"，而显示错误与重试按钮
    expect(container.textContent).toContain("修改记录加载失败");
    expect(container.textContent).not.toContain("修改记录 0 条");

    // 切换到「修改记录」页签后也应有错误提示与「重试加载记录」按钮，而不是「暂无修改记录」
    const changesTab = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("修改记录 (加载失败)")
    ) as HTMLButtonElement;
    expect(changesTab).not.toBeUndefined();
    await act(async () => {
      changesTab.click();
    });
    expect(container.textContent).toContain("查询审计表失败");
    expect(container.textContent).not.toContain("暂无符合条件的预期结果或观察量修改记录");

    const retryChangesBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("重试加载记录")
    ) as HTMLButtonElement;
    await act(async () => {
      retryChangesBtn.click();
    });
    await flushPromises();

    expect(listChangesSpy).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain("审查员");
    expect(container.textContent).toContain("旧定义");

    // 2. 切回「观察量」页签，打开「编辑观察量 order.status」并提交更新
    const obsTab = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("观察量 (1)")
    ) as HTMLButtonElement;
    await act(async () => {
      obsTab.click();
    });

    const editObsBtn = container.querySelector(
      "button[aria-label='编辑观察量 order.status']"
    ) as HTMLButtonElement;
    expect(editObsBtn).not.toBeNull();
    await act(async () => {
      editObsBtn.click();
    });

    const changedByInput = container.querySelector("#def-changed-by-input") as HTMLInputElement;
    const defTextarea = container.querySelector("#obs-definition-input") as HTMLTextAreaElement;
    const saveObsBtn = Array.from(container.querySelectorAll("button[type='submit']")).find((b) =>
      b.textContent?.includes("保存修改并校验")
    ) as HTMLButtonElement;

    await act(async () => {
      setNativeValue(changedByInput, "模型维护员");
      setNativeValue(defTextarea, "订单状态实时值");
    });
    await act(async () => {
      saveObsBtn.click();
    });
    await flushPromises();

    expect(updateObsSpy).toHaveBeenCalledWith("m-obs-1", "order.status", {
      changed_by: "模型维护员",
      content: {
        id: "order.status",
        type: "string",
        definition: "订单状态实时值",
      },
    });
  });
});
