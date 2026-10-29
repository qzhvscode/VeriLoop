import { describe, it, expect } from "vitest";
import ReactDOMServer from "react-dom/server";
import { VerdictLegend } from "./VerdictLegend";
import { VERDICT_LIST } from "@/design-tokens/tokens";

describe("VerdictLegend 图例组件测试", () => {
  it("card 形态应完整展示六类判定及其说明", () => {
    const html = ReactDOMServer.renderToString(<VerdictLegend variant="card" />);
    expect(html).toContain('role="region"');
    VERDICT_LIST.forEach((meta) => {
      expect(html).toContain(meta.name);
      expect(html).toContain(meta.meaning);
    });
  });

  it("bar 与 compact 形态均能正常渲染所有判定", () => {
    const htmlBar = ReactDOMServer.renderToString(<VerdictLegend variant="bar" />);
    expect(htmlBar).toContain("判定图例:");
    VERDICT_LIST.forEach((meta) => {
      expect(htmlBar).toContain(meta.name);
    });

    const htmlCompact = ReactDOMServer.renderToString(<VerdictLegend variant="compact" />);
    VERDICT_LIST.forEach((meta) => {
      expect(htmlCompact).toContain(meta.name);
    });
  });
});
