import { describe, expect, it } from "vitest";
import * as D from "../../src/core/dyadic";
import { DocumentStore } from "../../src/doc/document-store";
import type { PathObject } from "../../src/doc/model";
import { deserializeObject, newObjectId, serializeObject } from "../../src/doc/model";
import { geometryBounds, rectSubs } from "../../src/doc/path";
import { arcToCubics, parsePathData } from "../../src/doc/svg-path";
import { angularCount, exportSvg, pathData } from "../../src/app/svg-export";
import { pdfVectorOf } from "../../src/app/pdf-vector";
import { DEFAULT_INK, newInk, setCanvasInk } from "../../src/render/ink";
import { dashChoice, lookFromChoices } from "../../src/doc/stroke-look";

const ORIGIN = { x: D.ZERO, y: D.ZERO };
const rect = (x: number, y: number, w: number, h: number, extra: Partial<PathObject> = {}): PathObject => ({ id: newObjectId(), kind: "path", anchor: ORIGIN, unit: 0, z: 1, opacity: 1, attachmentTargetId: null, sub: rectSubs(x, y, w, h), fill: "#2563eb", stroke: "#1f2329", width: 2, ...extra });

describe("SVG path data", () => {
  it("reads lines, close and relative commands into nodes", () => {
    const [s] = parsePathData("M10 10 h20 v20 H10 z");
    expect(s!.closed).toBe(true);
    expect(s!.n.length / 6).toBe(4); // the last point equals the first: closed by the first node
    expect([s!.n[0], s!.n[1]]).toEqual([10, 10]);
    expect(geometryBounds([s!])).toMatchObject({ minX: 10, minY: 10, maxX: 30, maxY: 30 });
  });
  it("makes a cubic of a quadratic and keeps smooth shorthands smooth", () => {
    const [q] = parsePathData("M0 0 Q 30 60 60 0");
    expect(q!.n.slice(4, 6)).toEqual([20, 40]); // 2/3 of the way to the control point
    const [c] = parsePathData("M0 0 C 0 10 10 10 10 0 S 20 -10 20 0");
    expect(c!.n.slice(10, 12)).toEqual([10, -10]); // reflected handle
  });
  it("turns an arc into quarter-turn cubics that end where it ends, and a half circle stays round", () => {
    const segs = arcToCubics(0, 0, 10, 10, 0, false, true, 20, 0);
    expect(segs.length).toBe(2);
    expect(segs[1]!.slice(4)).toEqual([20, 0]);
    const [s] = parsePathData("M0 0 A10 10 0 0 1 20 0");
    const b = geometryBounds([s!]);
    expect(b.maxY - b.minY).toBeCloseTo(10, 1); // bulges by the radius
  });
  it("starts a new sub-path after close, drops a malformed tail, and refuses non-path text", () => {
    expect(parsePathData("M0 0 L10 0 L10 10 Z L20 20 L30 20").length).toBe(2);
    expect(parsePathData("M0 0 L10 0 L5").length).toBe(1);
    expect(parsePathData("hello")).toEqual([]);
  });
});

