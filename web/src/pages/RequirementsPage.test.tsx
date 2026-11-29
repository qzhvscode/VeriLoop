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
    await act(async () => {
      setNativeValue(approvedByInput, "测试负责人");
    });

    const confirmBaselineBtn = Array.from(
      container.querySelectorAll("button[type='submit']")
    ).find((b) => b.textContent?.includes("确认封版并建立基线")) as HTMLButtonElement;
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
});
