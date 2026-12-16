import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import * as D from "../../src/core/dyadic";
import { FrameSpace } from "../../src/core/frames";
import { copyInPlace } from "../../src/doc/clipboard";
import { translate } from "../../src/doc/edit-ops";
import type { CanvasObject } from "../../src/doc/model";
import { sameLook } from "../../src/render/sheet-pictures";
import { parseFont } from "../../src/text/font";
import { setFont } from "../../src/text/layout";
import { EVERY } from "./every-object";

/** One of everything there is, all on the first. */
const things = EVERY.map((o, i) => { const { hidden: _h, locked: _l, isMask: _m, mask: _k, parent: _p, frame: _f, ...rest } = o as CanvasObject; return { ...rest, z: i, ...(i ? { parent: EVERY[0]!.id } : {}) } as CanvasObject; });
const by = D.fromNumber(37.25), moved = (list: readonly CanvasObject[]): CanvasObject[] => list.map((o) => translate(o, by, D.neg(by)));

describe("a sheet's picture shows whatever looks the same", () => {
  beforeAll(() => setFont(parseFont(new Uint8Array(readFileSync("node_modules/@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf")))));
  it("itself moved, its copies, and the same read again from storage", () => {
    expect(sameLook(things, things)).toBe(true);
    expect(sameLook(things, moved(things))).toBe(true);
    const copies = copyInPlace(things, new FrameSpace(), 100);
    expect(copies[0]!.id).not.toBe(things[0]!.id);
    expect(sameLook(things, moved(copies))).toBe(true);
    expect(sameLook(things, structuredClone(things.map(({ frame: _f, ...o }) => o)) as CanvasObject[])).toBe(true);
  });
  it("not one with a thing on it changed, moved, taken away or under another", () => {
    for (let i = 1; i < things.length; i++) {
      const one = (change: (o: CanvasObject) => CanvasObject): CanvasObject[] => things.map((o, k) => (k === i ? change(o) : o));
      expect(sameLook(things, one((o) => ({ ...o, opacity: 0.25 }))), `${i} fainter`).toBe(false);
      expect(sameLook(things, one((o) => translate(o, by, by))), `${i} moved on its own`).toBe(false);
      expect(sameLook(things, one((o) => ({ ...o, adjust: { ...o.adjust, blur: 3 } }) as CanvasObject)), `${i} blurred`).toBe(false);
      expect(sameLook(things, one((o) => ({ ...o, hidden: true }))), `${i} hidden`).toBe(false);
      expect(sameLook(things, things.filter((_, k) => k !== i)), `without ${i}`).toBe(false);
    }
    expect(sameLook(things, [things[0]!, ...things.slice(1).reverse()])).toBe(false);
  });
});
