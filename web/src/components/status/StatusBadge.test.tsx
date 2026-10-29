import { describe, it, expect } from "vitest";
import ReactDOMServer from "react-dom/server";
import { StatusBadge } from "./StatusBadge";
import { VERDICT_LIST } from "@/design-tokens/tokens";

describe("StatusBadge 组件单元测试", () => {
  it("应支持三种生命周期状态并渲染正确的文字与角色", () => {
    const pendingHtml = ReactDOMServer.renderToString(
      <StatusBadge status="pending" />
    );
    expect(pendingHtml).toContain("待执行");
    expect(pendingHtml).toContain('role="status"');

    const runningHtml = ReactDOMServer.renderToString(
      <StatusBadge status="running" label="执行中 · TC-012" />
    );
    expect(runningHtml).toContain("执行中 · TC-012");
    expect(runningHtml).toContain('aria-live="polite"');

    const completedHtml = ReactDOMServer.renderToString(
      <StatusBadge status="completed" />
    );
    expect(completedHtml).toContain("已完成");
  });

  it("应完整支持全部六类 ADR-005 判定结论", () => {
    VERDICT_LIST.forEach((meta) => {
      const html = ReactDOMServer.renderToString(
        <StatusBadge status={meta.code} />
      );
      expect(html).toContain(meta.label);
      expect(html).toContain(meta.name);
      expect(html).toContain('role="status"');
    });
  });

  it("可访问名称必须唯一且有意义", () => {
    const html = ReactDOMServer.renderToString(
      <StatusBadge
        status="running"
        label="执行中 · TC-001"
        ariaLabel="当前正在执行用例 TC-001"
      />
    );
    expect(html).toContain('aria-label="当前正在执行用例 TC-001"');
  });
});
