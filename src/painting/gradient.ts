/**
 * Gradients, as the original paints them: a gradient made of colour stops (an SVG file, or the two the app always has: the foreground
 * colour to the background colour, and to transparent) or of segments (a GIMP gradient file), each colour of a stop or an end either
 * its own or the foreground or background colour of the moment; and the Gradient tool's painting of one between two points, in one of
 * nine shapes (Linear, Bi-Linear, Radial, Square, Conical, Conical Symmetric, Spiral, Reverse Spiral, and Shaped, which follows the
 * selection's outline), repeated or not, reversed, its hard edges softened (Anti-alias threshold) and dithered.
 */

/** A colour: red, green, blue and alpha, 0 to 1, not multiplied by its alpha. */
export type Rgba = [number, number, number, number];

export interface GradientStop {
  pos: number;
  colour: Rgba;
  /** A colour of its own, or the foreground or background colour of the moment. */
  type: "colour" | "fg" | "bg";
}
/** A segment of a GIMP gradient: its ends and its middle, their colours, how it goes from one to the other. */
export interface GradientSegment {
  start: number;
  middle: number;
  end: number;
  left: Rgba;
  right: Rgba;
  /** Linear, curved, sine, sphere increasing, sphere decreasing. */
  interpolation: 0 | 1 | 2 | 3 | 4;
  /** RGB, HSV counter-clockwise, HSV clockwise. */
  colourInterpolation: 0 | 1 | 2;
  /** Each end: its own colour, the foreground, the foreground transparent, the background, the background transparent. */
  leftType: 0 | 1 | 2 | 3 | 4;
  rightType: 0 | 1 | 2 | 3 | 4;
}
export type Gradient = { kind: "stops"; name: string; stops: GradientStop[] } | { kind: "segments"; name: string; segments: GradientSegment[] };

/** The two gradients the app always has, as the original's (their names put them first in its lists). */
export const BUILTIN_GRADIENTS: readonly Gradient[] = [
  { kind: "stops", name: "0. Foreground to Background", stops: [{ pos: 0, colour: [0, 0, 0, 1], type: "fg" }, { pos: 1, colour: [1, 1, 1, 1], type: "bg" }] },
  { kind: "stops", name: "1. Foreground to Transparent", stops: [{ pos: 0, colour: [0, 0, 0, 1], type: "fg" }, { pos: 1, colour: [0, 0, 0, 0], type: "colour" }] },
];

const EPS = 2.220446049250313e-16;
const I16 = 32767;

/**
 * Two colours mixed, `t` of the way from the first to the second, as the original mixes them: each colour weighted by its alpha (a
 * transparent end gives the other its colour), the weights rounded as its are.
 */
export function mix(a: Rgba, b: Rgba, t: number): Rgba {
  const w0 = Math.round((1 - t) * I16) / I16, w1 = 1 - w0;
  const ta = a[3] * w0 + b[3] * w1;
  if (ta <= 0) return [0, 0, 0, 0];
  return [(a[0] * a[3] * w0 + b[0] * b[3] * w1) / ta, (a[1] * a[3] * w0 + b[1] * b[3] * w1) / ta, (a[2] * a[3] * w0 + b[2] * b[3] * w1) / ta, ta];
}

/** The gradient with its foreground and background colours put in. */
export function bake(g: Gradient, fg: Rgba, bg: Rgba): Gradient {
  if (g.kind === "stops") return { ...g, stops: g.stops.map((s) => ({ ...s, colour: s.type === "fg" ? [...fg] : s.type === "bg" ? [...bg] : s.colour, type: "colour" })) };
  const end = (type: number, own: Rgba): Rgba => (type === 1 ? [...fg] : type === 2 ? [fg[0], fg[1], fg[2], 0] : type === 3 ? [...bg] : type === 4 ? [bg[0], bg[1], bg[2], 0] : own);
  return { ...g, segments: g.segments.map((s) => ({ ...s, left: end(s.leftType, s.left), right: end(s.rightType, s.right), leftType: 0, rightType: 0 })) };
}

// ---- a colour of a gradient

function stopColour(stops: readonly GradientStop[], t: number): Rgba | null {
  if (!stops.length) return null;
  const first = stops[0]!, last = stops[stops.length - 1]!;
  if (t <= first.pos || stops.length === 1) return [...first.colour];
  if (t >= last.pos) return [...last.colour];
  let i = 1;
  while (i < stops.length && stops[i]!.pos < t) i++;
  const l = stops[i - 1]!, r = stops[i]!, d = r.pos - l.pos;
  return mix(l.colour, r.colour, d < EPS ? 0.5 : (t - l.pos) / d);
}

const linearAt = (t: number, m: number): number => (t <= m ? (m < EPS ? 0 : (t / m) * 0.5) : m > 1 - EPS ? 1 : ((t - m) / (1 - m)) * 0.5 + 0.5);
const INTERPOLATIONS: ReadonlyArray<(t: number, m: number) => number> = [
  linearAt,
  (t, m) => Math.pow(t, Math.log(0.5) / Math.log(Math.max(m, EPS))),
  (t, m) => (Math.sin(-Math.PI / 2 + Math.PI * linearAt(t, m)) + 1) / 2,
  (t, m) => {
    const l = linearAt(t, m) - 1;
    return Math.sqrt(1 - l * l);
  },
  (t, m) => {
    const l = linearAt(t, m);
    return 1 - Math.sqrt(1 - l * l);
  },
];

