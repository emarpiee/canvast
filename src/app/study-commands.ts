import type { Command, OptionSpec, Options, Result } from "../commands/types";
import { REASON } from "../commands/types";
import { commands } from "../commands/registry";
import { screenToWorld, worldToScreen } from "../core/camera";
import { extractPalette } from "../assets/extract-palette";
import { plural } from "../doc/plural";
import type { ObjectId } from "../doc/model";
import type { DrawHost } from "./draw-commands";
import { CANVAS, type Drawing, pictureTarget, sheetView } from "./draw-items";
import type { ExportTarget } from "./export-render";

/**
 * Looking closely (ADR 0205), for AI agents and tools: one area of a sheet or the view as a picture, the colours at points or over an area,
 * and a drawing beside its reference, or where the two differ.
 */

/** The longest side of a picture an agent is given. */
export const PICTURE_MAX = 2000;
/** A picture over this is sent as JPEG (a photo as PNG is many MB). */
const PNG_MAX = 1_500_000;
/** Where a drawing and its reference are compared: this many places each way. */
const GRID = 8;

export const AREA: OptionSpec = { name: "area", type: "json", doc: "only this part: [x, y, width, height] in px of the sheet at 100% (no sheet: of the view), with everything in it" };
const str = (o: Options, k: string): string | undefined => (typeof o[k] === "string" && (o[k] as string).trim() ? (o[k] as string) : undefined);
const num = (o: Options, k: string): number | undefined => (typeof o[k] === "number" ? (o[k] as number) : undefined);
const numbers = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every((x) => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= 1e9);
const fail = (error: string): Result => ({ ok: false, error });

/** The part of the canvas a command looks at (`ids`, `sheet`, `area`), or why there is none. */
export function lookedAt(c: Drawing, o: Options): ExportTarget | string {
  const sheet = str(o, "sheet"), ids = Array.isArray(o["ids"]) ? (o["ids"] as string[]) : null, a = o["area"];
  if (a !== undefined && !(numbers(a, 4) && a[2]! > 0 && a[3]! > 0)) return "area is [x, y, width, height] in px, its width and height over 0.";
  const whole = pictureTarget(c, ids ?? (sheet && sheet !== CANVAS ? [sheet] : null));
  if (!whole) return "There is nothing to see: none of those items is on this canvas, or they are hidden.";
  if (a === undefined) return whole;
  const [x, y, w, h] = a as [number, number, number, number], v = sheet ? sheetView(c, sheet) : null;
  if (sheet && !v) return `"${sheet}" is not a sheet on this canvas.`;
  const part = (): ExportTarget => {
    const { camera, viewport, frame } = c.view;
    // (the view's own list holds only what is on the screen: an area may lie beside it)
    const all = ids || (sheet && sheet !== CANVAS) ? whole.ids : new Set<ObjectId>([...c.doc.all()].filter((i) => !i.hidden).map((i) => i.id));
    return { ...whole, kind: "selection", frame, min: screenToWorld(camera, viewport, { x, y }), max: screenToWorld(camera, viewport, { x: x + w, y: y + h }), ids: all, ratio: w / h, vectors: null, original: null };
  };
  return v ? c.view.through(v.camera, part) : part();
}

/** A drawn picture as an answer carries it. */
export async function pictureValue(picture: HTMLCanvasElement, clear: boolean): Promise<{ data: string; mimeType: string } | null> {
  const blobOf = (type: string): Promise<Blob | null> => new Promise((r) => picture.toBlob(r, type, 0.88));
  let blob = await blobOf("image/png");
  if (blob && blob.size > PNG_MAX && !clear) blob = (await blobOf("image/jpeg")) ?? blob;
  if (!blob) return null;
  const kept = blob;
  const data = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] ?? ""); r.onerror = () => no(r.error ?? new Error("not read")); r.readAsDataURL(kept); });
  return { data, mimeType: kept.type };
}