describe("SVG export", () => {
  const doc = new DocumentStore();
  it("draws an adjusted sheet and what is on it through the sheet's filter, a sheet in it inside it, as the canvas does", () => {
    const outer = rect(0, 0, 100, 100, { container: { clip: true }, adjust: { innerOpacity: 100 } as NonNullable<PathObject["adjust"]>, z: 1 });
    const inner = rect(10, 10, 60, 60, { container: { clip: true }, adjust: { exposure: -100 } as NonNullable<PathObject["adjust"]>, parent: outer.id, z: 2 });
    const kid = rect(20, 20, 200, 200, { parent: inner.id, z: 3, fill: "#ff0000" });
    const svg = exportSvg([outer, inner, kid], doc.space)!;
    const first = svg.indexOf("<g filter="), second = svg.indexOf("<g filter=", first + 1), red = svg.indexOf('fill="#ff0000"');
    expect(first).toBeGreaterThan(-1);
    expect(second, "the inner sheet's own group").toBeGreaterThan(first);
    expect(red, "the shape is in both groups").toBeGreaterThan(second);
    expect(svg.slice(red).match(/<\/g>/g)!.length).toBeGreaterThanOrEqual(2);
  });
  it("writes a path, its paint, width, dashes and rule, scaled to a 1000-unit box", () => {
    const a = rect(0, 0, 100, 50, { fill: "#ff000080", stroke: "#00ff00", width: 4, dash: [3, 2], join: "miter", evenodd: true, name: "my box" });
    const svg = exportSvg([a], doc.space)!;
    expect(svg).toContain('fill="#ff0000" fill-opacity="0.502"');
    expect(svg).toContain('stroke="#00ff00"');
    expect(svg).toContain('fill-rule="evenodd"');
    expect(svg).toContain('stroke-linejoin="miter"');
    expect(svg).toContain('id="my-box"');
    const w = Number(/stroke-width="([\d.]+)"/.exec(svg)![1]);
    const [d0, d1] = /stroke-dasharray="([\d.]+) ([\d.]+)"/.exec(svg)!.slice(1).map(Number);
    expect(d0! / w).toBeCloseTo(3, 2); // dash and gap are in widths
    expect(d1! / w).toBeCloseTo(2, 2);
    expect(svg).toMatch(/viewBox="0 0 (1000|\d+\.?\d*) /);
  });
  it("writes arrow heads of an open line as shapes beside it, turned along the line, and the dash start", () => {
    const line = rect(0, 0, 0, 0, { sub: [{ n: [0, 0, 0, 0, 0, 0, 100, 0, 100, 0, 100, 0], closed: false }], fill: null, width: 4, arrowEnd: "triangle", arrowStart: "dot", dash: [3, 2], dashOffset: 1.5 });
    const svg = exportSvg([line], doc.space)!;
    expect(svg).toMatch(/<polygon points="[\d. -]+"/);
    expect(svg).toMatch(/<circle cx="[\d.]+" cy="[\d.]+" r="/);
    const w = Number(/stroke-width="([\d.]+)"/.exec(svg)![1]);
    expect(Number(/stroke-dashoffset="([\d.]+)"/.exec(svg)![1]) / w).toBeCloseTo(1.5, 2);
    // the triangle's tip is the end of the line (the right-most point), its base to the left of it
    const pts = /<polygon points="([^"]+)"/.exec(svg)![1]!.split(" ").map(Number);
    expect(pts[2]).toBeGreaterThan(pts[0]!);
    expect(pts[2]).toBeGreaterThan(pts[4]!);
  });
  it("places paths of different units together exactly, and leaves hidden ones out", () => {
    const a = rect(0, 0, 100, 100);
    const b = rect(0, 0, 50, 50, { unit: 1, anchor: { x: D.fromNumber(200), y: D.ZERO } }); // unit 1: twice as big, 200 to the right
    const svg = exportSvg([a, b, rect(0, 0, 1, 1, { hidden: true })], doc.space)!;
    expect((svg.match(/<path /g) ?? []).length).toBe(2);
    const second = /<path d="M([\d.]+) /g;
    const xs = [...svg.matchAll(second)].map((m) => Number(m[1]));
    expect(xs[1]! / xs[0]!).toBeGreaterThan(1); // b starts to the right of a
    expect(exportSvg([], doc.space)).toBeNull();
  });
  it("writes a mask as an SVG mask on its object, a black sheet under a brightness mask, a filter when inverted", () => {
    const m = rect(10, 10, 30, 30, { isMask: true, fill: "#ffffff", stroke: null });
    const a = rect(0, 0, 100, 50, { mask: { by: "g1", mode: "luminance" } });
    const svg = exportSvg([a], doc.space, () => [m])!;
    expect(svg).toMatch(/<mask id="m0"[^>]*>.*fill="#000"\/>.*<path/s);
    expect(svg).toContain('<g mask="url(#m0)">');
    expect(exportSvg([{ ...a, mask: { by: "g1", mode: "alpha", invert: true } }], doc.space, () => [m])).toMatch(/<filter id="i0">.*<g filter="url\(#i0\)">/s);
    expect(exportSvg([a], doc.space)).not.toContain("<mask");
  });
  it("writes gradients as defs and a cubic where a segment is curved", () => {
    const g = rect(0, 0, 10, 10, { fill: { type: "linear", x0: 0, y0: 0, x1: 1, y1: 0, stops: [{ o: 0, c: "#000000" }, { o: 1, c: "#ffffff" }] } });
    expect(exportSvg([g], doc.space)).toMatch(/<linearGradient id="g0" gradientUnits="userSpaceOnUse".*<stop offset="1" stop-color="#ffffff"\/>/);
    expect(pathData([{ n: [0, 0, 0, 0, 5, 5, 10, 0, 5, 5, 10, 0], closed: false }])).toBe("M0 0C5 5 5 5 10 0");
  });
});

