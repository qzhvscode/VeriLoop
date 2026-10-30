import { describe, it, expect } from "vitest";
import ReactDOMServer from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { RequirementsPage } from "./RequirementsPage";

describe("RequirementsPage 组件测试", () => {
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
});