/** A colour's hue (0 to 359, -1 for a grey), saturation and value (0 to 255), as whole numbers. */
function hsvOf(c: Rgba): [number, number, number] {
  const r = c[0], g = c[1], b = c[2], max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const v = Math.round(max * 255), s = max > 0 ? Math.round((d / max) * 255) : 0;
  if (d <= 0) return [-1, s, v];
  let h = max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d;
  h *= 60;
  if (h < 0) h += 360;
  return [Math.round(h) % 360, s, v];
}
function fromHsv(h: number, s: number, v: number, a: number): Rgba {
  const S = s / 255, V = v / 255;
  if (h < 0 || S === 0) return [V, V, V, a];
  const hh = (h % 360) / 60, i = Math.floor(hh), f = hh - i, p = V * (1 - S), q = V * (1 - S * f), t = V * (1 - S * (1 - f));
  const [r, g, b] = [[V, t, p], [q, V, p], [p, V, t], [p, q, V], [t, p, V], [V, p, q]][i]!;
  return [r!, g!, b!, a];
}

function segmentColour(seg: GradientSegment, t: number): Rgba {
  const len = seg.end - seg.start, st = len < EPS ? 0.5 : Math.max(0, Math.min(1, (t - seg.start) / len));
  const mid = len < EPS ? 0.5 : (seg.middle - seg.start) / len;
  const ct = INTERPOLATIONS[seg.interpolation]!(st, mid);
  if (seg.colourInterpolation === 0) return mix(seg.left, seg.right, ct);
  const [h0, s0, v0] = hsvOf(seg.left), [h1, s1, v1] = hsvOf(seg.right);
  const s = Math.trunc(s0 + ct * (s1 - s0) + 0.5), v = Math.trunc(v0 + ct * (v1 - v0) + 0.5), a = seg.left[3] + ct * (seg.right[3] - seg.left[3]);
  let h: number;
  if (seg.colourInterpolation === 1) {
    // (counter-clockwise)
    if (h0 < h1) h = Math.trunc(h0 + ct * (h1 - h0) + 0.5);
    else h = Math.trunc(h0 + ct * (360 - h0 + h1) + 0.5) % 360;
  } else if (h1 < h0) h = Math.trunc(h1 + (1 - ct) * (h0 - h1) + 0.5);
  else h = Math.trunc(h1 + (1 - ct) * (360 - h1 + h0) + 0.5) % 360;
  return fromHsv(h, s, v, a);
}

/** The gradient's colour at `t` (0 to 1); null where it has none (past its segments). */
export function colourAt(g: Gradient, t: number): Rgba | null {
  if (g.kind === "stops") return stopColour(g.stops, t);
  if (t < 0 || t > 1) return null;
  const seg = g.segments.find((s) => t > s.start - EPS && t < s.end + EPS);
  return seg ? segmentColour(seg, t) : null;
}

/** The gradient's colours at `steps` places from 0 to 1, as the original keeps them while it paints (a place with none keeps the one before). */
export function cacheGradient(g: Gradient, steps: number): Float32Array {
  const n = Math.max(2, steps), out = new Float32Array(n * 4);
  let c: Rgba = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    c = colourAt(g, i / (n - 1)) ?? c;
    out.set(c, i * 4);
  }
  return out;
}

// ---- reading gradient files

/** A GIMP gradient (.ggr): its name and segments; null when it is not one. */
export function readGgr(text: string): Gradient | null {
  const lines = text.split(/\r?\n/);
  if (lines[0]?.trim() !== "GIMP Gradient") return null;
  let i = 1, name = "";
  if (lines[1]?.startsWith("Name: ")) {
    name = lines[1].slice(6).trim();
    i = 2;
  }
  const n = parseInt(lines[i] ?? "", 10);
  if (!Number.isFinite(n) || n < 1) return null;
  const segments: GradientSegment[] = [];
  for (let k = 0; k < n; k++) {
    const v = (lines[i + 1 + k] ?? "").trim().split(/\s+/).map(Number);
    if (v.length < 13 || v.slice(0, 13).some((x) => !Number.isFinite(x))) return null;
    const q = (x: number): number => Math.round(Math.max(0, Math.min(1, x)) * 65535) / 65535;
    const type = (x: number | undefined): GradientSegment["leftType"] => (x !== undefined && x >= 0 && x <= 4 ? (Math.trunc(x) as GradientSegment["leftType"]) : 0);
    const seg: GradientSegment = {
      start: v[0]!, middle: v[1]!, end: v[2]!,
      left: [q(v[3]!), q(v[4]!), q(v[5]!), q(v[6]!)], right: [q(v[7]!), q(v[8]!), q(v[9]!), q(v[10]!)],
      interpolation: (v[11]! >= 0 && v[11]! <= 4 ? Math.trunc(v[11]!) : 0) as GradientSegment["interpolation"],
      colourInterpolation: (v[12]! >= 0 && v[12]! <= 2 ? Math.trunc(v[12]!) : 0) as GradientSegment["colourInterpolation"],
      leftType: v.length >= 15 ? type(v[13]) : 0, rightType: v.length >= 15 ? type(v[14]) : 0,
    };
    // (a segment whose ends are the wrong way round, or whose middle is outside them, is not a gradient)
    if (seg.start > seg.end + EPS || seg.middle < seg.start - EPS || seg.middle > seg.end + EPS) return null;
    segments.push(seg);
  }
  return { kind: "segments", name, segments };
}

