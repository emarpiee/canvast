import type { Command, OptionSpec, Options, Result } from "../commands/types";
import { REASON } from "../commands/types";
import { parseHex, rgbToOklch } from "../colour-picker/colour";
import { extractPalette } from "../assets/extract-palette";
import { type Adjust, cleanAdjust } from "../doc/adjust";
import { isContainer, withDescendants } from "../doc/containers";
import { normalizeUnit } from "../doc/edit-ops";
import { type CanvasObject, homeObject, newObjectId, type ObjectId, type PathObject } from "../doc/model";
import { joinedOutline } from "../doc/outline-stroke";
import { ellipseSubs, mapSubs, rectSubs, type SubPath } from "../doc/path";
import { plural } from "../doc/plural";
import { strokeToSubs } from "../doc/stroker";
import type { DrawHost } from "./draw-commands";
import { SHEET } from "./draw-words";
import { boxIn, CANVAS, type Drawing, pictureTarget, sheetView } from "./draw-items";
import { screenToWorld } from "../core/camera";
import { jpegWithDpi, pdfOf, pdfPageOf } from "./export-files";
import { partsOf } from "./reshape";

/** Finishing a drawing (ADR 0205): one light for all of it, a line's width along it, a page for the printer, and a film of how it is built up. */
const fail = (error: string): Result => ({ ok: false, error });
const num = (o: Options, k: string): number | undefined => (typeof o[k] === "number" ? (o[k] as number) : undefined);
const LIGHT = "Light", DARK = "Light: the dark";
const blobOf = (c: HTMLCanvasElement, type: string, q?: number): Promise<Blob | null> => new Promise((r) => c.toBlob(r, type, q));

/** A path from px of the view or sheet in use. */
function pxPath(c: Drawing, sub: readonly SubPath[], look: Partial<PathObject>, z: number): PathObject {
  const cam = c.view.camera, f = 2 ** cam.zf;
  return homeObject(normalizeUnit({ id: newObjectId(), kind: "path", frame: c.view.frame, anchor: screenToWorld(cam, c.view.viewport, { x: 0, y: 0 }), unit: -cam.zi, z, opacity: 1, attachmentTargetId: null, fill: null, stroke: null, width: Number.MIN_VALUE, ...look, sub: mapSubs(sub, (x, y) => [x / f, y / f]) } as PathObject), c.doc.space) as PathObject;
}

/** The most colour print can hold (OKLCH chroma, coated paper, about), by hue: past it a colour comes out duller. */
const INK: ReadonlyArray<readonly [hue: number, chroma: number]> = [[0, 0.19], [30, 0.2], [60, 0.17], [100, 0.18], [145, 0.15], [200, 0.12], [260, 0.15], [300, 0.15], [340, 0.2], [360, 0.19]];
export function pastPrint(hex: string): boolean {
  const c = parseHex(hex.slice(0, 7)), o = c && rgbToOklch(c);
  if (!o) return false;
  const i = Math.max(1, INK.findIndex(([h]) => h >= o.h)), [h0, c0] = INK[i - 1]!, [h1, c1] = INK[i]!;
  return o.C > (c0 + ((c1 - c0) * (o.h - h0)) / (h1 - h0)) * 1.1;
}

