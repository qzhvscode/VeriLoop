import { describe, it, expect } from "vitest";
import ReactDOMServer from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { TestDesignPage } from "./TestDesignPage";

describe("TestDesignPage 组件测试 (T12.3 / SPEC-002)", () => {
  it("默认渲染测试设计工作台头部与规范结构", () => {
    const html = ReactDOMServer.renderToString(
      <MemoryRouter>
        <TestDesignPage />
      </MemoryRouter>
    );

    expect(html).toContain("测试设计");
    expect(html).toContain("M1 测试设计引擎");
    expect(html).toContain("执行黑盒推导");
    // 严格检查不得包含虚假写死结果
    expect(html).not.toContain("通过率 83%");
    expect(html).not.toContain("TC-RFD-003");
  });

  it("当推导接口尚未实现 (HTTP 501) 时渲染规范的推导算法尚未实现空状态", () => {
    const html = ReactDOMServer.renderToString(
      <MemoryRouter initialEntries={["/test-design?state=501&baseline=TL-B1"]}>
        <TestDesignPage />
      </MemoryRouter>
    );

    expect(html).toContain("推导算法尚未实现");
    expect(html).toContain("POST /api/baselines/TL-B1/derivations");
    expect(html).toContain("重试推导接口");
    expect(html).toContain("SPEC-002");
  });
});