/** An SVG colour (#rgb, #rrggbb, rgb(…), or a few names) as red, green and blue, 0 to 1. */
function svgColour(s: string): [number, number, number] | null {
  const t = s.trim().toLowerCase();
  let m = /^#([0-9a-f]{3})$/.exec(t);
  if (m) return [...m[1]!].map((c) => parseInt(c + c, 16) / 255) as [number, number, number];
  m = /^#([0-9a-f]{6})$/.exec(t);
  if (m) return [0, 2, 4].map((i) => parseInt(m![1]!.slice(i, i + 2), 16) / 255) as [number, number, number];
  m = /^rgb\(\s*([\d.]+%?)\s*,\s*([\d.]+%?)\s*,\s*([\d.]+%?)\s*\)$/.exec(t);
  if (m) return [m[1]!, m[2]!, m[3]!].map((x) => (x.endsWith("%") ? parseFloat(x) / 100 : parseFloat(x) / 255)) as [number, number, number];
  const named: Record<string, [number, number, number]> = { black: [0, 0, 0], white: [1, 1, 1], red: [1, 0, 0], lime: [0, 1, 0], green: [0, 128 / 255, 0], blue: [0, 0, 1], yellow: [1, 1, 0], cyan: [0, 1, 1], magenta: [1, 0, 1], gray: [128 / 255, 128 / 255, 128 / 255], grey: [128 / 255, 128 / 255, 128 / 255] };
  return named[t] ?? null;
}

/**
 * An SVG gradient file: its first linear or radial gradient's stops, as the original reads them (a stop with a colour but no opacity
 * is transparent, as there; a stop before the one before it is moved to it), its name its id; null when it has fewer than two stops.
 */
export function readSvgGradient(text: string): Gradient | null {
  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(text, "image/svg+xml");
  } catch {
    return null;
  }
  const root = doc.documentElement;
  if (!root || root.nodeName === "parsererror" || root.getElementsByTagName("parsererror").length) return null;
  let el: Element | null = null;
  for (const c of Array.from(root.children)) {
    if (c.localName === "linearGradient" || c.localName === "radialGradient") {
      el = c;
      break;
    }
    if (c.localName === "defs") {
      el = Array.from(c.children).find((d) => d.localName === "linearGradient" || d.localName === "radialGradient") ?? null;
      if (el) break;
    }
  }
  if (!el) return null;
  const stops: GradientStop[] = [];
  for (const s of Array.from(el.children)) {
    if (s.localName !== "stop") continue;
    const o = s.getAttribute("offset") ?? "";
    let pos = o.includes("%") ? parseFloat(o) / 100 : parseFloat(o);
    if (!Number.isFinite(pos)) pos = 0;
    let rgb: [number, number, number] | null = null, opacity = 0;
    const own = s.getAttribute("stop-color");
    if (own) rgb = svgColour(own);
    else
      for (const part of (s.getAttribute("style") ?? "").split(";")) {
        const [k, v] = part.split(":").map((x) => x.trim());
        if (k === "stop-color" && v) rgb = svgColour(v);
        if (k === "stop-opacity" && v) opacity = parseFloat(v) || 0;
      }
    const op = s.getAttribute("stop-opacity");
    if (op) opacity = parseFloat(op) || 0;
    const kind = [...s.attributes].find((a) => a.localName === "stop-type" || a.name.endsWith(":stop-type"))?.value ?? "color-stop";
    if (stops.length && stops[stops.length - 1]!.pos >= pos) pos = stops[stops.length - 1]!.pos;
    const c = rgb ?? [0, 0, 0];
    stops.push({ pos, colour: [c[0], c[1], c[2], Math.round(Math.max(0, Math.min(1, opacity)) * 255) / 255], type: kind === "foreground-stop" ? "fg" : kind === "background-stop" ? "bg" : "colour" });
  }
  if (stops.length < 2) return null;
  return { kind: "stops", name: el.getAttribute("id") ?? "SVG Gradient", stops };
}

/** A gradient file, either kind, by its name. */
export function readGradientFile(name: string, bytes: Uint8Array): Gradient | null {
  const text = new TextDecoder().decode(bytes);
  if (/\.ggr$/i.test(name)) return readGgr(text);
  if (/\.svg$/i.test(name)) return readSvgGradient(text);
  return null;
}

// ---- the shapes