const hex = (r: number, g: number, b: number): string => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/** The average colour of pixels, each counted by how opaque it is; null: nothing is there. */
export function averageColour(d: Uint8ClampedArray): string | null {
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3]!; r += d[i]! * a; g += d[i + 1]! * a; b += d[i + 2]! * a; n += a; }
  return n ? hex(r / n, g / n, b / n) : null;
}

/** How far two pictures of one size are apart, 0 (the same) to 100, over all and in each place of a grid, with the picture of it (white: the same). */
export function differenceOf(a: Uint8ClampedArray, b: Uint8ClampedArray, w: number, h: number): { differs: number; places: Array<{ col: number; row: number; differs: number }>; picture: Uint8ClampedArray<ArrayBuffer> } {
  const sum = new Float64Array(GRID * GRID), count = new Float64Array(GRID * GRID), picture = new Uint8ClampedArray(a.length);
  let all = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, d = (Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!)) / 7.65, k = Math.floor((y * GRID) / h) * GRID + Math.floor((x * GRID) / w);
    sum[k]! += d, count[k]!++, all += d;
    const v = 255 - Math.min(255, d * 5);
    picture[i] = 255, picture[i + 1] = picture[i + 2] = v, picture[i + 3] = 255;
  }
  const places = [...sum].map((s, k) => ({ col: k % GRID, row: Math.floor(k / GRID), differs: Math.round((s / (count[k] || 1)) * 10) / 10 }));
  return { differs: Math.round((all / (w * h)) * 10) / 10, places: places.sort((p, q) => q.differs - p.differs), picture };
}

