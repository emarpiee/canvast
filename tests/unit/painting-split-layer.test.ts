import { describe, expect, it } from "vitest";
import { colourName, splitColours } from "../../src/painting/split-layer";

const px = (...c: number[][]): Uint8ClampedArray => new Uint8ClampedArray(c.flat());
describe("Split Layer", () => {
  const red = [255, 0, 0, 255], red2 = [250, 5, 5, 255], halfRed = [255, 0, 0, 128], blue = [0, 0, 255, 255], clear = [9, 9, 9, 0];
  it("one part per colour, clear pixels left out; fuzziness gathers near colours", () => {
    expect(splitColours(px(red, blue, red, clear), 0, true)!.map((q) => q.at)).toEqual([[0, 2], [1]]);
    expect(splitColours(px(red, red2, blue), 0, true)!.length).toBe(3);
    expect(splitColours(px(red, red2, blue), 20, true)!.map((q) => q.at)).toEqual([[0, 1], [2]]);
  });
  it("opacity counts only without Disregard opacity; the cap", () => {
    expect(splitColours(px(red, halfRed), 0, true)!.length).toBe(1);
    expect(splitColours(px(red, halfRed), 0, false)!.length).toBe(2);
    expect(splitColours(px(red, blue), 0, true, 1)).toBeNull();
    expect(colourName([255, 0, 0, 255])).toBe("Red 255 Green 0 Blue 0 Alpha 255");
  });
});
