/**
 * The Edit menu's cut, copy and paste, as the original's: with a selection, the picked layers' selected pixels (their soft edge kept, or
 * made "sharp" so that the piece laid back over its place leaves no seam), cut from the layers as one step; with none, the layers
 * themselves. Copy merged takes what shows. A paste puts the layers back where they were (in the middle when that is off the painting,
 * or under the pointer), drops the selection, and a picture from another program comes in as a new layer in the middle.
 */
import { type Canvas, type LayerMeta, type Painting, type StrokeStyle, ctxOf, makeCanvas, newId, gco, type BlendMode } from "./engine";
import { clipLayers, editable, nextName, type Done, type LayerClip } from "./ops";
import { maskRings } from "./gradient";
import { exactBounds, qRound } from "./resample";
import { devOfCanvas } from "./image-ops";

const no = (error: string): Done => ({ ok: false, error });

/** What is cut or copied: the layers (each picture the size of the painting it came from, where it was) and what they show together. */
export interface PixelClip extends LayerClip {
  /** What the layers show together, the painting's size. */
  merged: Canvas;
  /** Where that has anything (null: nothing). */
  box: { x: number; y: number; w: number; h: number } | null;
}

/** A picture's alpha times the selection's (the original's mask), or made sharp: a' = s·a / (1 − a + s·a). */
function trim(c: Canvas, sel: Canvas, sharp: boolean): void {
  const x = ctxOf(c), img = x.getImageData(0, 0, c.width, c.height), d = img.data, m = ctxOf(sel).getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < d.length; i += 4) {
    const s = m[i]!;
    if (!sharp) d[i] = Math.round((d[i]! * s) / 255);
    else {
      const a = d[i]! / 255, sf = s / 255;
      d[i] = a <= 0 ? 0 : Math.round(((sf * a) / (1 - a + sf * a)) * 255);
    }
  }
  x.putImageData(img, 0, 0);
}

const boxOf = (c: Canvas): PixelClip["box"] => exactBounds(devOfCanvas(c));

/**
 * Cut or Copy (sharp or not). With a selection: the layers picked (a mask only when picked itself), each trimmed to the selection; a cut
 * clears the selection in them, as one step ("Cut"). Without one: null (the layers themselves are cut or copied, as Cut Layer does).
 */