export function studyCommands(h: DrawHost, showsFiles: (t: ExportTarget | null) => boolean): Command[] {
  const canvas = (): string | null => (h.onCanvas() ? null : REASON.notOnCanvas);
  const c = (): Drawing => h.canvas();
  const files = (o: Options): boolean => {
    const t = lookedAt(c(), { ...o, area: undefined }), other = Array.isArray(o["with"]) ? pictureTarget(c(), commands.expandIds(o["with"] as string[])) : null;
    return (typeof t !== "string" && showsFiles(t)) || showsFiles(other);
  };
  const ids: OptionSpec = { name: "ids", type: "ids", doc: "only these items, such as a reference picture, whatever lies over them" }, sheet: OptionSpec = { name: "sheet", type: "id", doc: "or a sheet, with what is on it: px are then from its corner at 100%" };
  const pixels = async (t: ExportTarget, w: number, height: number, ground: "white" | "transparent"): Promise<Uint8ClampedArray> => (await h.picture(t, w, height, ground)).getContext("2d")!.getImageData(0, 0, w, height).data;
  return [
    {
      id: "read.colour", group: "Read", title: "Read colours", hint: "At points, or over an area", risk: "read", why: canvas, unlisted: true, files, words: "color eyedropper pick sample average palette main picture reference",
      options: [{ name: "points", type: "json", doc: "where: [[x, y], …] in px of the sheet (no sheet: of the view), at most 500" }, { ...AREA, doc: "or an area, [x, y, width, height]: its average and its main colours (neither: all of the ids or the sheet)" }, ids, sheet, { name: "count", type: "number", doc: "how many main colours (default 8)", min: 1, max: 32 }],
      exec: async (o) => {
        const pts = o["points"];
        if (pts !== undefined && !(Array.isArray(pts) && pts.length > 0 && pts.length <= 500 && pts.every((p) => numbers(p, 2)))) return fail("points is a list of 1 to 500 [x, y].");
        if (pts) {
          const xs = (pts as number[][]).map((p) => p[0]!), ys = (pts as number[][]).map((p) => p[1]!), x = Math.min(...xs) - 1, y = Math.min(...ys) - 1, w = Math.max(...xs) + 1 - x, height = Math.max(...ys) + 1 - y;
          const t = lookedAt(c(), { ...o, area: [x, y, w, height] });
          if (typeof t === "string") return fail(t);
          // (each px of the sheet four of the picture's, so a point is read where it is and not beside it; fewer when they lie far apart)
          const k = Math.min(4, PICTURE_MAX / Math.max(w, height)), pw = Math.max(1, Math.round(w * k)), ph = Math.max(1, Math.round(height * k)), d = await pixels(t, pw, ph, "transparent");
          const at = (p: number[]): string | null => { const i = (Math.min(ph - 1, Math.floor((p[1]! - y) * k)) * pw + Math.min(pw - 1, Math.floor((p[0]! - x) * k))) * 4; return d[i + 3]! ? hex(d[i]!, d[i + 1]!, d[i + 2]!) : null; };
          return { ok: true, value: { colours: (pts as number[][]).map(at) }, ...((pts as number[][]).some((p) => !at(p)) ? { note: "null: nothing is drawn there." } : {}) };
        }
        const t = lookedAt(c(), o);
        if (typeof t === "string") return fail(t);
        const w = Math.max(1, Math.round(400 * Math.min(1, t.ratio))), height = Math.max(1, Math.round(400 * Math.min(1, 1 / t.ratio))), d = await pixels(t, w, height, "transparent"), average = averageColour(d);
        return average ? { ok: true, value: { average, main: extractPalette(d, num(o, "count") ?? 8) }, note: "main: the most common first." } : fail("Nothing is drawn there.");
      },
    },
    {
      id: "read.compare", group: "Read", title: "Compare pictures", hint: "A drawing and its reference", risk: "read", why: canvas, unlisted: true, files, words: "difference side by side reference check proportions",
      options: [{ name: "with", type: "ids", doc: "the reference: a picture, a sheet or a group", required: true }, { ...ids, doc: "the drawing: these items" }, { ...sheet, doc: "or a sheet" }, AREA, { name: "show", type: "choice", doc: "grid: numbers for each place, lighter or darker and how far in colour; side (default): the drawing at the left and the reference at the right, as high as each other; difference: red where they differ, the reference fitted to the drawing's box", choices: ["side", "difference", "grid"] }, { name: "cells", type: "number", doc: "with grid: how many places each way (default 8)", min: 2, max: 24 }, { name: "maxWidth", type: "number", doc: "px (default 1600)", min: 64, max: PICTURE_MAX }],
      exec: async (o) => {
        if (!str(o, "sheet") && !Array.isArray(o["ids"]) && o["area"] === undefined) return fail("Name the drawing: ids, a sheet or an area.");
        const a = lookedAt(c(), o), b = pictureTarget(c(), commands.expandIds(o["with"] as string[])), max = num(o, "maxWidth") ?? 1600;
        if (typeof a === "string") return fail(a);
        if (!b) return fail("The reference is not on this canvas, or is hidden.");
        const shape = Math.round((b.ratio / a.ratio) * 1000) / 1000, shapes = Math.abs(shape - 1) > 0.02 ? { note: `Their shapes differ: the reference is ${shape} times as wide for its height as the drawing.` } : {};
        const out = document.createElement("canvas");
        if (o["show"] === "grid") {
          // (both on white, each place the mean of what is in it: how much lighter or darker the drawing is there, and how far its colour is)
          const n = Math.round(num(o, "cells") ?? 8), px = 12, side = n * px, [p, q] = [await pixels(a, side, side, "white"), await pixels(b, side, side, "white")];
          const mean = (d: Uint8ClampedArray, i: number, j: number): [number, number, number] => { const s = [0, 0, 0]; for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) for (let k = 0; k < 3; k++) s[k]! += d[((j * px + y) * side + i * px + x) * 4 + k]!; return s.map((v) => v / (px * px)) as [number, number, number]; };
          const grid = Array.from({ length: n }, (_, j) => Array.from({ length: n }, (_, i) => { const u = mean(p, i, j), v = mean(q, i, j), light = (c: number[]): number => (0.3 * c[0]! + 0.59 * c[1]! + 0.11 * c[2]!) / 2.55; return { light: Math.round(light(u) - light(v)), colour: Math.round(Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]) / 4.42), want: hex(...v) }; }));
          return { ok: true, value: { light: grid.map((r) => r.map((x) => x.light)), colour: grid.map((r) => r.map((x) => x.colour)), reference: grid.map((r) => r.map((x) => x.want)) }, note: "Row by row from the top. light: how much lighter the drawing is there (below 0: darker), colour: how far apart, 0 to 100; reference: its colour there." };
        }
        if (o["show"] === "difference") {
          const k = Math.min(max, 1000, PICTURE_MAX * a.ratio), w = Math.max(GRID, Math.round(k)), height = Math.max(GRID, Math.round(w / a.ratio));
          const d = differenceOf(await pixels(a, w, height, "white"), await pixels(b, w, height, "white"), w, height);
          out.width = w, out.height = height;
          out.getContext("2d")!.putImageData(new ImageData(d.picture, w, height), 0, 0);
          const image = await pictureValue(out, false), at = boxOf(c(), o, a), box = at?.box ?? [0, 0, w, height];
          const r = (v: number): number => Math.round(v * 10) / 10;
          return image ? { ok: true, value: { image, width: w, height, differs: d.differs, ...(at ? { sheet: at.on } : {}), most: d.places.slice(0, 5).filter((p) => p.differs > 1).map((p) => ({ area: [r(box[0]! + (p.col * box[2]!) / GRID), r(box[1]! + (p.row * box[3]!) / GRID), r(box[2]! / GRID), r(box[3]! / GRID)], differs: p.differs })) }, note: `differs: 0 the same, 100 black against white. most: where, in px of the ${at ? "sheet named here, for area in read.image" : "picture"}.${shapes.note ? ` ${shapes.note}` : ""}` } : fail("The picture could not be made.");
        }
        const gap = 12, height = Math.max(1, Math.min(PICTURE_MAX, Math.round((max - gap) / (a.ratio + b.ratio)))), wa = Math.max(1, Math.round(height * a.ratio)), wb = Math.max(1, Math.round(height * b.ratio));
        out.width = wa + gap + wb, out.height = height;
        const g = out.getContext("2d")!;
        g.fillStyle = "#808080";
        g.fillRect(0, 0, out.width, height);
        g.drawImage(await h.picture(a, wa, height, "white"), 0, 0); // (one after the other: a picture may be drawn on a canvas used again)
        g.drawImage(await h.picture(b, wb, height, "white"), wa + gap, 0);
        const image = await pictureValue(out, false);
        return image ? { ok: true, value: { image, width: out.width, height, drawing: [0, 0, wa, height], reference: [wa + gap, 0, wb, height], items: plural(a.ids.size, "item") }, ...shapes } : fail("The picture could not be made.");
      },
    },
  ];
}

/** Where a picture's part of the canvas is, in px of a sheet at 100%: the one asked for, else the one all the items are on, else the canvas; with which. */
function boxOf(c: Drawing, o: Options, t: ExportTarget): { on: string; box: readonly [number, number, number, number] } | null {
  const up = new Set((Array.isArray(o["ids"]) ? (o["ids"] as string[]) : []).map((id) => c.doc.get(id)?.parent)), one = up.size === 1 ? [...up][0] : undefined;
  const on = str(o, "sheet") ?? one ?? CANVAS, v = sheetView(c, on);
  if (!v || t.frame !== v.camera.f) return null;
  return c.view.through(v.camera, () => { const a = worldToScreen(c.view.camera, c.view.viewport, t.min), b = worldToScreen(c.view.camera, c.view.viewport, t.max); return { on, box: [a.x, a.y, b.x - a.x, b.y - a.y] as const }; });
}
