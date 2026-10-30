import { describe, it, expect } from "vitest";
import { formatIntervalString } from "./interval";

describe("formatIntervalString (SPEC-001 §4.2 约束区间数学记法)", () => {
  it("formats closed interval [1, 5]", () => {
    expect(
      formatIntervalString({
        lower: 1,
        lower_closed: true,
        upper: 5,
        upper_closed: true,
      })
    ).toBe("[1, 5]");
  });

  it("formats open interval (0, 1440)", () => {
    expect(
      formatIntervalString({
        lower: 0,
        lower_closed: false,
        upper: 1440,
        upper_closed: false,
      })
    ).toBe("(0, 1440)");
  });

  it("formats half-open interval [0, +∞)", () => {
    expect(
      formatIntervalString({
        lower: 0,
        lower_closed: true,
        upper: null,
        upper_closed: false,
      })
    ).toBe("[0, +∞)");
  });

  it("formats negative infinity (-∞, 0]", () => {
    expect(
      formatIntervalString({
        lower: null,
        lower_closed: false,
        upper: 0,
        upper_closed: true,
      })
    ).toBe("(-∞, 0]");
  });

  it("handles null or undefined safely", () => {
    expect(formatIntervalString(null)).toBe("—");
    expect(formatIntervalString(undefined)).toBe("—");
  });
});
