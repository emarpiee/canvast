import { describe, expect, test } from "vitest";
import { nextName, readCompositions } from "../../src/painting/compositions";

describe("painting compositions", () => {
  test("names go 001, 002 … skipping those taken, as the original's", () => {
    expect(nextName([])).toBe("001");
    expect(nextName([{ name: "001", visible: {}, open: {}, export: true }, { name: "003", visible: {}, open: {}, export: true }])).toBe("002");
  });
  test("what a file keeps reads back; what cannot be read is left out", () => {
    expect(readCompositions([{ name: "Day", visible: { l1: true, l2: false, "bad id!": true, l3: "x" }, open: { g1: true }, export: false }, { visible: {} }, "x"])).toEqual([
      { name: "Day", visible: { l1: true, l2: false }, open: { g1: true }, export: false },
    ]);
    expect(readCompositions(null)).toEqual([]);
  });
});
