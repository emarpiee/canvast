/**
 * The Reference Images tool, as the original's (its shape selection tool on the reference images): a click picks the image under it (Shift
 * adds or takes away, Ctrl the next one under it), a drag elsewhere picks with a rectangle (to the right: those wholly inside; to the
 * left: those it touches); the picked are moved by a drag inside, sized by their handles (Ctrl from the middle, Shift keeping their shape),
 * turned by the round handle above the box or just outside a corner, as everything selected in canvast (Alt or Ctrl in 45° steps; with
 * the right button round the hot point, which Ctrl+click on a handle sets; a double-click on the round handle turns them straight again)
 * and slanted just outside a side's middle. The box, its handles and the tag naming what a handle does are canvast's one look (`RefGizmo`). Arrow keys nudge them; while the tool is in use it takes the painting's Select All, Deselect, Cut, Copy, Paste and Delete for the reference images, and Escape lets a drag or the picked go; the right button's menu transforms and orders.
 */
import type { PaintingAction } from "./actions";
import { pictureCursor } from "./cursor";
import type { Painting } from "./engine";
import type { PaintMenuRow } from "./layers-panel";
import {
  HANDLE_AT,
  IDENTITY,
  boxOf,
  boxPoint,
  cornersOf,
  handleAt,
  moved,
  nudge,
  refAt,
  refsInRect,
  resized,
  rotated,
  sheared,
  type Box,
  type Handle,
  type M,
  type Pt,
  type RefImage,
} from "./ref-images";

/** The painting's actions the tool takes in their place while it is in use (see `takes`). */
const TAKES = {
  selectAll: ["referencePick", { which: "all" }],
  selectNone: ["referencePick", { which: "none" }],
  editCopy: ["referenceClipboard", { act: "copy" }],
  editCut: ["referenceClipboard", { act: "cut" }],
  editPaste: ["referenceAdd", { from: "clipboard" }],
  clear: ["referenceRemove", { which: "selected" }],
  fillBack: ["referenceRemove", { which: "selected" }],
} as const satisfies Record<string, readonly [PaintingAction, Readonly<Record<string, unknown>>]>;

/** A box on the stage: top-left, top-right, bottom-right, bottom-left. */
export type StageQuad = readonly [Pt, Pt, Pt, Pt];
/** canvast's selection box, from the host: one look and one turn handle for every selection in the app. */
export interface RefGizmo {
  /** Where the round turn handle sits for this box (null: too small to turn, it only resizes). */
  turnAt(box: StageQuad): Pt | null;
  /** Whether a press there turns: on the round handle, or just outside a corner beyond its square. */
  inTurn(at: Pt, box: StageQuad, handle: Pt | null): boolean;
  /** An outline (a picked image's own, dashed when several are picked). */
  outline(x: CanvasRenderingContext2D, box: StageQuad, dashed?: boolean): void;
  /** The box: outline, square handles (at `points` when given: a box bent by perspective; else its corners and sides' middles), and the
   *  turn handle on its stem. */
  draw(x: CanvasRenderingContext2D, box: StageQuad, handle: Pt | null, points?: readonly Pt[]): void;
  /** The point a box turns round (a pivot, a hot point): a small ring with a cross, in the box's colours. */
  mark(x: CanvasRenderingContext2D, at: Pt): void;
  /** The keys held while a handle is dragged, read by canvast's one rule (Shift keeps the shape and turns in 15° steps, Alt from the
   *  middle, Ctrl no snapping). */
  keys(e: { shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }): { keepShape: boolean; fromMiddle: boolean; noSnap: boolean; turnStep: number | null };
  /** What a handle does, in a tag beside the pointer. */
  tag(x: CanvasRenderingContext2D, at: Pt, text: string): void;
}

