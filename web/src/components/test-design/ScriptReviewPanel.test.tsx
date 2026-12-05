import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/client";
import * as scriptsApi from "@/api/scripts";
import type { DerivedCase } from "@/api/cases";
import { ScriptReviewPanel } from "./ScriptReviewPanel";

function setNativeValue(element: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value");
  descriptor?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
}

const derivedCase: DerivedCase = {
  test_case: {
    id: "case-seat",
    method: "ECP",
    constraint: "dom.seat_class",
    requirements: ["REQ-ORD-05"],
    derivation: { class: "非法席别", valid: false },
    derivation_key: "k",
    inputs: { seat_class: "硬座", passenger_count: "1" },
    preconditions: ["已登录"],
    expected: "out.reject_req_ord_05",
    baseline: "TL-B1",
  },
  outcome: {
    id: "out.reject_req_ord_05",
    kind: "reject",
    http_status: 422,
    error_code: "SEAT_CLASS_INVALID",
    assertions: [{ target: "order.count", op: "eq", expr: "0" }],
  },
};

const compilation: scriptsApi.ScriptCompileRecord = {
  id: "c1",
  script_id: "s1",
  provider: "openai-compatible",
  model: "deepseek-chat",
  prompt_version: "compile_script.md@1a2b3c4d",
  temperature: 0,
  input_tokens: 1200,
  output_tokens: 300,
  started_at: "2026-12-04T10:00:00+00:00",
  duration_ms: 1800,
  result: "ok",
};

const draft: scriptsApi.ScriptVersion = {
  id: "s1",
  baseline_id: "TL-B1",
  case_id: "case-seat",
  version: 1,
  status: "draft",
  script: {
    case_id: "case-seat",
    setup: [{ name: "reset", method: "POST", path: "/__test__/reset" }],
    request: {
      name: "create",
      method: "POST",
      path: "/api/orders",
      json: { seat_class: "{{inputs.seat_class}}" },
    },
    after: [{ name: "orders", method: "GET", path: "/api/orders" }],
    observe: [{ target: "order.count", count: { from: "orders", pointer: "/items" } }],
  },
  check_issues: [],
  compilation,
  review: null,
};

describe("ScriptReviewPanel（T16.6 第 2 项）", () => {
  let container: HTMLDivElement;
  let root: Root;

  const render = async () => {
    await act(async () => {
      root.render(<ScriptReviewPanel baselineId="TL-B1" derivedCase={derivedCase} />);
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
  };

  const button = (text: string) =>
    Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === text
    ) as HTMLButtonElement;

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

  it("打开时只发 GET，展示模型、token、静态检查以及脚本与用例的对照", async () => {
    const listScripts = vi.spyOn(scriptsApi, "listScripts").mockResolvedValue([draft]);
    const listCompilations = vi
      .spyOn(scriptsApi, "listCompilations")
      .mockResolvedValue([compilation]);
    const compile = vi.spyOn(scriptsApi, "compileScript");
    const approve = vi.spyOn(scriptsApi, "approveScript");
    const reject = vi.spyOn(scriptsApi, "rejectScript");

    await render();

    expect(listScripts).toHaveBeenCalledWith("TL-B1", "case-seat");
    expect(listCompilations).toHaveBeenCalledWith("TL-B1", "case-seat");
    expect(compile).not.toHaveBeenCalled();
    expect(approve).not.toHaveBeenCalled();
    expect(reject).not.toHaveBeenCalled();

    const text = container.textContent ?? "";
    expect(text).toContain("openai-compatible / deepseek-chat");
    expect(text).toContain("1200 / 300");
    expect(text).toContain("全部通过");
    // seat_class 被 {{inputs.seat_class}} 引用，passenger_count 没有
    const rows = Array.from(container.querySelectorAll("tr")).map((r) => r.textContent);
    expect(rows).toContain("seat_class硬座已引用");
    expect(rows).toContain("passenger_count1未引用");
    expect(rows).toContain("order.count已采集");
    expect(text).toContain("POST /api/orders");
  });

  it("离线时显示明确提示，不显示任何脚本", async () => {
    vi.spyOn(scriptsApi, "listScripts").mockResolvedValue([]);
    vi.spyOn(scriptsApi, "listCompilations").mockResolvedValue([]);
    vi.spyOn(scriptsApi, "compileScript").mockRejectedValue(
      new ApiError("大模型服务不可用，可改用手写适配层", 503, "Service Unavailable", {
        detail: "大模型服务不可用，可改用手写适配层",
        compilation: { ...compilation, script_id: null, result: "service_error" },
      })
    );

    await render();
    await act(async () => {
      button("编译新版本").click();
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const alert = container.querySelector("[role='alert']");
    expect(alert?.textContent).toContain("离线模式：大模型服务不可用，可改用手写适配层");
    expect(container.textContent).toContain("本用例还没有脚本版本");
    expect(container.textContent).not.toContain("/api/orders");
    expect(container.querySelector("#script-version-select")).toBeNull();
  });

  it("审查人必填；驳回必须填写意见，填写后提交驳回", async () => {
    vi.spyOn(scriptsApi, "listScripts").mockResolvedValue([draft]);
    vi.spyOn(scriptsApi, "listCompilations").mockResolvedValue([compilation]);
    const approve = vi.spyOn(scriptsApi, "approveScript");
    const reject = vi.spyOn(scriptsApi, "rejectScript").mockResolvedValue({
      ...draft,
      status: "rejected",
      review: { reviewer: "负责人", comment: "没有采集错误码", reviewed_at: "2026-12-04T11:00:00Z" },
    });

    await render();

    await act(async () => {
      button("批准").click();
    });
    expect(approve).not.toHaveBeenCalled();
    expect(container.textContent).toContain("请填写审查人");

    await act(async () => {
      setNativeValue(container.querySelector("#script-reviewer") as HTMLInputElement, "负责人");
    });
    await act(async () => {
      button("驳回").click();
    });
    expect(reject).not.toHaveBeenCalled();
    expect(container.textContent).toContain("驳回必须填写意见");

    await act(async () => {
      setNativeValue(container.querySelector("#script-comment") as HTMLInputElement, "没有采集错误码");
    });
    await act(async () => {
      button("驳回").click();
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(reject).toHaveBeenCalledWith("s1", { reviewer: "负责人", comment: "没有采集错误码" });
    expect(container.textContent).toContain("负责人 于 2026-12-04T11:00:00Z 已驳回：没有采集错误码");
    expect(button("批准")).toBeUndefined();
  });

  it("静态检查未通过的版本列出问题且不能审查；加载失败时显示错误和重试", async () => {
    const rejectedByCheck: scriptsApi.ScriptVersion = {
      ...draft,
      status: "rejected",
      check_issues: [{ rule: "S2", path: "setup[0]", message: "接口不在白名单内" }],
    };
    const listScripts = vi
      .spyOn(scriptsApi, "listScripts")
      .mockRejectedValueOnce(new ApiError("服务器内部错误", 500))
      .mockResolvedValue([rejectedByCheck]);
    vi.spyOn(scriptsApi, "listCompilations").mockResolvedValue([compilation]);

    await render();
    expect(container.textContent).toContain("加载脚本失败：服务器内部错误");

    await act(async () => {
      button("重试").click();
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(listScripts).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain("S2");
    expect(container.textContent).toContain("接口不在白名单内");
    expect(container.textContent).toContain("静态检查未通过，该版本已自动驳回");
    expect(button("批准")).toBeUndefined();
  });
});
