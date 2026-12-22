import { describe, expect, it } from "vitest";
import type { TraceResult } from "../api/trace";
import { mergeTrace, shortId } from "./trace";

const backward: TraceResult = {
  start: "TC-1",
  direction: "backward",
  nodes: [
    { kind: "test_case", id: "TC-1", depth: 0, label: null },
    { kind: "constraint", id: "dom.a", depth: 1, label: null },
    { kind: "requirement", id: "REQ-1", depth: 2, label: "原文" },
  ],
  edges: [
    { kind: "derives", source: "dom.a", target: "TC-1" },
    { kind: "refines", source: "REQ-1", target: "dom.a" },
  ],
};
const forward: TraceResult = {
  start: "TC-1",
  direction: "forward",
  nodes: [
    { kind: "test_case", id: "TC-1", depth: 0, label: null },
    { kind: "execution", id: "0123456789", depth: 1, label: "FAIL" },
  ],
  edges: [{ kind: "verifies", source: "TC-1", target: "0123456789" }],
};

describe("mergeTrace", () => {
  it("keeps the start node once and joins both directions", () => {
    const chain = mergeTrace(backward, forward);
    expect(chain.start).toBe("TC-1");
    expect(chain.columns.test_case.map((n) => n.id)).toEqual(["TC-1"]);
    expect(chain.columns.requirement.map((n) => n.id)).toEqual(["REQ-1"]);
    expect(chain.columns.execution).toHaveLength(1);
    expect(chain.columns.defect).toEqual([]);
    expect(chain.edges).toHaveLength(3);
  });

  it("drops edges that both directions return", () => {
    expect(mergeTrace(backward, { ...backward, direction: "forward" }).edges).toHaveLength(2);
  });
});

describe("column order", () => {
  it("places executions next to their cases", () => {
    const none: TraceResult = { start: "dom.a", direction: "backward", nodes: [], edges: [] };
    const chain = mergeTrace(none, {
      start: "dom.a",
      direction: "forward",
      nodes: [
        { kind: "test_case", id: "TC-1", depth: 1, label: null },
        { kind: "test_case", id: "TC-2", depth: 1, label: null },
        { kind: "execution", id: "aaa", depth: 2, label: null },
        { kind: "execution", id: "bbb", depth: 2, label: null },
      ],
      edges: [
        { kind: "verifies", source: "TC-2", target: "aaa" },
        { kind: "verifies", source: "TC-1", target: "bbb" },
      ],
    });
    expect(chain.columns.execution.map((n) => n.id)).toEqual(["bbb", "aaa"]);
  });
});

describe("shortId", () => {
  it("shortens internal ids only", () => {
    expect(shortId({ kind: "execution", id: "0123456789" })).toBe("01234567");
    expect(shortId({ kind: "test_case", id: "TC-dom.a-BVA-01" })).toBe("TC-dom.a-BVA-01");
  });
});
