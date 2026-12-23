import { describe, expect, it } from "vitest";
import { colorRangeMask } from "../../src/painting/color-range";

const px = (...c: number[][]): Uint8ClampedArray => new Uint8ClampedArray(c.flat());

describe("Color Range", () => {
  const red = [250, 10, 10, 255], blue = [0, 0, 255, 255], white = [255, 255, 255, 255], black = [0, 0, 0, 255], clear = [255, 0, 0, 0];
  it("picks colours near the range's colour, never clear pixels", () => {
    expect([...colorRangeMask(px(red, blue, clear), "reds", 100, false)]).toEqual([255, 0, 0]);
    expect([...colorRangeMask(px(red, blue), "reds", 0, false)]).toEqual([0, 0]);
  });
  it("lightness ranges and Invert", () => {
    expect([...colorRangeMask(px(white, black), "highlights", 100, false)]).toEqual([255, 0]);
    expect([...colorRangeMask(px(white, black), "shadows", 100, false)]).toEqual([0, 255]);
    expect([...colorRangeMask(px(white, black, clear), "shadows", 100, true)]).toEqual([255, 0, 0]);
  });
});