export const GRADIENT_SHAPES = ["linear", "bilinear", "radial", "square", "conical", "conicalSymmetric", "spiral", "reverseSpiral", "shaped"] as const;
export type GradientShape = (typeof GRADIENT_SHAPES)[number];
export const GRADIENT_REPEATS = ["none", "forwards", "alternate"] as const;
export type GradientRepeat = (typeof GRADIENT_REPEATS)[number];
type Pt = readonly [number, number];
type ValueAt = (x: number, y: number) => number;

/** Where a pixel is along the gradient (0 at its start, 1 at its end), for each shape, as the original works it out. */
export function shapeValue(shape: Exclude<GradientShape, "shaped">, s: Pt, e: Pt): ValueAt {
  const dx = e[0] - s[0], dy = e[1] - s[1], len = Math.hypot(dx, dy), nx = len < EPS ? 0 : dx / len, ny = len < EPS ? 0 : dy / len;
  const vAngle = Math.atan2(dy, dx) + Math.PI;
  const angleOf = (x: number, y: number): number => {
    let a = Math.atan2(y - s[1], x - s[0]) + Math.PI - vAngle;
    if (a < 0) a += 2 * Math.PI;
    return a;
  };
  switch (shape) {
    case "linear":
      return (x, y) => (len < EPS ? 0 : ((x - s[0]) * nx + (y - s[1]) * ny) / len);
    case "bilinear":
      return (x, y) => {
        const t = len < EPS ? 0 : ((x - s[0]) * nx + (y - s[1]) * ny) / len;
        return t < -EPS ? -t : t;
      };
    case "radial":
      return (x, y) => (len < EPS ? 0 : Math.hypot(x - s[0], y - s[1]) / len);
    case "square":
      return (x, y) => {
        if (len <= EPS) return 0;
        const px = x - s[0], py = y - s[1];
        return Math.max(Math.abs(-ny * px + nx * py), Math.abs(-ny * -py + nx * px)) / len;
      };
    case "conical":
      return (x, y) => angleOf(x, y) / (2 * Math.PI);
    case "conicalSymmetric":
      return (x, y) => {
        const a = angleOf(x, y);
        return a < Math.PI ? a / Math.PI : 1 - (a - Math.PI) / Math.PI;
      };
    case "spiral":
      return (x, y) => (len < EPS ? 0 : Math.hypot(x - s[0], y - s[1]) / len) + angleOf(x, y) / (2 * Math.PI);
    case "reverseSpiral":
      return (x, y) => (len < EPS ? 0 : Math.hypot(x - s[0], y - s[1]) / len) + 1 - angleOf(x, y) / (2 * Math.PI);
  }
}

/** The gradient's place after it repeats (or not), as the original's. */
export function repeatValue(r: GradientRepeat, spiral: boolean): (t: number) => number {
  if (r === "none") return (t) => (t < EPS ? 0 : t > 1 - EPS ? 1 : t);
  if (r === "forwards")
    return (t) => {
      let i = Math.trunc(t);
      if (t < EPS) i--;
      return t - i;
    };
  if (spiral)
    return (t) => {
      if (t < 0) t = -t;
      const v = t - Math.trunc(t);
      return (Math.trunc(t * 2) % 2 === 1 ? 1 - v : v) * 2;
    };
  return (t) => {
    if (t < 0) t = -t;
    const i = Math.trunc(t), v = t - i;
    return i % 2 === 1 ? 1 - v : v;
  };
}

// ---- Shaped: the gradient follows the selection's outline

/** A path of closed rings (each a list of points), as the selection's outline is. */
export type Rings = ReadonlyArray<ReadonlyArray<Pt>>;

/** Whether a point is inside the rings (odd crossings). */
export function inRings(rings: Rings, x: number, y: number): boolean {
  let inside = false;
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[i]!, b = r[j]!;
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
  return inside;
}
const ringsBox = (rings: Rings): { x: number; y: number; w: number; h: number } => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings) for (const p of r) (x0 = Math.min(x0, p[0])), (y0 = Math.min(y0, p[1])), (x1 = Math.max(x1, p[0])), (y1 = Math.max(y1, p[1]));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};
/** The larger of a box's sides times `portion`, and never less than `min`. */
const maxPortion = (b: { w: number; h: number }, portion: number, min: number): number => Math.max(Math.max(b.w, b.h) * portion, min);