export function finishCommands(h: DrawHost, placed: (o: Options, fn: (c: Drawing, sheet: ObjectId | undefined) => Result) => Result): Command[] {
  const why = (): string | null => (h.onCanvas() ? (h.readOnly() ? REASON.readOnly : null) : REASON.notOnCanvas), base = { unlisted: true, why } as const;
  const sheetOf: OptionSpec = { name: "sheet", type: "id", doc: "the sheet", required: true };
  let blinking: { stop(): void } | null = null;
  return [
    {
      ...base, id: "light.set", risk: "edit", group: "Draw", title: "Light the drawing", hint: "One lamp, with matching shadows", words: "lighting shade shadow glow lamp sun relight",
      options: [{ name: "at", type: "json", doc: "where the light is: [x, y] in px of the sheet (no sheet: of the view). Left out: where the light set before has been moved to" }, { name: "ids", type: "ids", doc: "what it shades: each gets a shadow away from it and is darker on its far side (default: nothing, only the glow)" }, { name: "color", type: "colour", doc: "the light's, #rrggbb (default #ffe2a8)" }, { name: "strength", type: "number", doc: "0 to 100 (default 50)", min: 0, max: 100 },
        { name: "reach", type: "number", doc: "how far it shines, px (default 400)", min: 1, max: 100000 }, { name: "dark", type: "number", doc: "how dark the rest of the sheet gets, 0 (default) to 100; with a sheet", min: 0, max: 100 }, SHEET],
      exec: (o) => placed(o, (c, sheet) => {
        const { doc, editor } = c, up = sheet === CANVAS ? undefined : sheet, old = [...doc.all()].filter((x) => (x.name === LIGHT || x.name === DARK) && x.parent === up && x.kind === "path"), lamp = old.find((x) => x.name === LIGHT), was = lamp && boxIn(c, lamp);
        const at = (o["at"] ?? (was && [(was.minX + was.maxX) / 2, (was.minY + was.maxY) / 2])) as number[] | undefined;
        if (!at) return fail("Say where it is: at.");
        if (!(Array.isArray(at) && at.length === 2 && at.every((v) => typeof v === "number" && Number.isFinite(v)))) return fail("at is [x, y].");
        if (editor.blockEdit()) return fail("The canvas cannot be changed now.");
        const [x, y] = at as [number, number], k = (num(o, "strength") ?? 50) / 100, reach = num(o, "reach") ?? (was ? (was.maxX - was.minX) / 2 : 400), hex = ((o["color"] as string | undefined) ?? "#ffe2a8").slice(0, 7).toLowerCase(), a = (v: number): string => Math.round(255 * v).toString(16).padStart(2, "0"), dark = (num(o, "dark") ?? 0) / 100, on = up ? { parent: up } : {}, z = doc.topZ();
        const put: CanvasObject[] = [];
        for (const t of withDescendants(doc.all(), (o["ids"] as string[] | undefined) ?? []).map((id) => doc.get(id))) {
          if (!t || t.locked || old.includes(t) || (isContainer(t) && !t.container.one)) continue;
          const b = boxIn(c, t);
          if (!b) continue;
          const dx = (b.minX + b.maxX) / 2 - x, dy = (b.minY + b.maxY) / 2 - y, far = Math.hypot(dx, dy) || 1, ux = dx / far, uy = dy / far, near = Math.max(0, 1 - far / (reach * 2.5));
          // (a shadow longer and softer the farther the light is, and fainter; the far side of the thing darker)
          const long = Math.min(180, 25 + (far / reach) * 60), lit = cleanAdjust({ ...(t.adjust ?? {}), dropX: Math.round(ux * long), dropY: Math.round(uy * long), dropBlur: Math.round(30 + (far / reach) * 60), dropOpacity: Math.round((20 + 45 * near) * k), dropColor: "#100c1c", innerX: Math.round(-ux * 60), innerY: Math.round(-uy * 60), innerBlur: 90, innerOpacity: Math.round(60 * k), innerColor: "#140f26" } as Adjust);
          put.push({ ...t, ...(lit ? { adjust: lit } : {}) } as CanvasObject);
        }
        const size = up ? sheetView(c, up) : null;
        if (dark && size) put.push({ ...pxPath(c, rectSubs(0, 0, size.width, size.height), { fill: { type: "radial", cx: x / size.width, cy: y / size.height, r: Math.min(2, (reach * 1.4) / Math.max(size.width, size.height)), stops: [{ o: 0, c: "#ffffff" }, { o: 1, c: "#1b1a33" }] } as PathObject["fill"], name: DARK, blend: "multiply" }, z + 1), ...on, opacity: Math.max(0.01, dark) });
        put.push({ ...pxPath(c, ellipseSubs(x - reach, y - reach, reach * 2, reach * 2), { fill: { type: "radial", cx: 0.5, cy: 0.5, r: 0.5, stops: [{ o: 0, c: `${hex}${a(0.75 * k)}` }, { o: 0.35, c: `${hex}${a(0.32 * k)}` }, { o: 1, c: `${hex}00` }] } as PathObject["fill"], name: LIGHT, blend: "plus-lighter" }, z + 2), ...on });
        doc.commit(doc.transaction("Light the drawing", put, old.map((q) => q.id)));
        editor.changed();
        return { ok: true, made: put.filter((q) => q.name === LIGHT || q.name === DARK).map((q) => q.id), changed: put.filter((q) => q.name !== LIGHT && q.name !== DARK).map((q) => q.id), note: "Move the item named Light and run it again without at: the shadows follow." };
      }),
    },
    {
      ...base, id: "path.setWidths", risk: "edit", group: "Path", title: "Set line widths", hint: "Wider and thinner along it", words: "variable width points thick thin taper pressure profile",
      options: [{ name: "ids", type: "ids", doc: "lines: paths with an outline, or pen strokes; each becomes the shape of its line", required: true }, { name: "widths", type: "json", doc: "px along it, even: [2, 12, 4], or at places, 0 its start and 1 its end: [[0, 2], [0.3, 12], [1, 4]]", required: true }, SHEET],
      exec: (o) => placed(o, (c) => {
        const raw = o["widths"], list = Array.isArray(raw) && raw.length > 1 && raw.length <= 200 ? raw.map((w, i): [number, number] | null => (typeof w === "number" ? [i / (raw.length - 1), w] : Array.isArray(w) && w.length === 2 && w.every((v) => typeof v === "number") ? [w[0] as number, w[1] as number] : null)) : null;
        if (!list || !list.every((w): w is [number, number] => !!w && w[0] >= 0 && w[0] <= 1 && w[1] >= 0 && w[1] <= 10000)) return fail("widths is [px, px, …] or [[place 0 to 1, px], …], 2 or more.");
        const p = partsOf(c, o["ids"] as string[]), most = Math.max(...list.map((w) => w[1]));
        if (typeof p === "string") return fail(p);
        if (!(most > 0)) return fail("Every width is 0.");
        if (c.editor.blockEdit()) return fail("The canvas cannot be changed now.");
        const at = [...list].sort((a, b) => a[0] - b[0]), profile = (u: number): number => { const i = Math.max(1, at.findIndex((w) => w[0] >= u)), n = at.findIndex((w) => w[0] >= u); if (n < 0) return at.at(-1)![1] / most; if (n === 0) return at[0]![1] / most; const [u0, w0] = at[i - 1]!, [u1, w1] = at[i]!, t = (u - u0) / (u1 - u0 || 1), s = t * t * (3 - 2 * t); return (w0 + (w1 - w0) * s) / most; };
        const put = p.list.flatMap(({ x, px, sub }): CanvasObject[] => {
          const ink = x.kind === "stroke" ? x.color : (x as PathObject).stroke;
          if (!ink) return [];
          const shape = joinedOutline(strokeToSubs(sub, { width: most, join: "round", cap: "round", miterLimit: 4, profile }), most);
          if (!shape.length) return [];
          const { id, z, opacity, parent, groups, groupNames, name, blend, frame, unit, anchor } = x;
          return [homeObject(normalizeUnit({ id, z, opacity, unit, anchor, attachmentTargetId: x.attachmentTargetId, kind: "path", ...(frame ? { frame } : {}), ...(parent !== undefined ? { parent } : {}), ...(groups ? { groups } : {}), ...(groupNames ? { groupNames } : {}), ...(name ? { name } : {}), ...(blend ? { blend } : {}), sub: mapSubs(shape, px.back), fill: ink, stroke: null, width: Number.MIN_VALUE } as PathObject), c.doc.space)];
        });
        if (!put.length) return fail("None of those is a line with a colour.");
        c.doc.commit(c.doc.transaction("Set line widths", put));
        c.editor.changed();
        return { ok: true, changed: put.map((x) => x.id), note: "Each line is now the shape of it: its colour is its fill." };
      }),
    },
    {
      ...base, id: "export.print", risk: "confirm", group: "Export", title: "Export for print", hint: "A PDF in mm, with bleed and marks", words: "pdf printer bleed crop marks trim cmyk mm a4 dpi", files: () => true,
      options: [sheetOf, { name: "width", type: "number", doc: "its width on paper, in mm (default 210)", min: 5, max: 5000 }, { name: "dpi", type: "number", doc: "default 300", min: 36, max: 1200 }, { name: "bleed", type: "number", doc: "mm past each edge (default 3)", min: 0, max: 50 }, { name: "marks", type: "boolean", doc: "crop marks at the corners (default true)" }, { name: "name", type: "text", doc: "the file's name" }],
      exec: async (o) => {
        const c = h.canvas(), s = c.doc.get(String(o["sheet"])), t = isContainer(s) ? pictureTarget(c, [s.id]) : null;
        if (!t) return fail("sheet is a sheet on this canvas that is not hidden.");
        const mmW = num(o, "width") ?? 210, mmH = mmW / t.ratio, dpi = num(o, "dpi") ?? 300, bleed = num(o, "bleed") ?? 3, marks = o["marks"] !== false, edge = bleed + (marks ? 7 : 0), px = Math.min(dpi / 25.4, 9000 / Math.max(mmW, mmH)), w = Math.round(mmW * px), height = Math.round(mmH * px), B = Math.round(bleed * px), E = Math.round(edge * px);
        const from = await h.picture(t, w, height, "white"), page = document.createElement("canvas");
        page.width = w + 2 * E, page.height = height + 2 * E;
        const g = page.getContext("2d");
        if (!g) return fail("That page is too large to make: a lower dpi.");
        g.fillStyle = "#ffffff", g.fillRect(0, 0, page.width, page.height);
        // (the bleed is the picture's own edge mirrored past it: nothing white shows when the paper is cut a little off)
        g.save(), g.beginPath(), g.rect(E - B, E - B, w + 2 * B, height + 2 * B), g.clip();
        for (const [sx, dx] of [[1, 0], [-1, 0], [-1, 2 * w]] as const) for (const [sy, dy] of [[1, 0], [-1, 0], [-1, 2 * height]] as const) g.setTransform(sx, 0, 0, sy, E + dx, E + dy), g.drawImage(from, 0, 0);
        g.restore(), g.setTransform(1, 0, 0, 1, 0, 0), g.drawImage(from, E, E);
        if (marks) {
          g.strokeStyle = "#000000", g.lineWidth = Math.max(1, 0.1 * px), g.beginPath();
          const gap = (bleed + 1) * px, len = 5 * px;
          for (const x of [E, E + w]) for (const [y, way] of [[E, -1], [E + height, 1]] as const) g.moveTo(x, y + way * gap), g.lineTo(x, y + way * (gap + len));
          for (const y of [E, E + height]) for (const [x, way] of [[E, -1], [E + w, 1]] as const) g.moveTo(x + way * gap, y), g.lineTo(x + way * (gap + len), y);
          g.stroke();
        }
        const jpeg = await blobOf(page, "image/jpeg", 0.95), real = Math.round(px * 25.4), pt = 72 / 25.4;
        if (!jpeg) return fail("That page is too large to make: a lower dpi.");
        const pdf = await pdfOf([pdfPageOf(page, (mmW + 2 * edge) * pt, (mmH + 2 * edge) * pt, new Uint8Array(await (await jpegWithDpi(jpeg, real)).arrayBuffer()))]), name = (typeof o["name"] === "string" && o["name"].trim()) || s!.name || "Print";
        const main = extractPalette(from.getContext("2d")!.getImageData(0, 0, w, height).data, 16), past = main.filter(pastPrint), kept = await h.keepFile(new File([pdf], `${name}.pdf`, { type: "application/pdf" }));
        return "error" in kept ? fail(kept.error) : { ok: true, value: { file: kept.hash, mm: { width: mmW, height: Math.round(mmH * 10) / 10, bleed }, dpi: real, ...(past.length ? { duller: past } : {}) }, note: `In the library${past.length ? `. ${plural(past.length, "main colour")} will print duller than on the screen (duller: an estimate for coated paper)` : ""}. The PDF is in RGB: the printer turns it into its own inks.${real < dpi ? ` At ${real} dpi: more would be too large a page.` : ""}` };
      },
    },
    {
      ...base, id: "export.film", risk: "confirm", group: "Export", title: "Film a drawing", hint: "How a sheet is built up, as a video", words: "timelapse step by step process video webm animation replay speedpaint", files: () => true,
      options: [sheetOf, { name: "seconds", type: "number", doc: "how long (default 12)", min: 2, max: 60 }, { name: "width", type: "number", doc: "px (default 1280)", min: 100, max: 1920 }, { name: "name", type: "text", doc: "the file's name" }],
      exec: async (o) => {
        const c = h.canvas(), s = c.doc.get(String(o["sheet"])), t = isContainer(s) ? pictureTarget(c, [s.id]) : null, kind = typeof MediaRecorder === "undefined" ? undefined : ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((k) => MediaRecorder.isTypeSupported(k));
        if (!t || !s) return fail("sheet is a sheet on this canvas that is not hidden.");
        if (!kind) return fail("This browser cannot record a video.");
        const w = Math.round((num(o, "width") ?? 1280) / 2) * 2, height = Math.round(w / t.ratio / 2) * 2, seconds = num(o, "seconds") ?? 12, page = document.createElement("canvas");
        page.width = w, page.height = height;
        const g = page.getContext("2d")!, order = c.doc.ordered().filter((x) => t.ids.has(x.id) && x.id !== s.id && !x.hidden), frames = Math.max(1, Math.min(order.length, Math.round((seconds - 2) * 12)));
        g.fillStyle = "#ffffff", g.fillRect(0, 0, w, height);
        g.drawImage(await h.picture({ ...t, ids: new Set([s.id]) }, w, height, "transparent"), 0, 0);
        const stream = page.captureStream(30), film = new MediaRecorder(stream, { mimeType: kind, videoBitsPerSecond: 8_000_000 }), parts: Blob[] = [], done = new Promise<void>((r) => (film.onstop = () => r()));
        film.ondataavailable = (e) => void (e.data.size && parts.push(e.data));
        film.start();
        const rest = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms)), each = ((seconds - 2) * 1000) / frames;
        // (what comes next is laid over what is there: a thing is drawn once, however long the film; the last picture is the sheet itself)
        for (let i = 0; i < frames; i++) {
          const from = performance.now(), part = order.slice(Math.floor((i * order.length) / frames), Math.floor(((i + 1) * order.length) / frames));
          g.drawImage(await h.picture({ ...t, ids: new Set(part.map((x) => x.id)) }, w, height, "transparent"), 0, 0);
          await rest(Math.max(0, each - (performance.now() - from)));
        }
        g.drawImage(await h.picture(t, w, height, "white"), 0, 0);
        await rest(2000);
        film.stop();
        await done;
        const name = (typeof o["name"] === "string" && o["name"].trim()) || `${s.name ?? "Sheet"} film`, kept = await h.keepFile(new File([new Blob(parts, { type: "video/webm" })], `${name}.webm`, { type: "video/webm" }));
        return "error" in kept ? fail(kept.error) : { ok: true, value: { file: kept.hash, steps: frames, items: order.length }, note: "In the library. The steps follow the layers, from the back to the front." };
      },
    },
    {
      ...base, id: "view.blink", risk: "read", why: () => (h.onCanvas() ? null : REASON.notOnCanvas), group: "View", title: "Blink an item", hint: "Seen and not seen, to compare; again: off", words: "compare reference toggle flicker onion overlay fade",
      options: [{ name: "ids", type: "ids", doc: "what comes and goes, such as the reference over a drawing (left out: stop)" }, { name: "every", type: "number", doc: "milliseconds (default 600)", min: 200, max: 5000 }],
      exec: (o) => {
        blinking?.stop();
        const { editor, doc } = h.canvas(), ids = withDescendants(doc.all(), (o["ids"] as string[] | undefined) ?? []);
        if (!ids.length) return { ok: true };
        let off = false, n = 0;
        const mine = { kind: "replace" as const, ids, objs: new Map<string, CanvasObject>(ids.flatMap((id) => { const x = doc.get(id); return x ? [[id, { ...x, hidden: true } as CanvasObject] as const] : []; })) };
        const timer = setInterval(() => {
          // (a drag, or anything else that is shown, ends it; and nothing blinks on for ever)
          if ((off && editor.preview !== mine) || (!off && editor.preview.kind !== "none") || ++n > 200) return blinking?.stop();
          editor.preview = (off = !off) ? mine : { kind: "none" };
          editor.changed();
        }, num(o, "every") ?? 600);
        blinking = { stop: () => { clearInterval(timer); if (editor.preview === mine) (editor.preview = { kind: "none" }), editor.changed(); blinking = null; } };
        return { ok: true, note: "It stops when it is run again without ids, or when something is dragged." };
      },
    },
  ];
}
