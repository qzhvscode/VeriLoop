import { describe, expect, it } from "vitest";
import { groupByKind, ratioToPercent } from "./format";

describe("ratioToPercent", () => {
  it("keeps the API value to two decimals", () => {
    expect(ratioToPercent("0.9615")).toBe(96.15);
    expect(ratioToPercent("1.0000")).toBe(100);
    expect(ratioToPercent("0.0000")).toBe(0);
  });

  it("returns null when the API has no ratio", () => {
    expect(ratioToPercent(null)).toBeNull();
    expect(ratioToPercent("n/a")).toBeNull();
  });
});

describe("groupByKind", () => {
  it("groups nodes and keeps their order", () => {
    const grouped = groupByKind([
      { kind: "test_case", id: "b" },
      { kind: "requirement", id: "r" },
      { kind: "test_case", id: "a" },
    ]);
    expect(grouped.test_case.map((n) => n.id)).toEqual(["b", "a"]);
    expect(grouped.requirement).toHaveLength(1);
  });
});