/** The selection's outline as rings along its pixels' edges: where a pixel is selected at all and its neighbour is not. */
export function maskRings(a: Uint8Array, w: number, h: number): Array<Array<[number, number]>> {
  const on = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && a[y * w + x]! > 0;
  // (each edge goes with the selected pixel on its right: rings run one way round their outsides, the other round their holes)
  const next = new Map<number, number[]>(), W = w + 1, key = (x: number, y: number): number => y * W + x;
  const add = (x0: number, y0: number, x1: number, y1: number): void => {
    const k = key(x0, y0), l = next.get(k);
    if (l) l.push(key(x1, y1));
    else next.set(k, [key(x1, y1)]);
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!on(x, y)) continue;
      if (!on(x, y - 1)) add(x, y, x + 1, y);
      if (!on(x + 1, y)) add(x + 1, y, x + 1, y + 1);
      if (!on(x, y + 1)) add(x + 1, y + 1, x, y + 1);
      if (!on(x - 1, y)) add(x, y + 1, x, y);
    }
  const rings: Array<Array<[number, number]>> = [];
  for (const [start, outs] of next) {
    while (outs.length) {
      const ring: Array<[number, number]> = [];
      let at = start, to = outs.pop()!, prev = -1;
      for (;;) {
        const x = at % W, y = (at - x) / W;
        // (only where the way turns: straight runs are one edge)
        const nx = to % W, ny = (to - nx) / W;
        const dir = (nx - x) * 3 + (ny - y);
        if (dir !== prev) ring.push([x, y]);
        prev = dir;
        at = to;
        if (at === start) break;
        const l = next.get(at)!;
        // (where two rings touch at a corner, the one that turns right is taken, so each ring stays whole)
        let pick = 0;
        if (l.length > 1) {
          const dx = nx - x, dy = ny - y;
          pick = Math.max(0, l.findIndex((k) => {
            const kx = k % W, ky = (k - kx) / W;
            return (kx - nx) === -dy && (ky - ny) === dx;
          }));
        }
        to = l.splice(pick, 1)[0]!;
      }
      if (ring.length > 2) rings.push(ring);
    }
  }
  return rings;
}

/** Rings that overlap (an outline and its holes) kept together; those apart, each a region of its own. */
export function splitDisjoint(rings: Rings): Array<Array<ReadonlyArray<Pt>>> {
  const groups: Array<{ rings: Array<ReadonlyArray<Pt>>; box: { x: number; y: number; w: number; h: number } }> = [];
  const meets = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
  for (const r of rings) {
    const box = ringsBox([r]);
    const hit = groups.filter((g) => meets(g.box, box) && (inRings(g.rings, r[0]![0] + 0.25, r[0]![1] + 0.25) || inRings([r], g.rings[0]![0]![0] + 0.25, g.rings[0]![0]![1] + 0.25) || inRings(g.rings, r[0]![0] - 0.25, r[0]![1] - 0.25)));
    if (!hit.length) {
      groups.push({ rings: [r], box });
      continue;
    }
    const into = hit[0]!;
    into.rings.push(r);
    for (const g of hit.slice(1)) {
      into.rings.push(...g.rings);
      groups.splice(groups.indexOf(g), 1);
    }
    into.box = ringsBox(into.rings);
  }
  return groups.map((g) => g.rings);
}

/** The rings with fewer points: each at most about 1 % of its size apart (3 px at least), 100 at least, as the original simplifies them. */
export function simplifyRings(rings: Rings): Array<Array<[number, number]>> {
  return rings.map((r) => {
    const pts = [...r, r[0]!];
    let length = 0;
    const acc = [0];
    for (let i = 1; i < pts.length; i++) acc.push((length += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1])));
    const step = maxPortion(ringsBox([r]), 0.01, 3), n = Math.max(Math.ceil(length / step), 100);
    if (n > pts.length) return r.map((p) => [p[0], p[1]] as [number, number]);
    const out: Array<[number, number]> = [];
    let j = 1;
    for (let k = 0; k < n; k++) {
      const d = (k / n) * length;
      while (j < acc.length - 1 && acc[j]! < d) j++;
      const a = pts[j - 1]!, b = pts[j]!, seg = acc[j]! - acc[j - 1]!, f = seg > 0 ? (d - acc[j - 1]!) / seg : 0;
      out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    }
    return out;
  });
}

/** How far a point is from the outline, weighing every edge (the nearer ones much more), as the original's shaped gradient does. */
export function outlineWeight(x: number, y: number, rings: Rings): number {
  const minHi = Math.SQRT1_2;
  let sum = 0;
  for (const r of rings)
    for (let i = 0; i < r.length; i++) {
      const p1 = r[(i + r.length - 1) % r.length]!, p2 = r[i]!;
      const ex = p1[0] - p2[0], ey = p1[1] - p2[1], q1x = x - p1[0], q1y = y - p1[1], q2x = x - p2[0], q2y = y - p2[1];
      const pr1 = ex * q1x + ey * q1y, pr2 = ex * q2x + ey * q2y;
      let hi: number;
      if (pr1 * pr2 >= 0) hi = Math.abs(pr1) < Math.abs(pr2) ? Math.hypot(q1x, q1y) : Math.hypot(q2x, q2y);
      else {
        const l = Math.hypot(ex, ey);
        hi = l > 0 ? Math.abs(ex * q1y - ey * q1x) / l : Math.hypot(q1x, q1y);
      }
      hi = Math.max(minHi, hi);
      sum += 1 / (hi * hi);
    }
  return 1 / Math.sqrt(sum);
}