export interface RefToolCtx {
  gizmo: RefGizmo;
  /** A point snapped as a shape's is, to the grid, the guides and the image's bounds and centre (`off`: as it is). */
  snap(q: readonly [number, number], off: boolean): readonly [number, number];
  painting(): Painting | null;
  toPainting(cx: number, cy: number): Pt;
  toStage(p: Pt): Pt;
  zoom(): number;
  run(action: PaintingAction, options?: Record<string, unknown>): void;
  redraw(): void;
  /** The picked images changed (Tool Options show their values). */
  picked(): void;
}

type Drag =
  | { kind: "move"; start: RefImage[]; from: Pt; done: boolean }
  | { kind: "resize"; start: RefImage[]; box: Box; handle: Handle }
  | { kind: "rotate"; start: RefImage[]; selT: M; centre: Pt; from: Pt }
  | { kind: "shear"; start: RefImage[]; selT: M; box: Box; handle: Handle; from: Pt }
  | { kind: "rubber"; a: Pt; b: Pt; last: Pt; add: boolean };

export function createRefTool(c: RefToolCtx) {
  let picked: string[] = [];
  /** The selection's own transform (several picked: level when picked, turned and slanted with them after), as the original's. */
  let selT: M = [...IDENTITY];
  /** The hot point: the handle Ctrl+click set (null: the middle). */
  let hot: Handle | null = null;
  let drag: Drag | null = null;
  let hover: Handle | null = null, hoverInside = false, hoverTurn = false;
  /** Where the pointer was at the last hover (the painting's px). */
  let hoverAt0: Pt = [0, 0];

  const refs = (): RefImage[] => c.painting()?.refImages ?? [];
  const setPicked = (ids: string[]): void => {
    const was = picked;
    picked = ids.filter((id) => refs().some((r) => r.id === id));
    const one = picked.length === 1 ? refs().find((r) => r.id === picked[0]) : undefined;
    // (the same ones picked again, as after an undo step: several keep their selection's turn)
    const same = was.length === picked.length && was.every((id) => picked.includes(id));
    if (one) selT = [...one.m] as M;
    else if (!same) selT = [...IDENTITY];
    c.picked();
  };
  const box = (): Box | null => boxOf(refs(), picked, selT);
  const hotPoint = (b: Box): Pt => boxPoint(b, hot ? HANDLE_AT[hot] : [0.5, 0.5]);
  const onStage = (b: Box): StageQuad => [c.toStage(boxPoint(b, [0, 0])), c.toStage(boxPoint(b, [1, 0])), c.toStage(boxPoint(b, [1, 1])), c.toStage(boxPoint(b, [0, 1]))];
  /** Whether a press at the pointer turns the picked (the round handle, or just outside a corner). */
  const turnsAt = (b: Box, q: Pt): boolean => {
    const box = onStage(b);
    return c.gizmo.inTurn(c.toStage(q), box, c.gizmo.turnAt(box));
  };
  /** The tag beside the pointer: what the handle under it does (null: none). */
  let tagText: string | null = null, tagAt: Pt = [0, 0];
  const commit = (list: RefImage[], title: string): void => c.run("references", { references: list, title });

  function press(e: PointerEvent): void {
    const p = c.painting();
    if (!p) return;
    const q = c.toPainting(e.clientX, e.clientY), b = box();
    const { handle, inside } = b ? handleAt(b, q, c.toStage) : { handle: null, inside: false };
    const shift = e.shiftKey, ctrl = e.ctrlKey || e.metaKey, alt = e.altKey, right = e.button === 2;
    if (ctrl && !right) {
      // (Ctrl on a handle or the middle: that point becomes the hot point)
      let next = hot;
      if (handle) next = handle;
      else if (b) {
        const m = c.toStage(boxPoint(b, [0.5, 0.5])), v = c.toStage(q);
        if ((m[0] - v[0]) ** 2 + (m[1] - v[1]) ** 2 < 100) next = null;
      }
      if (next !== hot) {
        hot = next;
        return c.redraw();
      }
    }
    if (!alt && picked.length && b) {
      if (turnsAt(b, q) && !(handle && inside)) {
        // (turned round the middle; with the right button round the hot point)
        drag = { kind: "rotate", start: refs().map((r) => ({ ...r })), selT, centre: right ? hotPoint(b) : boxPoint(b, [0.5, 0.5]), from: q };
        return;
      }
      if (handle) {
        if (inside && !right) {
          drag = { kind: "resize", start: refs().map((r) => ({ ...r })), box: b, handle };
          return;
        }
        if (!inside && ["top", "right", "bottom", "left"].includes(handle) && !right) {
          drag = { kind: "shear", start: refs().map((r) => ({ ...r })), selT, box: b, handle, from: q };
          return;
        }
      }
      if (!shift && !ctrl && inside && !right) {
        drag = { kind: "move", start: refs().map((r) => ({ ...r })), from: q, done: false };
        return;
      }
    }
    if (right) return;
    const hit = refAt(refs(), q, ctrl ? picked : []);
    if (alt || (!hit && !handle)) {
      if (!shift) setPicked([]);
      drag = { kind: "rubber", a: q, b: q, last: q, add: shift };
      return c.redraw();
    }
    if (!hit) return;
    if (picked.includes(hit.id)) {
      if (shift) setPicked(picked.filter((id) => id !== hit.id));
    } else if (!handle) {
      setPicked(shift ? [...picked, hit.id] : [hit.id]);
      // (a pen's press is not precise: it picks without moving, as the original's)
      if (e.pointerType !== "pen") drag = { kind: "move", start: refs().map((r) => ({ ...r })), from: q, done: false };
    }
    c.redraw();
  }
  function move(e: PointerEvent): boolean {
    const p = c.painting();
    if (!p || !drag) return false;
    const q = c.toPainting(e.clientX, e.clientY), d = drag;
    if (d.kind === "rubber") {
      if (e.ctrlKey || e.metaKey) {
        // (Ctrl moves the rectangle)
        const dx = q[0] - d.last[0], dy = q[1] - d.last[1];
        d.a = [d.a[0] + dx, d.a[1] + dy];
        d.b = [d.b[0] + dx, d.b[1] + dy];
      } else d.b = q;
      d.last = q;
    } else if (d.kind === "move") {
      // (the point dragged snaps as a shape's does; Ctrl: no snapping, canvast's one key rule for a selection box)
      const s = c.snap(q, c.gizmo.keys(e).noSnap);
      p.refImages = moved(d.start, picked, d.from, [s[0], s[1]], e.shiftKey);
      d.done ||= q[0] !== d.from[0] || q[1] !== d.from[1];
    } else if (d.kind === "resize") {
      const s = c.snap(q, c.gizmo.keys(e).noSnap);
      p.refImages = resized(d.start, picked, d.box, d.handle, [s[0], s[1]], c.gizmo.keys(e), 1 / c.zoom());
    }
    else if (d.kind === "rotate") {
      const r = rotated(d.start, picked, d.selT, d.centre, d.from, q, c.gizmo.keys(e).turnStep);
      p.refImages = r.refs;
      selT = r.selT;
    } else {
      const r = sheared(d.start, picked, d.selT, d.box, d.handle, d.from, q);
      if (r) {
        p.refImages = r.refs;
        selT = r.selT;
      }
    }
    if (picked.length === 1) selT = [...(p.refImages.find((r) => r.id === picked[0])?.m ?? selT)] as M;
    c.redraw();
    return true;
  }
  function hoverAt(e: PointerEvent): void {
    const b = box(), q = c.toPainting(e.clientX, e.clientY);
    hoverAt0 = q;
    const got = b ? handleAt(b, q, c.toStage) : { handle: null, inside: false };
    const turning = !!b && picked.length > 0 && turnsAt(b, q) && !(got.handle && got.inside);
    // (what the handle under the pointer does, named beside it as on the canvas)
    const text = turning ? "Rotate" : got.handle && got.inside ? (got.handle === "top" || got.handle === "bottom" ? "Resize height" : got.handle === "left" || got.handle === "right" ? "Resize width" : "Resize") : got.handle ? "Slant" : null;
    const at = c.toStage(q);
    if (got.handle !== hover || got.inside !== hoverInside || turning !== hoverTurn || text !== tagText || (text && (at[0] !== tagAt[0] || at[1] !== tagAt[1]))) {
      hover = got.handle;
      hoverInside = got.inside;
      hoverTurn = turning;
      tagText = text;
      tagAt = at;
      c.redraw();
    }
  }
  /** A double-click: on the round handle (or just outside a corner), the picked turn straight again; true when it was. */
  function double(e: MouseEvent): boolean {
    const b = box();
    if (!b || !picked.length || !turnsAt(b, c.toPainting(e.clientX, e.clientY))) return false;
    c.run("referenceTransform", { act: "straight" });
    return true;
  }
  function up(): boolean {
    const p = c.painting(), d = drag;
    drag = null;
    if (!p || !d) return false;
    if (d.kind === "rubber") {
      const got = refsInRect(p.refImages, d.a, d.b);
      setPicked(d.add ? [...new Set([...picked, ...got])] : got);
      c.redraw();
      return true;
    }
    if (d.kind === "move" && !d.done) return true;
    const list = p.refImages;
    // (the live state back to the press's, so the command's step goes from it to the new one)
    p.refImages = d.start;
    commit(list, d.kind === "move" ? "Move shapes" : d.kind === "resize" ? "Resize" : d.kind === "rotate" ? "Rotate" : "Shear");
    if (picked.length === 1) selT = [...(p.refImages.find((r) => r.id === picked[0])?.m ?? selT)] as M;
    return true;
  }
  /** The arrow keys, as the original's; true when the key was the tool's. */
  function key(e: KeyboardEvent): boolean {
    const p = c.painting();
    if (!p || drag || !picked.length) return false;
    const d = nudge(e.key, e.shiftKey, e.altKey);
    if (!d) return false;
    commit(p.refImages.map((r) => (picked.includes(r.id) ? { ...r, m: [r.m[0], r.m[1], r.m[2], r.m[3], r.m[4] + d[0], r.m[5] + d[1]] as M } : r)), "Move shapes");
    return true;
  }
  /** The painting's own actions that this tool takes while it is in use, as the original hands them to its tool: Select All picks
   *  every reference image, Deselect none, Cut, Copy and Paste work on reference images, Clear (Delete) and Backspace remove the
   *  picked. Found by the action, so a key set in Settings › Shortcuts goes to the tool too. */
  function takes(action: string): [PaintingAction, Record<string, unknown>] | null {
    const all = (TAKES as Record<string, readonly [PaintingAction, Readonly<Record<string, unknown>>] | undefined>)[action];
    return all ? [all[0], { ...all[1] }] : null;
  }
  /** Escape: a drag going on is let go, back where it began (as the original's); else the picked are let go. True when it was the tool's. */
  function escape(): boolean {
    const p = c.painting(), d = drag;
    if (!p) return false;
    if (d) {
      drag = null;
      if (d.kind !== "rubber") p.refImages = d.start;
      if (picked.length === 1) selT = [...(p.refImages.find((r) => r.id === picked[0])?.m ?? selT)] as M;
      c.redraw();
      return true;
    }
    if (!picked.length) return false;
    c.run("referencePick", { which: "none" });
    return true;
  }
  /** The right button's menu, as the original's Reference Image Actions. */
  const menuRows = (): PaintMenuRow[] => {
    const none = picked.length ? undefined : "Pick a reference image first";
    const t = (name: string, icon: string, hint: string, act: string, sep = false): PaintMenuRow => ({ name, icon, hint, sep, ...(none ? { off: none } : {}), does: ["referenceTransform", { act }] });
    const o = (name: string, icon: string, hint: string, act: string, sep = false): PaintMenuRow => ({ name, icon, hint, sep, ...(none ? { off: none } : {}), does: ["referenceOrder", { act }] });
    return [
      {
        name: "Transform",
        icon: "rotate3d",
        hint: "Turn, mirror or reset the picked images",
        sub: [t("Rotate 90° CW", "rotateCwSquare", "Rotate object 90° clockwise", "cw"), t("Rotate 90° CCW", "rotateCcw", "Rotate object 90° counterclockwise", "ccw"), t("Rotate 180°", "rotate3d", "Rotate object 180°", "half"), t("Mirror Horizontally", "flipHorizontal", "Mirror object horizontally", "mirrorX", true), t("Mirror Vertically", "flipVertical", "Mirror object vertically", "mirrorY"), t("Reset Transformations", "resetFlip", "Reset object transformations", "reset", true)],
      },
      { name: "Cut", icon: "clipboardCopy", hint: "The picked image to the clipboard, removed", sep: true, ...(none ? { off: none } : {}), does: ["referenceClipboard", { act: "cut" }] },
      { name: "Copy", icon: "copy", hint: "The picked image to the clipboard", ...(none ? { off: none } : {}), does: ["referenceClipboard", { act: "copy" }] },
      { name: "Paste", icon: "clipboardPaste", hint: "A new reference image from the clipboard", does: ["referenceAdd", { from: "clipboard" }] },
      o("Bring to Front", "bringToFront", "Bring to Front", "front", true),
      o("Raise", "arrowUp", "Raise", "raise"),
      o("Lower", "chevronUp", "Lower", "lower"),
      o("Send to Back", "sendToBack", "Send to Back", "back"),
    ];
  };

  /** The picked images' outlines, the box and its handles (the hot one marked), the rectangle being dragged, the turning point. */
  function draw(x: CanvasRenderingContext2D): void {
    const p = c.painting();
    if (!p) return;
    const poly = (pts: Pt[]): Path2D => {
      const path = new Path2D();
      pts.map((q) => c.toStage(q)).forEach((s, i) => (i ? path.lineTo(s[0], s[1]) : path.moveTo(s[0], s[1])));
      path.closePath();
      return path;
    };
    // (canvast's one selection box: each picked image's outline, then the box with its square handles and its round turn handle)
    const sel = p.refImages.filter((r) => picked.includes(r.id));
    if (sel.length > 1) for (const r of sel) c.gizmo.outline(x, cornersOf(r).map((q) => c.toStage(q)) as unknown as StageQuad, true);
    const b = box();
    if (b) {
      const q = onStage(b);
      c.gizmo.draw(x, q, drag && drag.kind !== "rotate" ? null : c.gizmo.turnAt(q));
      c.gizmo.mark(x, c.toStage(hotPoint(b)));
    }
    if (drag?.kind === "rotate") {
      // (the point it turns round, in red, as the original's)
      const s = c.toStage(drag.centre);
      x.save();
      x.fillStyle = "#ff0000";
      x.beginPath();
      x.arc(s[0], s[1], 4, 0, Math.PI * 2);
      x.fill();
      x.restore();
    }
    if (tagText && (!drag || drag.kind !== "rubber")) c.gizmo.tag(x, drag?.kind === "rotate" ? tagAt : tagAt, tagText);
    if (drag?.kind === "rubber") {
      // (blue: those wholly inside; green: those it touches, as the original's)
      const cover = drag.a[0] < drag.b[0];
      x.save();
      x.fillStyle = cover ? "rgba(8,60,167,0.4)" : "rgba(80,130,8,0.4)";
      x.strokeStyle = cover ? "rgba(8,60,167,0.8)" : "rgba(80,130,8,0.8)";
      x.lineWidth = 1;
      const path = poly([drag.a, [drag.b[0], drag.a[1]], drag.b, [drag.a[0], drag.b[1]]]);
      x.fill(path);
      x.stroke(path);
      x.restore();
    }
  }

  return {
    press,
    move,
    hover: hoverAt,
    double,
    up,
    key,
    takes,
    escape,
    draw,
    menuRows,
    get busy(): boolean {
      return !!drag;
    },
    picked: (): readonly string[] => picked,
    setPicked,
    /** The selection's own transform (several picked), and set after a Transform action turned them. */
    selT: (): M => selT,
    setSelT(t: M): void {
      if (picked.length > 1) selT = [...t] as M;
    },
    /** The tool came into use or went out of it. */
    reset(): void {
      drag = null;
      hover = null;
      hoverTurn = false;
      tagText = null;
    },
    /** The cursor over the box, as the original's vector tool's: sizing on a handle (the arrow turned with the box, in eighths), the move
     *  cursor inside, turning outside a corner (its turn picture, turned with the corner), slanting outside a side (its slant picture,
     *  turned with the side); the arrow elsewhere and while nothing is picked. */
    cursor(): string {
      const b = box();
      if (!b || !picked.length) return "default";
      const turning = hoverTurn && !(hover && hoverInside);
      if (!turning && !hover) return hoverInside ? "move" : "default";
      const S = (f: Pt): Pt => c.toStage(boxPoint(b, f));
      const unit = (v: Pt): Pt => {
        const l = Math.hypot(v[0], v[1]) || 1;
        return [v[0] / l, v[1] / l];
      };
      const sub = (p: Pt, q: Pt): Pt => [p[0] - q[0], p[1] - q[1]];
      const C = S([0.5, 0.5]), TL = S([0, 0]), TR = S([1, 0]), BR = S([1, 1]), BL = S([0, 1]);
      // (turning with no handle under the pointer: the corner nearest it)
      let h: Handle = hover ?? "topLeft";
      if (turning && (!hover || !["topLeft", "topRight", "bottomRight", "bottomLeft"].includes(hover))) {
        const at = c.toStage(hoverAt0), corners: Array<[Handle, Pt]> = [["topLeft", TL], ["topRight", TR], ["bottomRight", BR], ["bottomLeft", BL]];
        h = corners.reduce((best, x) => (Math.hypot(x[1][0] - at[0], x[1][1] - at[1]) < Math.hypot(best[1][0] - at[0], best[1][1] - at[1]) ? x : best))[0];
      }
      const edge = !hoverInside || turning;
      // (the original's rotationOfHandle: the handle's direction on the screen, less its own at rest, in degrees from 0 to 360)
      const corner = (p: Pt, a: Pt, q: Pt): Pt => {
        const u = unit(sub(p, a)), v = unit(sub(p, q));
        return [u[0] + v[0], u[1] + v[1]];
      };
      const mid = (p: Pt, q: Pt): Pt => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const DIR: Record<Handle, [Pt, number]> = {
        top: edge ? [sub(TR, TL), 0] : [sub(mid(TL, TR), C), 270],
        topRight: [corner(TR, TL, BR), 315],
        right: edge ? [sub(BR, TR), 90] : [sub(mid(TR, BR), C), 0],
        bottomRight: [corner(BR, BL, TR), 45],
        bottom: edge ? [sub(BL, BR), 180] : [sub(mid(BL, BR), C), 90],
        bottomLeft: [corner(BL, BR, TL), 135],
        left: edge ? [sub(TL, BL), 270] : [sub(mid(TL, BL), C), 180],
        topLeft: [corner(TL, TR, BL), 225],
      };
      const [d, rest] = DIR[h];
      let ang = (Math.atan2(d[1], d[0]) * 180) / Math.PI - rest;
      if (ang < 0) ang += 360;
      const oct = 8 + Math.trunc(8.5 + ang / 45), base = { top: 0, topRight: 1, right: 2, bottomRight: 3, bottom: 4, bottomLeft: 5, left: 6, topLeft: 7 }[h];
      const i = (base + oct) % 8;
      const isCorner = h === "topLeft" || h === "topRight" || h === "bottomRight" || h === "bottomLeft";
      if (!edge) return ["ns-resize", "nesw-resize", "ew-resize", "nwse-resize"][i % 4]!;
      // (outside a corner: turn; outside a side: slant, as the original's)
      return isCorner ? pictureCursor("cursor_rotate", null, "grab", ((i + 1) % 8) * 45) : pictureCursor("cursor_shear", null, "move", i * 45);
    },
  };
}
