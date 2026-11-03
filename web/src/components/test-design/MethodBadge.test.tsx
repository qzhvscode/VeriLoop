import { describe, it, expect } from "vitest";
import ReactDOMServer from "react-dom/server";
import { MethodBadge } from "./MethodBadge";

describe("MethodBadge 组件测试 (SPEC-002 / ADR-005 / web/DESIGN.md)", () => {
  it("渲染 ECP 等价类方法徽章", () => {
    const html = ReactDOMServer.renderToString(<MethodBadge method="ECP" />);
    expect(html).toContain("等价类 ECP");
    expect(html).toContain("text-sky-700");
  });

  it("渲染 BVA 边界值分析方法徽章", () => {
    const html = ReactDOMServer.renderToString(<MethodBadge method="BVA" />);
    expect(html).toContain("边界值 BVA");
    expect(html).toContain("text-indigo-700");
  });

  it("渲染 DT 判定表方法徽章", () => {
    const html = ReactDOMServer.renderToString(<MethodBadge method="DT" />);
    expect(html).toContain("判定表 DT");
    expect(html).toContain("text-amber-800");
  });

  it("渲染 ST 状态转换测试方法徽章", () => {
    const html = ReactDOMServer.renderToString(<MethodBadge method="ST" />);
    expect(html).toContain("状态机 ST");
    expect(html).toContain("text-teal-800");
  });

  it("支持纯英文简写模式 (showLabel=false)", () => {
    const html = ReactDOMServer.renderToString(<MethodBadge method="BVA" showLabel={false} />);
    expect(html).toContain(">BVA<");
    expect(html).not.toContain("边界值 BVA");
  });

  it("严格遵守红线：不复用 ADR-005 的 PASS/FAIL 判定六类专属色", () => {
    const html = ReactDOMServer.renderToString(
      <>
        <MethodBadge method="ECP" />
        <MethodBadge method="BVA" />
        <MethodBadge method="DT" />
        <MethodBadge method="ST" />
      </>
    );
    // PASS 专属十六进制
    expect(html).not.toContain("#2e7346");
    expect(html).not.toContain("#86d19f");
    // FAIL 专属十六进制
    expect(html).not.toContain("#a1202d");
    expect(html).not.toContain("#f09595");
  });
});
