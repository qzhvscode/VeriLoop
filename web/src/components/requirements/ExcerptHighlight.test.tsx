import { describe, it, expect } from "vitest";
import ReactDOMServer from "react-dom/server";
import { ExcerptHighlight } from "./ExcerptHighlight";

describe("ExcerptHighlight 组件测试", () => {
  it("无摘录时正常渲染完整文本", () => {
    const html = ReactDOMServer.renderToString(
      <ExcerptHighlight fullText="退票手续费按梯次核收。" />
    );
    expect(html).toContain("退票手续费按梯次核收。");
    expect(html).not.toContain("<mark");
  });

  it("匹配到 excerpt 时在原句中高亮", () => {
    const html = ReactDOMServer.renderToString(
      <ExcerptHighlight
        fullText="退票手续费按梯次核收，距发车不足24小时核收20%。"
        excerpt="距发车不足24小时核收20%"
      />
    );
    expect(html).toContain("<mark");
    expect(html).toContain("距发车不足24小时核收20%");
    expect(html).toContain("下划高亮部分为当前选中约束条目的支撑依据");
  });

  it("摘录未完全字面匹配时优雅降级并展示摘录批注", () => {
    const html = ReactDOMServer.renderToString(
      <ExcerptHighlight
        fullText="完整需求文本。"
        excerpt="不匹配的片段"
      />
    );
    expect(html).toContain("完整需求文本。");
    expect(html).toContain("不匹配的片段");
    expect(html).toContain("约束引用的原文摘录");
  });
});
