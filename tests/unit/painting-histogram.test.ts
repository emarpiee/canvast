import { describe, expect, test } from "vitest";
import { histogramBands, histogramOf, histogramTop } from "../../src/painting/histogram-panel";

describe("painting histogram", () => {
  test("bins are blue, green, red, alpha; a small painting is counted whole, a big one every nth pixel (about 1M)", () => {
    const px = new Uint8ClampedArray([255, 10, 0, 255, 255, 10, 0, 128]);
    const [b, g, r, a] = histogramOf(px, 2, 1);
    expect([b[0], g[10], r[255], a[255], a[128]]).toEqual([2, 2, 2, 1, 1]);
    const w = 2048, h = 1024; // (2^21 pixels: every 3rd counted)
    expect(histogramOf(new Uint8ClampedArray(w * h * 4), w, h)[3][0]).toBe(Math.floor((w * h) / 3));
    // (read a band of rows at a time, as the panel reads a painting: the very same pixels counted, whatever the band)
    const pic = Uint8ClampedArray.from({ length: 2050 * 1031 * 4 }, (_, i) => (i * 2654435761) >>> 24);
    const whole = histogramOf(pic, 2050, 1031);
    for (const band of [1, 7, 500, 1031, 5000]) expect(histogramBands(2050, 1031, (y0, rows) => pic.subarray(y0 * 2050 * 4, (y0 + rows) * 2050 * 4), band), `band ${band}`).toEqual(whole);
  });
  test("the scale is the 98th percentile bin of the colour channels, not the highest: one spike does not flatten the rest", () => {
    const bins = histogramOf(new Uint8ClampedArray(0), 0, 0);
    bins[2][0] = 1000; // (a spike)
    for (let i = 1; i < 256; i++) bins[2][i] = 10;
    bins[3][0] = 99999; // (alpha is left out)
    expect(histogramTop(bins)).toBe(10);
  });
});
