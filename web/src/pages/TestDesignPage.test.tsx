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

  it("打开页面时只调用 GET 查询，断言没有发出 POST 推导请求", async () => {
    const mockModel: modelsApi.ModelSummary = {
      id: "trainlab-m1",
      imported_at: "2026-11-01T10:00:00Z",
      requirement_count: 5,
      item_count: 15,
      review_counts: { approved: 15 },
      latest_baseline_id: "TL-B1",
    };

    const listModelsSpy = vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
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

    // 1. 断言 GET /api/models 与 GET /api/baselines/TL-B1/test-cases 被调用
    expect(listModelsSpy).toHaveBeenCalled();
    expect(getCasesSpy).toHaveBeenCalledWith("TL-B1");

    // 2. 核心红线断言：打开页面时绝不发出 POST 推导写入请求
    expect(deriveSpy).not.toHaveBeenCalled();

    // 3. 断言页面停留在未推导状态（State 4），并提示用户可手动触发推导
    expect(container.textContent).toContain("需求基线已就绪，尚未执行黑盒推导");
    expect(container.textContent).toContain("同一基线只能推导一次，结果会保存");
  });

  it("当用户手动触发推导且接口返回 HTTP 501 时，渲染规范的推导算法尚未实现空状态", async () => {
    const mockModel: modelsApi.ModelSummary = {
      id: "trainlab-m1",
      imported_at: "2026-11-01T10:00:00Z",
      requirement_count: 5,
      item_count: 15,
      review_counts: { approved: 15 },
      latest_baseline_id: "TL-B1",
    };

    vi.spyOn(modelsApi, "listModels").mockResolvedValue([mockModel]);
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
});
