import { describe, it, expect, vi } from "vitest";
import ReactDOMServer from "react-dom/server";
import { RunVerdictSummary } from "./RunVerdictSummary";
import { type RunCounts } from "@/api/runs";

describe("RunVerdictSummary 组件测试 (T13.3 六类结论与待判定汇总)", () => {
  it("按 DESIGN.md 规定将 FAIL 排在六类统计首位并渲染待判定计数", () => {
    const counts: RunCounts = {
      PASS: 4,
      FAIL: 2,
      ERROR: 1,
      BLOCKED: 1,
      INCONCLUSIVE: 0,
      SKIPPED: 3,
      pending: 5,
    };

    const html = ReactDOMServer.renderToString(
      <RunVerdictSummary
        counts={counts}
        activeFilter={null}
        onSelectFilter={vi.fn()}
      />
    );

    expect(html).toContain("16");
    expect(html).toContain("待判定");
    expect(html).toContain("失败");
    expect(html).toContain("通过");
    expect(html).toContain("环境错误");
    expect(html).toContain("前置未满足");
    expect(html).toContain("需求不明确");
    expect(html).toContain("未执行");

    // FAIL 必须排在 PASS 之前
    const failIdx = html.indexOf("按失败 (FAIL) 筛选");
    const passIdx = html.indexOf("按通过 (PASS) 筛选");
    expect(failIdx).toBeGreaterThan(-1);
    expect(passIdx).toBeGreaterThan(-1);
    expect(failIdx).toBeLessThan(passIdx);
  });
});