/** The best place inside the rings to start looking for the weight's highest (or lowest) value: a grid, finer until enough is found. */
function bestStart(n: number, rings: Rings, max: boolean, best: number): Pt | null {
  const box = ringsBox(rings), eff = n & 1 ? (n - 1) / 2 + 1 : n;
  const xo = box.w / (n + 1), yo = box.h / (n + 1), xs = eff === n ? xo : 2 * xo, ys = eff === n ? yo : 2 * yo;
  if (xs < 0.3 || ys < 0.3) return null;
  let found = 0, cands = 0, at: Pt | null = null, val = best;
  for (let y = box.y + yo; y < box.y + box.h - 1e-3; y += ys)
    for (let x = box.x + xo; x < box.x + box.w - 1e-3; x += xs) {
      if (!inRings(rings, x, y)) continue;
      const v = outlineWeight(x, y, rings);
      cands++;
      if (max ? v > val : v < val) {
        found++;
        at = [x, y];
        val = v;
      }
    }
  if (found && cands >= 4) return at;
  const deeper = bestStart(2 * n + 1, rings, max, val);
  return deeper ?? (found ? at : null);
}

/** The lowest of `f` near `from` (a simplex of three points that rolls downhill, steps of 10 px at first). */
function minimise(f: (x: number, y: number) => number, from: Pt): { at: Pt; value: number; converged: boolean } {
  let s = [[from[0], from[1]], [from[0] + 10, from[1]], [from[0], from[1] + 10]].map((p) => ({ p: p as [number, number], v: f(p[0]!, p[1]!) }));
  for (let iter = 0; iter < 10000; iter++) {
    s.sort((a, b) => a.v - b.v);
    const [b, g, w] = s as [{ p: [number, number]; v: number }, { p: [number, number]; v: number }, { p: [number, number]; v: number }];
    const cx = (b.p[0] + g.p[0] + w.p[0]) / 3, cy = (b.p[1] + g.p[1] + w.p[1]) / 3;
    const size = (Math.hypot(b.p[0] - cx, b.p[1] - cy) + Math.hypot(g.p[0] - cx, g.p[1] - cy) + Math.hypot(w.p[0] - cx, w.p[1] - cy)) / 3;
    if (size < 1e-6) return { at: b.p, value: b.v, converged: true };
    const mx = (b.p[0] + g.p[0]) / 2, my = (b.p[1] + g.p[1]) / 2;
    const at = (k: number): { p: [number, number]; v: number } => {
      const p: [number, number] = [mx + k * (w.p[0] - mx), my + k * (w.p[1] - my)];
      return { p, v: f(p[0], p[1]) };
    };
    const r = at(-1);
    if (r.v < b.v) {
      const e = at(-2);
      s = [b, g, e.v < r.v ? e : r];
    } else if (r.v < g.v) s = [b, g, r];
    else {
      const c = r.v < w.v ? at(-0.5) : at(0.5);
      if (c.v < Math.min(r.v, w.v)) s = [b, g, c];
      else s = [b, ...[g, w].map((q) => ({ p: [b.p[0] + (q.p[0] - b.p[0]) / 2, b.p[1] + (q.p[1] - b.p[1]) / 2] as [number, number], v: f(b.p[0] + (q.p[0] - b.p[0]) / 2, b.p[1] + (q.p[1] - b.p[1]) / 2) }))];
    }
  }
  s.sort((a, b) => a.v - b.v);
  return { at: s[0]!.p, value: s[0]!.v, converged: false };
}

/** The weight's highest (or lowest) value inside the rings. */
function extremeWeight(rings: Rings, max: boolean): number {
  const at = bestStart(4, rings, max, max ? Number.MIN_VALUE : Number.MAX_VALUE);
  if (!at || !inRings(rings, at[0], at[1])) return max ? 1 : 0;
  const r = minimise((x, y) => (max ? 1 / outlineWeight(x, y, rings) : outlineWeight(x, y, rings)), at);
  if (!r.converged) return max ? outlineWeight(at[0], at[1], rings) : 0;
  return max ? 1 / r.value : r.value;
}

/** Natural cubic B-spline coefficients through `n` values a step apart (n + 2 of them, the two outer ones for the ends). */
function splineCoefficients(f: Float64Array): Float64Array {
  const n = f.length, c = new Float64Array(n + 2);
  // (c[i-1] + 4c[i] + c[i+1] = 6f[i]; the ends' second derivatives 0: c[-1] = 2c[0] - c[1], so c[0] = f[0], c[n-1] = f[n-1])
  const d = new Float64Array(n), cp = new Float64Array(n);
  const rhs = (i: number): number => 6 * f[i]!;
  // (the inside points, with the two ends known)
  c[1] = f[0]!;
  c[n] = f[n - 1]!;
  if (n > 2) {
    for (let i = 1; i < n - 1; i++) {
      const r = rhs(i) - (i === 1 ? c[1]! : 0) - (i === n - 2 ? c[n]! : 0);
      if (i === 1) {
        cp[i] = 1 / 4;
        d[i] = r / 4;
      } else {
        const m = 4 - cp[i - 1]!;
        cp[i] = 1 / m;
        d[i] = (r - d[i - 1]!) / m;
      }
    }
    for (let i = n - 2; i >= 1; i--) c[i + 1] = d[i]! - (i < n - 2 ? cp[i]! * c[i + 2]! : 0);
  }
  c[0] = 2 * c[1]! - c[2]!;
  c[n + 1] = 2 * c[n]! - c[n - 1]!;
  return c;
}
const basis = (u: number): [number, number, number, number] => {
  const u2 = u * u, u3 = u2 * u;
  return [(1 - 3 * u + 3 * u2 - u3) / 6, (4 - 6 * u2 + 3 * u3) / 6, (1 + 3 * u + 3 * u2 - 3 * u3) / 6, u3 / 6];
};

