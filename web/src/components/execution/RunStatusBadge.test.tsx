import { describe, it, expect } from "vitest";
import ReactDOMServer from "react-dom/server";
import { RunStatusBadge } from "./RunStatusBadge";
import { VERDICT_LIST } from "@/design-tokens/tokens";

describe("RunStatusBadge 组件测试 (T13.3 进度状态与结论色隔离)", () => {
  it("正确渲染 running / finished / aborted 三种运行进度状态", () => {
    const runningHtml = ReactDOMServer.renderToString(<RunStatusBadge status="running" />);
    const finishedHtml = ReactDOMServer.renderToString(<RunStatusBadge status="finished" />);
    const abortedHtml = ReactDOMServer.renderToString(<RunStatusBadge status="aborted" />);

    expect(runningHtml).toContain("运行中");
    expect(runningHtml).toContain("RUNNING");

    expect(finishedHtml).toContain("已完成");
    expect(finishedHtml).toContain("FINISHED");

    expect(abortedHtml).toContain("已中止");
    expect(abortedHtml).toContain("ABORTED");
  });

  it("运行进度徽章绝不复用六类判定结论的配色", () => {
    const html = [
      ReactDOMServer.renderToString(<RunStatusBadge status="running" />),
      ReactDOMServer.renderToString(<RunStatusBadge status="finished" />),
      ReactDOMServer.renderToString(<RunStatusBadge status="aborted" />),
    ].join("\n");

    for (const meta of VERDICT_LIST) {
      expect(html).not.toContain(meta.colors.light.fg);
      expect(html).not.toContain(meta.colors.light.bg);
      expect(html).not.toContain(meta.colors.dark.fg);
      expect(html).not.toContain(meta.colors.dark.bg);
    }
  });
});
