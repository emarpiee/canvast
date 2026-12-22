import { describe, expect, test } from "vitest";
import { pasteOffset } from "../../src/painting/edit-ops";
import type { Painting } from "../../src/painting/engine";

const p = { width: 100, height: 60 } as Painting;

describe("the Edit menu's paste places, as the original's", () => {
  test("layers on the painting go back where they were", () => {
    expect(pasteOffset(p, { x: 10, y: 5, w: 20, h: 10 }, null)).toEqual({ dx: 0, dy: 0 });
  });
  test("layers off the painting land in its middle (Qt's whole-pixel centre)", () => {
    // centre of the painting (49, 29) less the piece's exact middle (210, 5)
    expect(pasteOffset(p, { x: 200, y: 0, w: 20, h: 10 }, null)).toEqual({ dx: 49 - 210, dy: 29 - 5 });
  });
  test("Paste at Cursor centres on the pointer, rounding halves away from zero", () => {
    expect(pasteOffset(p, { x: 0, y: 0, w: 5, h: 5 }, [10, 10])).toEqual({ dx: 8, dy: 8 });
  });
});