export function cutCopyPixels(p: Painting, ids: readonly string[], o: { cut: boolean; sharp: boolean }): { clip: PixelClip; done: Done } | null {
  const sel = p.selection;
  if (!sel) return null;
  // (a mask picked gives its pixels, its greys, as a layer of its own, as the original's copy of a mask)
  const picked = ids.map((id) => p.find(id)?.node).filter((n): n is LayerMeta => !!n);
  const maskNodes = picked.filter((n) => n.kind === "mask" && p.canvases.has(n.id));
  const base = clipLayers(p, ids) ?? (maskNodes.length ? { nodes: [], pics: new Map<string, Canvas>() } : null);
  if (!base) return { clip: { nodes: [], pics: new Map(), merged: makeCanvas(p.width, p.height), box: null }, done: no("Pick a layer to cut or copy from.") };
  const masks = new Set(maskNodes.map((n) => n.id)), fromMasks: Canvas[] = [];
  for (const m of maskNodes) {
    const n: LayerMeta = { id: newId("l"), name: m.name, kind: "paint", visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal", tiles: new Map() };
    const c = makeCanvas(p.width, p.height);
    ctxOf(c).drawImage(p.canvases.get(m.id)!, 0, 0);
    base.pics.set(n.id, c);
    base.nodes.push(n);
    fromMasks.push(c);
  }
  const walk = (n: LayerMeta, f: (m: LayerMeta) => void): void => (f(n), n.masks?.forEach((m) => walk(m, f)), n.children?.forEach((m) => walk(m, f)));
  for (const n of base.nodes) walk(n, (m) => void (m.kind !== "mask" && base.pics.has(m.id) && trim(base.pics.get(m.id)!, sel, o.sharp)));
  const keep = new Set<string>();
  for (const n of base.nodes) walk(n, (m) => keep.add(m.id));
  const merged = p.composeOnly((n) => keep.has(n.id) || ids.includes(n.id));
  for (const c of fromMasks) ctxOf(merged).drawImage(c, 0, 0);
  trim(merged, sel, false);
  const clip: PixelClip = { ...base, merged, box: boxOf(merged) };
  if (!o.cut) return { clip, done: { ok: true, what: "Copy" } };
  // the cut: the selected pixels cleared in each picked layer that can be painted (masks only when picked)
  const targets: string[] = [];
  for (const id of ids) {
    const f = p.find(id);
    if (!f) continue;
    walk(f.node, (m) => void (p.canvases.has(m.id) && !m.locked && (m.kind !== "mask" || masks.has(m.id)) && targets.push(m.id)));
  }
  p.change("Cut", () => {
    for (const id of new Set(targets)) {
      const x = ctxOf(p.canvases.get(id)!);
      x.globalCompositeOperation = "destination-out";
      x.drawImage(sel, 0, 0);
      x.globalCompositeOperation = "source-over";
      p.touched(id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
    }
  });
  return { clip, done: { ok: true, what: "Cut" } };
}

/** Copy merged: what shows (within the selection, when there is one), as one layer named "Projection". */
export function copyMerged(p: Painting): PixelClip {
  const merged = makeCanvas(p.width, p.height);
  ctxOf(merged).drawImage(p.comp, 0, 0);
  if (p.selection) trim(merged, p.selection, false);
  const node: LayerMeta = { id: newId("l"), name: "Projection", kind: "paint", visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal", tiles: new Map() };
  return { nodes: [node], pics: new Map([[node.id, merged]]), merged, box: boxOf(merged) };
}

/** A clip of the whole layers (no selection), with what they show. */
export function layersClip(p: Painting, base: LayerClip, ids: readonly string[]): PixelClip {
  const keep = new Set<string>();
  const walk = (n: LayerMeta): void => (keep.add(n.id), n.children?.forEach(walk));
  for (const id of ids) {
    const f = p.find(id);
    if (f) walk(f.node);
  }
  const merged = p.composeOnly((n) => keep.has(n.id));
  return { ...base, merged, box: boxOf(merged) };
}

/** QRect's centre (whole pixels, rounded down as Qt's). */
const qCentre = (b: { x: number; y: number; w: number; h: number }): [number, number] => [Math.trunc((2 * b.x + b.w - 1) / 2), Math.trunc((2 * b.y + b.h - 1) / 2)];

/** Where layers pasted go: where they were; in the middle when that is off the painting; centred on the pointer for Paste at Cursor. */
export function pasteOffset(p: Painting, box: PixelClip["box"], cursor: readonly [number, number] | null): { dx: number; dy: number } {
  if (!box) return { dx: 0, dy: 0 };
  const off = box.x >= p.width || box.y >= p.height || box.x + box.w <= 0 || box.y + box.h <= 0;
  const at = cursor ?? (off ? qCentre({ x: 0, y: 0, w: p.width, h: p.height }) : null);
  if (!at) return { dx: 0, dy: 0 };
  return { dx: qRound(at[0] - (box.x + box.w / 2)), dy: qRound(at[1] - (box.y + box.h / 2)) };
}

/**
 * A picture from another program as a new paint layer above the active one, named as a new layer with "(pasted)": in the middle of the
 * painting, or centred on the pointer. The selection goes; one step ("Add Layer").
 */
export function pastePicture(p: Painting, pic: CanvasImageSource & { width: number; height: number }, cursor: readonly [number, number] | null, pasted = true): Done {
  const w = pic.width, h = pic.height;
  if (!(w > 0 && h > 0)) return no("The clipboard's picture is empty.");
  let x: number, y: number;
  if (cursor) (x = qRound(cursor[0] - w / 2)), (y = qRound(cursor[1] - h / 2));
  else {
    const [cx, cy] = qCentre({ x: 0, y: 0, w: p.width, h: p.height }), [px, py] = qCentre({ x: 0, y: 0, w, h });
    (x = cx - px), (y = cy - py);
  }
  const id = p.change("Add Layer", () => {
    let f = p.find(p.active);
    if (f?.node.kind === "mask" && f.parent) f = p.find(f.parent.id);
    const list = f ? f.list : p.nodes, index = f ? f.index + 1 : p.nodes.length;
    const tmp: LayerMeta[] = [];
    const n = p.addPaintNode(`${nextName(p, "Layer")}${pasted ? " (pasted)" : ""}`, tmp);
    list.splice(index, 0, n);
    // (all of it kept, what is outside the painting too, as the original's pasted layer)
    const whole = makeCanvas(w, h);
    ctxOf(whole).drawImage(pic, 0, 0);
    p.placeWhole(n.id, whole, x, y);
    if (p.selection) (p.selection = null), p.keepSelection();
    p.active = n.id;
    return n.id;
  });
  return { ok: true, id };
}

/** The clip as one picture of its own size (for the system clipboard and Paste into New Image), or null when it shows nothing. */
export function clipPicture(clip: PixelClip): Canvas | null {
  const b = clip.box;
  if (!b) return null;
  const c = makeCanvas(b.w, b.h);
  ctxOf(c).drawImage(clip.merged, -b.x, -b.y);
  return c;
}

/**
 * Fill the selection (the whole layer without one) with a colour, as the original's Fill with Foreground or Background Color: at full
 * opacity, or at the brush's for the Fill Special rows, with the brush's blending mode, painting only where the layer has paint when its
 * alpha is locked. One step ("Flood Fill Layer").
 */
export function fillSelection(p: Painting, id: string, colour: string | CanvasPattern, opacity: number, blend: BlendMode): Done {
  const why = editable(p, id);
  if (why) return no(why);
  const c = p.canvases.get(id)!, n = p.find(id)!.node;
  p.change("Flood Fill Layer", () => {
    const t = makeCanvas(p.width, p.height), tx = ctxOf(t);
    if (p.selection) {
      tx.drawImage(p.selection, 0, 0);
      tx.globalCompositeOperation = "source-in";
    }
    tx.fillStyle = colour;
    tx.fillRect(0, 0, p.width, p.height);
    const x = ctxOf(c), before = n.alphaLock ? makeCanvas(p.width, p.height) : null;
    if (before) ctxOf(before).drawImage(c, 0, 0);
    x.save();
    x.globalAlpha = opacity;
    x.globalCompositeOperation = n.alphaLock && blend === "normal" ? "source-atop" : gco(blend);
    x.drawImage(t, 0, 0);
    x.restore();
    // (an alpha lock keeps where the layer had paint)
    if (before && blend !== "normal") {
      x.save();
      x.globalCompositeOperation = "destination-in";
      x.drawImage(before, 0, 0);
      x.restore();
    }
    p.touched(id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
  });
  return { ok: true };
}

/**
 * Stroke Selection, as the original's: the selection's edge painted on the active layer, past the selection (it does not clip this), as
 * one step ("Draw Polyline"): with the current brush in the line's colour, or as a solid line of a width with round joins over an optional
 * fill of its inside, at the brush's opacity and blending mode.
 */
export function strokeSelection(p: Painting, o: { brush: StrokeStyle | null; width: number; colour: string; fill: string | null; opacity: number; blend: BlendMode }): Done {
  const sel = p.selectionAlpha();
  if (!sel) return no("Nothing is selected.");
  const id = p.active, why = editable(p, id);
  if (why) return no(why);
  const rings = maskRings(sel, p.width, p.height);
  if (!rings.length) return no("Nothing is selected.");
  const path = new Path2D();
  for (const r of rings) {
    path.moveTo(r[0]![0], r[0]![1]);
    for (const q of r.slice(1)) path.lineTo(q[0], q[1]);
    path.closePath();
  }
  const lay = (draw: (x: CanvasRenderingContext2D) => void): void => {
    const c = makeCanvas(p.width, p.height), x = ctxOf(c), to = ctxOf(p.canvases.get(id)!);
    draw(x);
    to.globalAlpha = o.opacity;
    to.globalCompositeOperation = p.find(id)!.node.alphaLock ? "source-atop" : gco(o.blend);
    to.drawImage(c, 0, 0);
    to.globalAlpha = 1;
    to.globalCompositeOperation = "source-over";
  };
  let err: string | null = null;
  p.change(
    "Draw Polyline",
    () => {
      const keep = p.selection;
      p.selection = null;
      try {
        if (o.brush)
          for (const r of rings) {
            const st = p.begin({ ...o.brush, colour: o.colour });
            if (typeof st === "string") {
              err = st;
              break;
            }
            st.add([...r, r[0]!].map((q) => [q[0], q[1], 1] as [number, number, number]));
            st.end();
          }
        else {
          if (o.fill) lay((x) => ((x.fillStyle = o.fill!), x.fill(path, "evenodd")));
          lay((x) => ((x.strokeStyle = o.colour), (x.lineWidth = o.width), (x.lineJoin = "round"), x.stroke(path)));
          p.touched(id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
        }
      } finally {
        p.selection = keep;
      }
    },
    o.brush ? rings.length : 0,
  );
  return err ? no(err) : { ok: true };
}