describe("dashes", () => {
  it("are stored only when set, survive a save and load, and bad ones are refused", () => {
    expect(lookFromChoices(null, "round", "centre")).toEqual({});
    expect(lookFromChoices(null, "round", "centre", undefined, "dashed")).toEqual({ dash: [3, 2] });
    expect(dashChoice({ dash: [0, 2] })).toBe("dotted");
    expect(dashChoice({})).toBe("solid");
    const o = rect(0, 0, 10, 10, { dash: [3, 2] });
    expect((deserializeObject(serializeObject(o)) as PathObject).dash).toEqual([3, 2]);
    expect(() => deserializeObject({ ...serializeObject(o), dash: [0, 0] })).toThrow();
    expect(() => deserializeObject({ ...serializeObject(o), dash: [1] })).toThrow();
  });
});

describe("vector PDF (ADR 0153)", () => {
  const doc = new DocumentStore();
  it("writes fill, outline, alpha and a gradient as PDF operators on a flipped page; a mask or an arrow asks for a picture", () => {
    const a = rect(0, 0, 100, 50, { fill: "#ff000080", stroke: "#00ff00", width: 4, dash: [3, 2], join: "miter", evenodd: true, opacity: 1 });
    const v = pdfVectorOf([a], doc.space, 200, 100)!;
    expect(v.content).toContain("1 0 0 rg");
    expect(v.content).toContain("0 1 0 RG");
    expect(v.content).toMatch(/\bB\*/); // fill and stroke, even-odd
    expect(v.content).toContain(" d"); // dashes
    expect(v.gs[0]).toContain("/ca 0.502");
    const g = rect(0, 0, 10, 10, { fill: { type: "linear", x0: 0, y0: 0, x1: 1, y1: 0, stops: [{ o: 0, c: "#ff0000" }, { o: 1, c: "#0000ff" }] }, stroke: null });
    const vg = pdfVectorOf([g], doc.space, 100, 100)!;
    expect(vg.shadings).toHaveLength(1);
    expect(vg.shadings[0]).toContain("/ShadingType 2");
    expect(vg.content).toContain("/S0 sh");
    expect(pdfVectorOf([rect(0, 0, 10, 10, { arrowEnd: "triangle" })], doc.space, 100, 100)).toBeNull();
    expect(pdfVectorOf([rect(0, 0, 10, 10, { mask: { by: "x", mode: "alpha" } as never })], doc.space, 100, 100)).toBeNull();
    expect(pdfVectorOf([rect(0, 0, 10, 10, { stroke: { type: "linear", x0: 0, y0: 0, x1: 1, y1: 0, stops: [{ o: 0, c: "#ff0000" }, { o: 1, c: "#0000ff" }] } })], doc.space, 100, 100)).toBeNull();
  });
});

