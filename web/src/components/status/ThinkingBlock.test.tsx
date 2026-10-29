import { describe, it, expect } from "vitest";
import ReactDOMServer from "react-dom/server";
import { ThinkingBlock } from "./ThinkingBlock";

describe("ThinkingBlock 组件单元测试", () => {
  it("默认渲染思考状态与呼吸指示灯", () => {
    const html = ReactDOMServer.renderToString(
      <ThinkingBlock status="thinking" durationSeconds={4}>
        <div>正在推导边界条件...</div>
      </ThinkingBlock>
    );

    expect(html).toContain("正在深度思考 (4s)...");
    expect(html).toContain("claude-thinking-dot");
    expect(html).toContain("大模型正在实时流式生成推理链");
    expect(html).toContain("正在推导边界条件...");
  });

  it("当 status 为 completed 时显示完成文案与对勾图标", () => {
    const html = ReactDOMServer.renderToString(
      <ThinkingBlock
        status="completed"
        durationSeconds={6}
        summary="已完成深度思考 6 秒"
      >
        <div>推理链已归档</div>
      </ThinkingBlock>
    );

    expect(html).toContain("已完成深度思考 6 秒");
    expect(html).not.toContain("claude-thinking-dot");
    expect(html).toContain("推理链已归档");
  });

  it("当开启减少动态效果时不包含动画类", () => {
    const html = ReactDOMServer.renderToString(
      <ThinkingBlock
        status="thinking"
        durationSeconds={3}
        reducedMotion={true}
      >
        <div>静态推理链</div>
      </ThinkingBlock>
    );

    expect(html).not.toContain("claude-thinking-dot");
    expect(html).not.toContain("claude-shimmer");
  });
});
