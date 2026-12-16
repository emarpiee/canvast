import * as D from "../../src/core/dyadic";
import type { CanvasObject, ImageObject, PathObject, StrokeObject, TextObject } from "../../src/doc/model";
import { meshFrom } from "../../src/doc/mesh";
import type { LinearGradient } from "../../src/doc/paint";
import { rectSubs } from "../../src/doc/path";
import { newTexture, noVary } from "../../src/doc/texture";

/**
 * One of every kind of object with every property it can have: what goes out to a file and comes back whole. The types say which properties
 * there are, so one added to the model does not compile here until it is in this list (what is only worked out for drawing is left out by name).
 */
const id = (n: number): string => n.toString(16).padStart(32, "0"), hash = "ab".repeat(32), G1 = id(70), G2 = id(71);
const base = (n: number) => ({
  id: id(n), anchor: { x: D.fromNumber(12.5), y: D.fromNumber(-3) }, unit: 1, z: n, opacity: 0.5, attachmentTargetId: id(99), rot: 12345, constraint: { h: "both", v: "scale" }, parent: id(98),
  inLayout: { fill: "x", free: true, span: [2, 1], min: [0.1, 0], max: [0.5, 0] }, groups: [G1, G2], name: "Named", autoName: true, groupNames: { [G1]: "Group" }, boolOps: { [G2]: "union" },
  adjust: { exposure: 10, blur: 12.5, blurType: "side", blurAngle: 90, blurNear: 20, surface: "denim", surfaceStrength: 40, surfaceSize: 20, surfaceSeed: 3, dropOpacity: 40, dropX: 5, dropColor: "#112233", innerOpacity: 10, next: { contrast: 20 } },
  blend: "multiply", tags: ["sketch"], styles: { fill: "a1:b2" }, gen: { id: "grid", gid: G1, seed: 1, v: { size: 3, on: true, c: "#fff" } }, mask: { by: id(77), mode: "luminance", invert: true }, isMask: true, hidden: true, locked: true,
}) as const;
const mesh = meshFrom({ colours: [["#ff0000", "#0000ff"], ["#00ff00", "#ffffff80"]] }) as LinearGradient;
const pattern = {
  ...newTexture({ kind: "objects", ids: [id(1), id(2), id(3)], motifs: [2, 1] }), tile: "hex-v", scale: 2, rotation: 10, offset: [0.1, 0.2], spacing: [-0.5, 0.5], background: "#ffeecc", whole: true, fixed: true, filler: { ids: [id(4)], motifs: [1], size: 0.2, place: "between" },
  across: { angle: 90, size: 0.5, skip: 0.1, fade: 0.2 }, links: { background: "a1", colours: { 0: "a1:b2" } },
  vary: { ...noVary(), gap: 0.1, colours: ["#ff0000", "#00ff00"], weights: { [id(1)]: 2 }, sizes: "drawn", repeat: 4, cells: [[id(1), null], [id(3), id(1)]] },
} as const;

const path = {
  ...base(1), kind: "path", sub: rectSubs(0, 0, 10, 10), fill: mesh, stroke: pattern, width: 2, join: "miter", cap: "butt", dash: [2, 1], dashOffset: 0.5, miterAngle: 20, arrowStart: "triangle", arrowEnd: "dot", align: "inside", evenodd: true,
  container: { clip: true, scale: true, adjustAll: true, mask: true, one: true, mode: "Night", was: { fill: "#ffffff", stroke: null }, comic: { gutter: 20 }, layout: { flow: "row", gap: [4, 4], pad: [1, 2, 3, 4], hug: [true, false], align: "start", justify: "between", columns: 2 } },
  net: true, profile: "taper", regions: { edges: 4, fills: [[0, "#ff0000"], [1, null]] }, shape: "star", backdrop: true, radius: 2, base: rectSubs(0, 0, 10, 10), smoothing: 0.5, initial: { sub: rectSubs(0, 0, 10, 10), unit: 1 }, params: { box: [0, 0, 10, 10], tips: 5, inner: 0.4 }, result: G2,
} as const;
const stroke = { ...base(2), kind: "stroke", points: [0, 0, 5, 5, 10, 0], width: 3, color: "#112233", pen: { kind: "brush", p: [0, 0.5, 1], taper: "both", wobble: 10, seed: 4, nib: 0.5, flat: true, px: 0.5, ramp: ["#000000", "#ffffff80"], fade: true } } as const;
const image = { ...base(3), kind: "image", assetId: hash, w: 20, h: 10, pixelW: 200, pixelH: 100, media: { kind: "video", t: 1, repeat: true, range: [0, 2], speed: 1.5 }, crop: { x: 1, y: 1, w: 100, h: 50 }, page: true, preview: "p", added: 123, flipX: true, flipY: true, radius: [1, 2, 3, 4], stroke: "#ff0000", width: 1, join: "bevel", cap: "square", align: "outside", dash: [1, 1], dashOffset: 1, miterAngle: 30 } as const;
const text = {
  ...base(4), kind: "text", md: "Words **bold**", w: 100, size: 16, color: "#222222", lineHeight: 1.5, tracking: 0.1, assetId: hash, align: "center", autoWidth: true, gradient: mesh, outline: { c: "#ffffff", w: 0.1 }, h: 50, valign: "middle", paraGap: 1, indent: 1, caps: "upper", maxLines: 3, kerning: true, trim: true, features: ["smcp"],
  axes: { wght: 500 }, card: { fill: "#ffffff", pad: 1, radius: 1 },
} as const;

/** What the types say each kind has that is not in the list above: it must be nothing (a name here is a property to add). */
type Missing<T, L, Known extends string = never> = Exclude<keyof T, keyof L | "frame" | Known>;
export const complete: [Missing<PathObject, typeof path, "grain" | "along">, Missing<StrokeObject, typeof stroke>, Missing<ImageObject, typeof image>, Missing<TextObject, typeof text, "onPath" | "inShape">] extends [never, never, never, never] ? true : false = true;
const curve = [0, 0, 0, 0, 10, 10, 50, 0, 40, 10, 50, 0], { h: _h, valign: _v, autoWidth: _a, ...loose } = text;
const { backdrop, ...sheet } = path, { container: _c, net: _n, regions: _r, result: _re, ...plain } = path; // (an adjustment shape is neither a sheet nor a network)
export const EVERY = [sheet, { ...plain, id: id(7), backdrop }, stroke, image, text, { ...loose, id: id(5), onPath: { n: curve, closed: false, path: id(1), start: 0.2 } }, { ...loose, id: id(6), inShape: { n: rectSubs(0, 0, 50, 50)[0]!.n, closed: true, shape: id(1), padX: 0.5 } }] as unknown as CanvasObject[];