/**
 * The Shaped gradient for one region of the selection: 0 at its outline, 1 at the place furthest inside, worked out on a grid a few px
 * apart and smoothed between with a spline, as the original does.
 */
export function shapedValue(region: Rings): { value: ValueAt; box: { x0: number; y0: number; x1: number; y1: number } } {
  const rings = simplifyRings(region);
  const maxW = extremeWeight(rings, true), minW = extremeWeight(rings, false), scale = 1 / (maxW - minW);
  const base: ValueAt = (x, y) => (inRings(rings, x, y) ? (outlineWeight(x, y, rings) - minW) * scale : 0);
  // (its box, on whole pixels, at least 3 px each way)
  const b = ringsBox(region);
  let x0 = Math.floor(b.x), y0 = Math.floor(b.y), x1 = Math.ceil(b.x + b.w), y1 = Math.ceil(b.y + b.h);
  if (x1 - x0 < 3 || y1 - y0 < 3) (x0 -= 2), (y0 -= 2), (x1 += 2), (y1 += 2);
  const step = Math.min(8, maxPortion({ w: x1 - x0, h: y1 - y0 }, 0.01, 2));
  const nx = Math.max(2, Math.ceil((x1 - x0) / step)), ny = Math.max(2, Math.ceil((y1 - y0) / step));
  const sx = (x1 - x0) / (nx - 1), sy = (y1 - y0) / (ny - 1);
  // (the coefficients: along x for each row, then along y for each column)
  const rows: Float64Array[] = [];
  for (let j = 0; j < ny; j++) {
    const f = new Float64Array(nx);
    for (let i = 0; i < nx; i++) f[i] = base(x0 + i * sx, y0 + j * sy);
    rows.push(splineCoefficients(f));
  }
  const coef = new Float64Array((nx + 2) * (ny + 2));
  for (let i = 0; i < nx + 2; i++) {
    const f = new Float64Array(ny);
    for (let j = 0; j < ny; j++) f[j] = rows[j]![i]!;
    const c = splineCoefficients(f);
    for (let j = 0; j < ny + 2; j++) coef[j * (nx + 2) + i] = c[j]!;
  }
  const value: ValueAt = (x, y) => {
    const px = Math.max(x0, Math.min(x1, x)), py = Math.max(y0, Math.min(y1, y));
    const gx = Math.min(nx - 2, Math.floor((px - x0) / sx)), gy = Math.min(ny - 2, Math.floor((py - y0) / sy));
    const bx = basis((px - x0) / sx - gx), by = basis((py - y0) / sy - gy);
    let v = 0;
    for (let j = 0; j < 4; j++) {
      const row = (gy + j) * (nx + 2) + gx;
      v += by[j]! * (bx[0] * coef[row]! + bx[1] * coef[row + 1]! + bx[2] * coef[row + 2]! + bx[3] * coef[row + 3]!);
    }
    return v;
  };
  return { value, box: { x0, y0, x1, y1 } };
}

// ---- painting a gradient

export interface GradientPaint {
  shape: GradientShape;
  repeat: GradientRepeat;
  /** Hard edges softened over this many px (0: not). */
  antiAlias: number;
  reverse: boolean;
  dither: boolean;
}

/** Ordered noise (an 8 × 8 Bayer matrix, 0 to 1) for dithering: each 2 × 2 step repeats the one before in four places. */
const BAYER8 = (() => {
  let m = [0], n = 1;
  while (n < 8) {
    const next = new Array<number>(4 * n * n);
    for (let y = 0; y < 2 * n; y++) for (let x = 0; x < 2 * n; x++) next[y * 2 * n + x] = 4 * m[(y % n) * n + (x % n)]! + [0, 2, 3, 1][(y >= n ? 2 : 0) + (x >= n ? 1 : 0)]!;
    m = next;
    n *= 2;
  }
  return Float32Array.from(m, (v) => (v + 0.5) / 64);
})();

/**
 * The gradient painted from `start` to `end` over the box (in the painting's px), as straight-alpha RGBA bytes the box's size; for
 * Shaped, `regions` are the selection's (or the painting's) separate parts. The colours are worked out finer than 8 bits and then
 * rounded, or dithered.
 */
