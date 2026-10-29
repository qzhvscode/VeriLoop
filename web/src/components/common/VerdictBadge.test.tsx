import { describe, it, expect } from "vitest";
import ReactDOMServer from "react-dom/server";
import { VerdictBadge } from "./VerdictBadge";
import { VERDICT_LIST } from "@/design-tokens/tokens";

describe("VerdictBadge 判定徽章组件测试", () => {
  it("应为所有六类判定结论渲染对应名称与标签", () => {
    VERDICT_LIST.forEach((meta) => {
      const html = ReactDOMServer.renderToString(
        <VerdictBadge code={meta.code} />
      );
      expect(html).toContain(meta.name);
      expect(html).toContain(meta.label);
      expect(html).toContain('role="status"');
      expect(html).toContain(meta.meaning);
    });
  });

  it("FAIL 结论应带有专属「缺陷」高亮标记", () => {
    const htmlFail = ReactDOMServer.renderToString(
      <VerdictBadge code="FAIL" />
    );
    expect(htmlFail).toContain("缺陷");
    expect(htmlFail).toContain("计为业务缺陷");

    const htmlPass = ReactDOMServer.renderToString(
      <VerdictBadge code="PASS" />
    );
    expect(htmlPass).not.toContain("缺陷");
  });

  it("FAIL 在 emphasis 为 true 时应增加 4px 实色竖条", () => {
    const htmlEmphasis = ReactDOMServer.renderToString(
      <VerdictBadge code="FAIL" emphasis={true} />
    );
    expect(htmlEmphasis).toContain("border-l-[4px]");
  });
});
