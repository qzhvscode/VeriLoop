import { describe, it, expect } from "vitest";
import ReactDOMServer from "react-dom/server";
import { ThinkingText } from "./ThinkingText";

describe("ThinkingText 状态组件单元测试", () => {
  it("默认渲染大模型抽取文本且具备 aria-live 播报", () => {
    const html = ReactDOMServer.renderToString(<ThinkingText />);
    expect(html).toContain("正在从需求文本中抽取约束");
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
  });

  it("支持自定义思考提示文案与 accent 变体", () => {
    const html = ReactDOMServer.renderToString(
      <ThinkingText variant="accent">正在推导边界值测试用例...</ThinkingText>
    );
    expect(html).toContain("正在推导边界值测试用例...");
    expect(html).toContain("claude-shimmer-accent");
  });

  it("验收硬性要求：在减少动态效果时不播放动画", () => {
    // 当 reducedMotion 为 true 时，必须渲染静态纯文本节点，不包含无限循环动画类
    const reducedHtml = ReactDOMServer.renderToString(
      <ThinkingText reducedMotion={true}>
        正在从需求文本中抽取约束
      </ThinkingText>
    );
    expect(reducedHtml).toContain('data-reduced-motion="true"');
    expect(reducedHtml).not.toContain("claude-shimmer");

    // 当 reducedMotion 为 false 时，包含 Claude 风格微光动画类
    const normalHtml = ReactDOMServer.renderToString(
      <ThinkingText reducedMotion={false}>
        正在从需求文本中抽取约束
      </ThinkingText>
    );
    expect(normalHtml).toContain('data-reduced-motion="false"');
    expect(normalHtml).toContain("claude-shimmer-neutral");
  });
});
