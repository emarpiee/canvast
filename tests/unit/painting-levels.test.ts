import { describe, expect, it } from "vitest";
import { autoInputPoints, autoLevelsOf, cutPeaksScale, gammaToPosition, histogramShape, levelsBins, positionToGamma } from "../../src/painting/levels-widget";

describe("the Levels window, as the original's", () => {
  it("the gamma handle: gamma 1 in the middle, 0.1 and 10 at the ends, and back", () => {
    expect(gammaToPosition(1)).toBeCloseTo(0.5, 9);
    expect(gammaToPosition(10)).toBeCloseTo(0, 9);
    expect(gammaToPosition(0.1)).toBeCloseTo(1, 9);
    for (const g of [0.1, 0.5, 1, 2.2, 7]) expect(positionToGamma(gammaToPosition(g))).toBeCloseTo(g, 9);
  });
  it("its histogram: lightness in 256 bins, RGB as blue, green and red, none for hue; clear pixels not counted", () => {
    const px = [0x40, 0x40, 0x40, 255, 255, 0, 0, 255, 9, 9, 9, 0];
    expect(levelsBins(px, "lightness")[0]![69]).toBe(1); // (L* 27.1 of #404040, a 16-bit word, a bin each 256)
    const rgb = levelsBins(px, 0);
    expect([rgb[0]![0x40], rgb[1]![0x40], rgb[2]![255]]).toEqual([1, 1, 1]);
    expect(levelsBins(px, 5)).toEqual([]);
  });
  it("cutting long peaks: the 98th percentile to the top when it is below 80%", () => {
    const b = new Uint32Array(256).fill(10);
    b[3] = 1000;
    expect(cutPeaksScale([histogramShape(b)], false)).toBeCloseTo(100, 6);
    expect(cutPeaksScale([histogramShape(new Uint32Array(256).fill(10))], false)).toBe(1);
  });
  it("auto levels: the points that clip 0.1%, kept within the maximum offset, gamma from the median", () => {
    const b = new Uint32Array(256);
    b[69] = 100;
    expect(autoInputPoints(b, 0.001, 0.001)).toEqual([68 / 256, 70 / 256]);
    const l = autoLevelsOf(b, { method: "mono", shadows: 0.1, highlights: 0.1, offset: 10, mid: "median", amount: 25 }, [0, 1, 0.5]);
    expect([l.inBlack, l.inWhite, l.outBlack, l.outWhite]).toEqual([0.1, 0.9, 0, 1]);
    expect(l.gamma).toBeCloseTo(Math.log((0.5 + (69 / 256 - 0.5) * 0.25 - 0.1) / 0.8) / Math.log(0.5), 9);
  });
});
