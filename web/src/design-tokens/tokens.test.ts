import { describe, it, expect } from "vitest";
import {
  VERDICT_CONFIG,
  VERDICT_LIST,
  type VerdictCode,
} from "./tokens";

describe("ADR-005 与 web/DESIGN.md 六类判定结论规范验证", () => {
  const expectedCodes: VerdictCode[] = [
    "PASS",
    "FAIL",
    "ERROR",
    "BLOCKED",
    "INCONCLUSIVE",
    "SKIPPED",
  ];

  it("必须恰好包含 ADR-005 规定的六类判定结论", () => {
    expect(VERDICT_LIST).toHaveLength(6);
    expect(Object.keys(VERDICT_CONFIG)).toHaveLength(6);
    expectedCodes.forEach((code) => {
      expect(VERDICT_CONFIG[code]).toBeDefined();
      expect(VERDICT_CONFIG[code].code).toBe(code);
    });
  });

  it("红线验证：FAIL 是唯一计为缺陷的判定结论", () => {
    expect(VERDICT_CONFIG.FAIL.isDefect).toBe(true);
    expect(VERDICT_CONFIG.PASS.isDefect).toBe(false);
    expect(VERDICT_CONFIG.ERROR.isDefect).toBe(false);
    expect(VERDICT_CONFIG.BLOCKED.isDefect).toBe(false);
    expect(VERDICT_CONFIG.INCONCLUSIVE.isDefect).toBe(false);
    expect(VERDICT_CONFIG.SKIPPED.isDefect).toBe(false);
  });

  it("中文标签必须完全对齐 web/DESIGN.md 第 4.1 节", () => {
    expect(VERDICT_CONFIG.PASS.label).toBe("通过");
    expect(VERDICT_CONFIG.FAIL.label).toBe("失败");
    expect(VERDICT_CONFIG.ERROR.label).toBe("环境错误");
    expect(VERDICT_CONFIG.BLOCKED.label).toBe("前置未满足");
    expect(VERDICT_CONFIG.INCONCLUSIVE.label).toBe("需求不明确");
    expect(VERDICT_CONFIG.SKIPPED.label).toBe("未执行");
  });

  it("颜色值与 WCAG 2.1 对比度必须与 DESIGN.md 完全一致", () => {
    expect(VERDICT_CONFIG.PASS.colors.light.fg).toBe("#2e7346");
    expect(VERDICT_CONFIG.PASS.colors.light.bg).toBe("#e1eee3");
    expect(VERDICT_CONFIG.PASS.colors.light.contrast).toBe("4.80:1 (WCAG AA)");
    expect(VERDICT_CONFIG.PASS.colors.dark.fg).toBe("#86d19f");
    expect(VERDICT_CONFIG.PASS.colors.dark.bg).toBe("#1f3326");
    expect(VERDICT_CONFIG.PASS.colors.dark.contrast).toBe("7.46:1 (WCAG AAA)");

    expect(VERDICT_CONFIG.FAIL.colors.light.fg).toBe("#a1202d");
    expect(VERDICT_CONFIG.FAIL.colors.light.bg).toBe("#f7dcdc");
    expect(VERDICT_CONFIG.FAIL.colors.light.contrast).toBe("5.88:1 (WCAG AA)");
    expect(VERDICT_CONFIG.FAIL.colors.dark.fg).toBe("#ff9b9b");
    expect(VERDICT_CONFIG.FAIL.colors.dark.bg).toBe("#45191d");
    expect(VERDICT_CONFIG.FAIL.colors.dark.contrast).toBe("7.39:1 (WCAG AAA)");
  });
});