export function paintGradient(g: Gradient, o: GradientPaint, start: Pt, end: Pt, box: { x0: number; y0: number; x1: number; y1: number }, regions?: Rings[]): Uint8ClampedArray {
  const W = box.x1 - box.x0, H = box.y1 - box.y0, out = new Uint8ClampedArray(Math.max(0, W * H * 4));
  if (W <= 0 || H <= 0) return out;
  const shape = o.shape, spiral = shape === "spiral" || shape === "reverseSpiral";
  const repeat = repeatValue(shape === "shaped" ? "none" : o.repeat, spiral);
  const put = (i: number, x: number, y: number, c: ArrayLike<number>): void => {
    const d = o.dither ? BAYER8[(y & 7) * 8 + (x & 7)]! : 0.5;
    out[i] = Math.floor(c[0]! * 255 + d);
    out[i + 1] = Math.floor(c[1]! * 255 + d);
    out[i + 2] = Math.floor(c[2]! * 255 + d);
    out[i + 3] = Math.floor(c[3]! * 255 + d);
  };
  const paintRegion = (value: ValueAt, rect: { x0: number; y0: number; x1: number; y1: number }): void => {
    const rx0 = Math.max(box.x0, rect.x0), ry0 = Math.max(box.y0, rect.y0), rx1 = Math.min(box.x1, rect.x1), ry1 = Math.min(box.y1, rect.y1);
    if (rx1 <= rx0 || ry1 <= ry0) return;
    const steps = Math.max(rect.x1 - rect.x0, rect.y1 - rect.y0), cache = cacheGradient(g, steps), max = Math.max(2, steps) - 1;
    // (each step's colour a view made once, not one for every pixel)
    const views = Array.from({ length: max + 1 }, (_, k) => cache.subarray(k * 4, k * 4 + 4)), none = [0, 0, 0, 0] as const;
    const cached = (t: number): ArrayLike<number> => {
      const k = Math.trunc(t * max + 0.5);
      return k >= 0 && k <= max ? views[k]! : none;
    };
    const hi = cached(1), lo = cached(0);
    const mixEnds = (s: number, a: ArrayLike<number>, b: ArrayLike<number>): Rgba => mix([a[0]!, a[1]!, a[2]!, a[3]!], [b[0]!, b[1]!, b[2]!, b[3]!], s);
    const dx = end[0] - start[0], dy = end[1] - start[1], dist = Math.hypot(dx, dy), aa = o.antiAlias > EPS;
    let colourAtPx: (x: number, y: number) => ArrayLike<number>;
    if (aa && shape !== "shaped" && shape !== "conical" && shape !== "conicalSymmetric" && o.repeat === "forwards") {
      // (a repeat's hard edge softened: the last colour and the first mixed across it)
      const th = o.antiAlias / dist, thRev = 1 - th, thDbl = 2 * th;
      colourAtPx = (x, y) => {
        let t = value(x, y);
        if (t <= th && (shape === "bilinear" || shape === "radial" || shape === "square")) return cached(o.reverse ? 1 - t : t);
        t = repeat(t);
        if (o.reverse) t = 1 - t;
        if (t <= th || t >= thRev) return mixEnds(t <= th ? 0.5 + t / thDbl : (t - thRev) / thDbl, hi, lo);
        return cached(t);
      };
    } else if (aa && shape === "conical") {
      // (round the middle, where the edge would be sharpest, softened less)
      colourAtPx = (x, y) => {
        const d = Math.hypot(x - start[0], y - start[1]), per = 2 * Math.PI * d;
        const th = (d < 8 ? (d * o.antiAlias) / 8 : o.antiAlias) / per, thRev = 1 - th, thDbl = 2 * th;
        let t = repeat(value(x, y));
        if (o.reverse) t = 1 - t;
        if (t <= th || t >= thRev) return mixEnds(t <= th ? 0.5 + t / thDbl : (t - thRev) / thDbl, hi, lo);
        return cached(t);
      };
    } else if (aa && spiral && o.repeat === "none") {
      const single = dist / 32, vAngle = Math.atan2(dy, dx) + Math.PI;
      colourAtPx = (x, y) => {
        let d = Math.hypot(x - start[0], y - start[1]);
        const per = 2 * Math.PI * d, th = (d < single ? (d * o.antiAlias) / single : o.antiAlias) / per, thRev = 1 - th, thDbl = 2 * th;
        let t = repeat(value(x, y));
        if (o.reverse) t = 1 - t;
        let a = Math.atan2(y - start[1], x - start[0]) + Math.PI - vAngle;
        if (a < 0) a += 2 * Math.PI;
        a = repeat(a / (2 * Math.PI));
        if (d < dist && (a <= th || a >= thRev)) {
          const s = a <= th ? 0.5 + a / thDbl : (a - thRev) / thDbl;
          let e0: ArrayLike<number>;
          if (o.reverse) {
            d = dist - d;
            e0 = cached(0);
          } else e0 = cached(1);
          const along = cached(d / dist);
          return shape === "reverseSpiral" ? mixEnds(s, along, e0) : mixEnds(s, e0, along);
        }
        return cached(t);
      };
    } else
      colourAtPx = (x, y) => {
        let t = repeat(value(x, y));
        if (o.reverse) t = 1 - t;
        return cached(t);
      };
    for (let y = ry0; y < ry1; y++)
      for (let x = rx0, i = ((y - box.y0) * W + (rx0 - box.x0)) * 4; x < rx1; x++, i += 4) put(i, x, y, colourAtPx(x, y));
  };
  if (shape === "shaped") for (const r of regions ?? []) {
    const s = shapedValue(r);
    paintRegion(s.value, s.box);
  }
  else paintRegion(shapeValue(shape, start, end), box);
  return out;
}
