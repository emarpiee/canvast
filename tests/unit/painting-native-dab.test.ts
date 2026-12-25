import { describe, expect, it } from "vitest";
import { nativeDab, startNativeDab } from "../../src/painting/native-dab";
import { autoShape, autoTip, pictureShape, type Shape } from "../../src/painting/tip";

// The compiled tip loops (ADR 0213) give each pixel the very value its tip's `at` gives, read as Coverage.stamp reads it.
describe("compiled dab loops", () => {
  it("match every tip kind's own reading, to the last bit", async () => {
    await startNativeDab();
    let seed = 11;
    const rnd = (): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const pic = { w: 37, h: 23, a: new Float32Array(37 * 23).map((_, i) => ((i * 2654435761) >>> 24) / 255) };
    const tips = [{}, { antialias: false }, { hfade: 0.5, vfade: 0.1 }, { shape: "rect" }, { edge: "gauss", hfade: 0.3, vfade: 0.6 }, { edge: "soft", hfade: 0.2, vfade: 0.2 }, { edge: "soft", shape: "rect" }, { edge: "soft", antialias: false }] as const;
    let kinds = 0;
    for (const size of [0.6, 3, 9, 40, 301]) for (const ratio of [1, 0.45]) for (let ti = 0; ti <= tips.length; ti++) {
      const shape: Shape = ti === tips.length ? pictureShape(pic as never, size / 30, ratio) : autoShape(autoTip(tips[ti] as never), size, ratio, 0.8);
      expect(shape.native, `tip ${ti}`).toBeDefined();
      const cx = rnd() * 50, cy = rnd() * 50, ang = rnd() * 7, cos = Math.cos(ang), sin = Math.sin(ang), fx = rnd() < 0.5 ? -1 : 1, fy = rnd() < 0.5 ? -1 : 1;
      const r = Math.ceil(Math.hypot(shape.hw, shape.hh)), x0 = Math.floor(cx - r), y0 = Math.floor(cy - r), w = Math.min(256, 2 * r + 1), h = Math.min(256, 2 * r + 1), n = shape.samples;
      const got = nativeDab(shape.native!, x0, y0, w, h, n, cx, cy, cos, sin, fx, fy);
      expect(got).not.toBeNull();
      let wrong = 0;
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
        let a = 0;
        for (let sy = 0; sy < n; sy++) {
          const dy = y + (sy + 0.5) * (1 / n) - cy;
          for (let sx = 0; sx < n; sx++) {
            const dx = x + (sx + 0.5) * (1 / n) - cx;
            a += shape.at((dx * cos + dy * sin) * fx, (-dx * sin + dy * cos) * fy);
          }
        }
        if (n > 1) a *= 1 / (n * n);
        if (got![(y - y0) * w + x - x0] !== a) wrong++;
      }
      expect(wrong, `tip ${ti}, ${size} px, ratio ${ratio}`).toBe(0);
      kinds++;
    }
    expect(kinds).toBe(5 * 2 * (tips.length + 1));
  });
});
