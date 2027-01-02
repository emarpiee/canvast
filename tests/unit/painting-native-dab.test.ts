import { describe, expect, it } from "vitest";
import { native, nativeBox, nativeDab, nativeTexture, startNativeDab, type NativeTexture } from "../../src/painting/native-dab";
import { Coverage, flowMode, plainLook } from "../../src/painting/raster";
import { autoShape, autoTip, pictureShape, type Shape } from "../../src/painting/tip";
import { TEXTURE_MODES } from "../../src/painting/brushes";
import { textureFn } from "../../src/painting/resources";

// (Node has no ImageData: what `Coverage.pixels` fills)
(globalThis as { ImageData?: unknown }).ImageData ??= class { data: Uint8ClampedArray; constructor(w: number, h: number) { this.data = new Uint8ClampedArray(w * h * 4); } };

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

  it("read a box bigger than one call's, a band of rows at a time", async () => {
    await startNativeDab();
    const shape = autoShape(autoTip({ edge: "soft" }), 700, 0.8), w = 720, h = 600, cx = 361.3, cy = 299.6, cos = Math.cos(0.4), sin = Math.sin(0.4);
    const got = nativeBox(shape.native!, 0, 0, w, h, 1, cx, cy, cos, sin, 1, -1);
    expect(got).not.toBeNull();
    let wrong = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      if (got![y * w + x] !== shape.at(dx * cos + dy * sin, -(-dx * sin + dy * cos))) wrong++;
    }
    expect(wrong).toBe(0);    // (on whole and half pixels the box is kept: the same box far away is the same numbers, each the tip's own reading there)
    const first = nativeBox(shape.native!, 3, 5, w, h, 1, 363.5, 304, cos, sin, 1, -1)!.slice();
    const far = nativeBox(shape.native!, -70003, 90005, w, h, 1, -70003 + 360.5, 90005 + 299, cos, sin, 1, -1)!;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = x + 0.5 - 360.5, dy = y + 0.5 - 299, v = shape.at(dx * cos + dy * sin, -(-dx * sin + dy * cos));
      if (first[y * w + x] !== v || far[y * w + x] !== v) wrong++;
    }
    expect(wrong).toBe(0);
  });
  it("lay a dab down as JavaScript does: washing, building up, Hard flow, Sharpness", async () => {
    await startNativeDab();
    let seed = 5;
    const rnd = (): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const pic = { w: 31, h: 17, a: new Float32Array(31 * 17).map((_, i) => ((i * 2246822519) >>> 24) / 255) };
    const shapes = (size: number): Shape[] => [autoShape(autoTip(), size, 1), autoShape(autoTip({ edge: "gauss" }), size, 0.6), autoShape(autoTip({ edge: "soft", shape: "rect" }), size, 1, 0.7), pictureShape(pic as never, size / 20)];
    for (const hard of [false, true]) {
      flowMode.hard = hard;
      for (const size of [2, 30, 300]) for (const shape of shapes(size)) {
        const a = new Coverage(600, 400), b = new Coverage(600, 400), { native: _n, ...rest } = shape, plain: Shape = rest;
        expect(shape.native).toBeDefined();
        for (let d = 0; d < 5; d++) {
          const look = { ...plainLook(0.2 + rnd() * 0.8, 0.3 + rnd() * 0.7), angle: rnd() * 7, flipX: rnd() < 0.5, wash: rnd() < 0.6, average: rnd(), threshold: rnd() < 0.4 ? rnd() : null, soften: Math.floor(rnd() * 100) };
          const cx = rnd() * 640 - 20, cy = rnd() * 440 - 20;
          // (the same dab again, where the last ones filled the coverage already: the compiled loop leaves those pixels out)
          for (let k = 0; k < (d === 4 ? 3 : 1); k++) {
            a.stamp(cx, cy, shape, look);
            b.stamp(cx, cy, plain, look);
          }
        }
        let wrong = 0;
        for (let y = 0; y < 400; y++) for (let x = 0; x < 600; x++) if (a.at(x, y) !== b.at(x, y)) wrong++;
        expect(wrong, `${size} px, hard flow ${hard}`).toBe(0);
      }
    }
    flowMode.hard = false;
  });
  it("mix a dab's colour as the JavaScript does, one colour or a colour picture's own", async () => {
    await startNativeDab();
    const W = 23, H = 19, pic = { w: W, h: H, a: new Float32Array(W * H).map((_, i) => ((i * 2246822519) >>> 24) / 255), rgb: new Float32Array(W * H * 3).map((_, i) => (i * 37) % 255) };
    for (const own of [false, true]) for (const wash of [false, true]) {
      const shape = own ? pictureShape(pic as never, 9) : autoShape(autoTip({ edge: "soft" }), 160, 1), { native: _n, ...rest } = shape, plain: Shape = rest;
      const a = new Coverage(400, 300), b = new Coverage(400, 300);
      for (const [cx, cy, c] of [[120, 100, [200, 40, 10]], [190, 150, [5, 90, 250]], [260, 130, [120, 120, 30]]] as const) {
        const look = { ...plainLook(0.6, 0.9), wash, angle: cx / 70, colour: c };
        a.stamp(cx, cy, shape, look);
        b.stamp(cx, cy, plain, look);
      }
      const ca = (a as unknown as { colours: Map<number, Float32Array> }).colours, cb = (b as unknown as { colours: Map<number, Float32Array> }).colours;
      let wrong = 0;
      for (let y = 0; y < 300; y++) for (let x = 0; x < 400; x++) if (a.at(x, y) !== b.at(x, y)) wrong++;
      expect([...ca.keys()]).toEqual([...cb.keys()]);
      for (const [k, v] of ca) wrong += v.filter((c, i) => c !== cb.get(k)![i]).length;
      expect(wrong, `${own ? "picture" : "one colour"}, wash ${wash}`).toBe(0);
      expect([...ca.values()].some((v) => v.some((c) => c > 0))).toBe(true);
      // (shown as pixels by the compiled loop: the very bytes of the JavaScript, over squares' edges and a box from an odd corner)
      for (const box of [{ x0: 0, y0: 0, x1: 400, y1: 300 }, { x0: 37, y0: 251, x1: 399, y1: 263 }]) {
        native.on = false;
        const js = a.pixels(box, [17, 200, 99], null).data;
        native.on = true;
        expect(Array.from(a.pixels(box, [17, 200, 99], null).data), `${own ? "picture" : "one colour"} shown`).toEqual(Array.from(js));
      }
    }
  });
  it("lay a texture as the JavaScript does, in every mode", async () => {
    await startNativeDab();
    const shape = autoShape(autoTip({ edge: "soft" }), 120, 1), { native: _n, ...rest } = shape, plain: Shape = rest;
    let m = 0, painted = 0;
    for (const mode of TEXTURE_MODES) for (const soft of [false, true]) {
      const k = [0.35, 1][m++ % 2]!;
      const t = textureFn({ pattern: "grain", scale: 1.7, brightness: 0, contrast: 1, invert: false, mode, soft, cutoff: [0, 255, 0], offset: [0, 0], random: [false, false], maxOffset: [0, 0] }, k, -37, 12)!;
      expect((t as { native?: unknown }).native, mode).toBeDefined();
      const a = new Coverage(300, 200), b = new Coverage(300, 200);
      for (const [cx, cy] of [[90, 80], [150, 110], [210, 95]] as const) {
        const look = { ...plainLook(0.7, 0.8), wash: mode !== "multiply", texture: t };
        a.stamp(cx, cy, shape, look);
        b.stamp(cx, cy, plain, look);
      }
      let wrong = 0, some = 0;
      for (let y = 0; y < 200; y++) for (let x = 0; x < 300; x++) (a.at(x, y) !== b.at(x, y) && wrong++, a.at(x, y) > 0 && some++);
      expect(wrong, `${mode}${soft ? " soft" : ""}`).toBe(0);
      if (some > 0) painted++;
      // (and a box of coverages passed through it at once, as colour smudge does: wider than the compiled loop's room, the same values)
      const w = 700, h = 160, cov = Float64Array.from({ length: w * h }, (_, i) => ((i * 2654435761) >>> 16) / 65535);
      const got = Float64Array.from(cov);
      expect(nativeTexture((t as { native?: NativeTexture }).native!, -5, 3, w, h, got)).toBe(true);
      let off = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (got[y * w + x] !== t(x - 5, y + 3, cov[y * w + x]!)) off++;
      expect(off, `box ${mode}${soft ? " soft" : ""}`).toBe(0);
      if (mode === TEXTURE_MODES[0] && !soft) {
        // (a stroke of one colour, with no colours of its own, shown as pixels: the same bytes)
        native.on = false;
        const js = Array.from(a.pixels({ x0: 3, y0: 1, x1: 300, y1: 200 }, [250, 3, 128], null).data);
        native.on = true;
        expect(Array.from(a.pixels({ x0: 3, y0: 1, x1: 300, y1: 200 }, [250, 3, 128], null).data)).toEqual(js);
        expect(js.some((v) => v > 0)).toBe(true);
      }
    }
    expect(painted).toBeGreaterThan(TEXTURE_MODES.length);
  });
});
