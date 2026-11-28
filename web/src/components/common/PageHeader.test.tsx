import { describe, it, expect } from "vitest";
import ReactDOMServer from "react-dom/server";
import { PageHeader } from "./PageHeader";

describe("PageHeader 响应式布局单元测试 (Issue #57)", () => {
  it("宽度小于 1280px (xl) 时采用上下堆叠，>= 1280px 时切换为左右布局且操作区允许换行", () => {
    const html = ReactDOMServer.renderToString(
      <PageHeader
        title="执行与判定"
        description="基于受控需求基线向隔离 TrainLab 靶场发起确定性执行。"
        tag="M2 证据判定引擎"
        actions={
          <button type="button" className="shrink-0 whitespace-nowrap">
            发起测试运行
          </button>
        }
      />
    );

    expect(html).toContain("flex-col");
    expect(html).toContain("xl:flex-row");
    expect(html).not.toContain("md:flex-row");
    expect(html).toContain("min-w-0 flex-1");
    expect(html).toContain("flex-wrap");
    expect(html).toContain("发起测试运行");
  });
});
