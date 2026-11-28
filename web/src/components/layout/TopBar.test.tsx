import { describe, it, expect, vi } from "vitest";
import ReactDOMServer from "react-dom/server";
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
  });
});
