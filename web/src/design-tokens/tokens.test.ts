import { describe, it, expect } from "vitest";
import {
  VERDICT_CONFIG,
  VERDICT_LIST,
  type VerdictCode,
} from "./tokens";

describe("ADR-005 六类判定结论规范验证", () => {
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

  it("每类判定必须包含固定图标、文本含义与 WCAG 对比度说明", () => {
    expectedCodes.forEach((code) => {
      const meta = VERDICT_CONFIG[code];
      expect(meta.icon).toBeDefined();
      expect(meta.meaning.length).toBeGreaterThan(0);
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.colors.light.fg).toMatch(/^#/);
      expect(meta.colors.dark.fg).toMatch(/^#/);
      expect(meta.colors.light.contrast).toBeDefined();
      expect(meta.colors.dark.contrast).toBeDefined();
    });
  });
});
