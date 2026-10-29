import { describe, it, expect } from "vitest";
import ReactDOMServer from "react-dom/server";
import { SummaryBar } from "./SummaryBar";

describe("SummaryBar 判定汇总条组件单元测试", () => {
  it("应具备 progressbar 语义、总数计算与准确的 aria-valuenow", () => {
    const html = ReactDOMServer.renderToString(
      <SummaryBar
        results={{
          PASS: 8,
          FAIL: 2,
          ERROR: 1,
          BLOCKED: 0,
          INCONCLUSIVE: 0,
          SKIPPED: 1,
        }}
      />
    );

    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="8"');
    expect(html).toContain('aria-valuemax="12"');
    expect(html).toContain("共执行");
    expect(html).toContain("12");
    expect(html).toContain("条用例");
    expect(html).toContain("通过率");
    expect(html).toContain("67%");
  });

  it("当结果全为空时能够安全渲染", () => {
    const html = ReactDOMServer.renderToString(
      <SummaryBar results={{}} />
    );

    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="0"');
    expect(html).toContain('aria-valuemax="0"');
  });
});