describe("the default ink (WYSIWYG: nothing is mapped by the theme)", () => {
  it("a new object gets the canvas's readable ink on a dark canvas and the near-black on a light one; any colour that was chosen is kept", () => {
    try {
      setCanvasInk("rgb(227, 234, 230)"); // a dark canvas
      expect(newInk(DEFAULT_INK)).toBe("#e3eae6");
      expect(newInk("#1F2329")).toBe("#e3eae6");
      expect(newInk("#ff0000")).toBe("#ff0000");
      setCanvasInk(DEFAULT_INK); // a light canvas
      expect(newInk(DEFAULT_INK)).toBe(DEFAULT_INK);
      setCanvasInk("not a colour"); // unreadable without a page: the colour is kept, never a wrong one
      expect(newInk(DEFAULT_INK)).toBe(DEFAULT_INK);
    } finally {
      setCanvasInk(null);
    }
  });

  it("SVG and PDF write the colours as they are stored, whatever the canvas is", () => {
    const store = new DocumentStore();
    const shape = (stroke: string): PathObject => rect(0, 0, 100, 60, { fill: "#2563eb", stroke });
    try {
      setCanvasInk("rgb(227, 234, 230)");
      expect(exportSvg([shape(DEFAULT_INK)], store.space)).toContain(`stroke="${DEFAULT_INK}"`);
      expect(exportSvg([shape("#ff0000")], store.space)).toContain('stroke="#ff0000"');
      expect(pdfVectorOf([shape(DEFAULT_INK)], store.space, 100, 60)!.content).toContain("0.122 0.137 0.161 RG");
    } finally {
      setCanvasInk(null);
    }
  });
});

describe("an outline inside or outside its edge (as the canvas draws it)", () => {
  it("is a clip path (inside) or a mask (outside) on a line of twice the width, and the box holds the whole outline", () => {
    const store = new DocumentStore();
    const shape = (align?: "inside" | "outside"): PathObject => rect(0, 0, 100, 60, { fill: "#2563eb", stroke: "#dc2626", width: 10, ...(align ? { align } : {}) });
    const box = (svg: string): number[] => /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg)!.slice(1).map(Number);
    const centred = exportSvg([shape()], store.space)!;
    const inside = exportSvg([shape("inside")], store.space)!;
    const outside = exportSvg([shape("outside")], store.space)!;
    expect(inside).toMatch(/<clipPath id="a\d+"><path d="/);
    expect(inside).toMatch(/<g clip-path="url\(#a\d+\)"><path[^>]*stroke-width="[\d.]+"/);
    expect(outside).toMatch(/<mask id="a\d+"/);
    expect(outside).toMatch(/<g mask="url\(#a\d+\)">/);
    const sw = (svg: string) => Number(/stroke-width="([\d.]+)"/.exec(svg)![1]);
    expect(sw(inside) / box(inside)[0]!, "the line is twice as wide (20 of a box 100 wide), cut to one side").toBeCloseTo(0.2, 3);
    expect(sw(outside) / box(outside)[0]!, "and the box has the whole outline round the shape (20 of 120)").toBeCloseTo(20 / 120, 3);
    // the box: inside adds nothing past the shape, centred half the width, outside the whole width
    const [wc, wi, wo] = [box(centred)[1]!, box(inside)[1]!, box(outside)[1]!]; // (the heights: the longer side is always 1000)
    expect(wi).toBeLessThan(wc);
    expect(wo).toBeGreaterThan(wc);
  });
});

describe("an angular gradient in an SVG", () => {
  it("is counted for the warning, and without a page to draw it on the SVG still holds a gradient (never nothing)", () => {
    const store = new DocumentStore();
    const angular = rect(0, 0, 100, 60, { fill: { type: "angular", cx: 0.5, cy: 0.5, angle: 0, stops: [{ o: 0, c: "#ff0000" }, { o: 1, c: "#0000ff" }] } });
    const plain = rect(0, 0, 100, 60, { fill: "#00ff00" });
    expect(angularCount([angular, plain, { ...angular, hidden: true }])).toBe(1);
    expect(angularCount([plain])).toBe(0);
    expect(exportSvg([angular], store.space)).toContain("<linearGradient"); // (the stand-in; the app writes a picture)
  });
});
