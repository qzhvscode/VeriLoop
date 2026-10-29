import { describe, it, expect } from "vitest";
import ReactDOMServer from "react-dom/server";
import { NumberTicker } from "./NumberTicker";

describe("NumberTicker 数字滚动组件单元测试", () => {
  it("应具备正确的可访问性 aria-label 与格式化数字", () => {
    const html = ReactDOMServer.renderToString(
      <NumberTicker value={128} prefix="¥" suffix="元" />
    );

    expect(html).toContain('aria-label="¥128元"');
    expect(html).toContain("128");
    expect(html).toContain("¥");
    expect(html).toContain("元");
  });

  it("支持指定小数位数与千分位分隔符", () => {
    const html = ReactDOMServer.renderToString(
      <NumberTicker value={1234.5} decimalPlaces={2} />
    );

    expect(html).toContain('aria-label="1,234.50"');
    expect(html).toContain("1,234.50");
  });
});
