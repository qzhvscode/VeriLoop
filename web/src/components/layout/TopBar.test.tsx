import { describe, it, expect, vi } from "vitest";
import ReactDOMServer from "react-dom/server";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { TopBar } from "./TopBar";

vi.mock("@/api/health", () => ({
  useHealthQuery: () => ({
    data: { status: "ok", version: "0.1.0" },
    isSuccess: true,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));

describe("TopBar 顶栏窄屏防换行单元测试 (T14.5 遗留建议)", () => {
  it("页头标题、连接状态、在线标识与图例速查按钮均设置不换行约束，副标题在 xl 以下隐藏", () => {
    const html = ReactDOMServer.renderToString(
      <MemoryRouter initialEntries={["/execution"]}>
        <TopBar onOpenSidebar={vi.fn()} />
      </MemoryRouter>
    );

    expect(html).toContain("执行与判定");
    expect(html).toContain("whitespace-nowrap");
    expect(html).toContain("hidden xl:inline");
    expect(html).toContain("已连接");
    expect(html).toContain("在线");
    expect(html).toContain("图例速查");
    expect(html).toContain("本页说明");
  });

  it("点击「本页说明」打开当前页面的操作步骤，Esc 关闭", async () => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/execution"]}>
          <TopBar onOpenSidebar={vi.fn()} />
        </MemoryRouter>
      );
    });
    const btn = container.querySelector("button[aria-label*='页面说明']") as HTMLButtonElement;
    await act(async () => {
      btn.click();
    });
    const dialog = container.querySelector('[aria-labelledby="page-help-title"]');
    expect(dialog?.textContent).toContain("执行与判定 · 本页说明");
    expect(dialog?.textContent).toContain("确认框");
    await act(async () => {
      dialog!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(container.querySelector('[aria-labelledby="page-help-title"]')).toBeNull();
    act(() => root.unmount());
    container.remove();
  });
});
