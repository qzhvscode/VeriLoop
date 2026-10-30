import { describe, it, expect } from "vitest";
import ReactDOMServer from "react-dom/server";
import { ReviewStatusBadge } from "./ReviewStatusBadge";

describe("ReviewStatusBadge 组件测试 (ADR-005 / web/DESIGN.md §10)", () => {
  it("渲染 draft 草稿状态", () => {
    const html = ReactDOMServer.renderToString(<ReviewStatusBadge status="draft" />);
    expect(html).toContain("草稿");
    expect(html).toContain("bg-surface");
  });

  it("渲染 approved 通过状态（使用专属 sky 蓝色系，不与测试判定 PASS 绿重叠）", () => {
    const html = ReactDOMServer.renderToString(
      <ReviewStatusBadge status="approved" reviewer="负责人" showReviewer />
    );
    expect(html).toContain("已通过");
    expect(html).toContain("负责人");
    expect(html).toContain("text-sky-700");
    // 严格检查不得包含 PASS 判定的六类颜色值
    expect(html).not.toContain("#2e7346");
    expect(html).not.toContain("#86d19f");
  });

  it("渲染 needs_change 需修改状态", () => {
    const html = ReactDOMServer.renderToString(
      <ReviewStatusBadge status="needs_change" reviewer="测试员" showReviewer />
    );
    expect(html).toContain("需修改");
    expect(html).toContain("测试员");
    expect(html).toContain("text-amber-800");
    // 严格检查不得包含 INCONCLUSIVE 判定颜色
    expect(html).not.toContain("#9c5a14");
  });

  it("渲染 rejected 已驳回状态", () => {
    const html = ReactDOMServer.renderToString(
      <ReviewStatusBadge status="rejected" reviewer="架构师" showReviewer />
    );
    expect(html).toContain("已驳回");
    expect(html).toContain("架构师");
    expect(html).toContain("text-zinc-700");
    // 严格检查不得包含 FAIL 判定的六类颜色值
    expect(html).not.toContain("#a1202d");
  });
});
