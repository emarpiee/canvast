/**
 * The Assistant tool as the original's: a click starts an assistant of the kind chosen in Tool Options and each further click places its
 * next handle (the pointer carries the one being placed; Esc drops it); a handle dragged moves (with a key held: at 15° steps from its
 * partner); each assistant's editor beside it moves it, turns its snapping off and on, locks it, duplicates it or deletes it, and is
 * dragged by its grip. Handles, adding and removing are undone; the rest is kept as set, as the original's.
 */
import type { PaintingAction } from "./actions";
import type { Painting } from "./engine";
import {
  EDITOR_BUTTONS,
  ELLIPSE_KINDS,
  cloneLayout,
  drawAssistant,
  editorAt,
  effectiveColour,
  followPerspective,
  followTwoPoint,
  followVanishing,
  handlesOf,
  kindName,
  LOCAL_KINDS,
  keepLength,
  newAssistId,
  niceAngle,
  perspectiveCorners,
  placed,
  twoPointFrame,
  twoPointSetUp,
  twoPointSnap,
  vanishingSides,
  writeAssistants,
  SHARED_DEFAULTS,
  type AssistItem,
  type AssistantKind,
  type AssistShared,
  type DrawView,
  type EditorButton,
  type Placed,
  type Pt,
} from "./assistants";

export interface AssistToolCtx {
  painting(): Painting | null;
  /** Client px to the painting's px, and the painting's px to the stage's. */
  toPainting(cx: number, cy: number): Pt;
  toStage(p: Pt): Pt;
  zoom(): number;
  /** The layer over the painting the editors go in. */
  layer: HTMLElement;
  kind(): AssistantKind;
  local(): boolean;
  buttons(): Readonly<Record<EditorButton, boolean>>;
  run(action: PaintingAction, options?: Record<string, unknown>): void;
  icon(name: string): string;
  redraw(): void;
  /** The assistant picked changed (Tool Options show its values). */
  picked(): void;
}

/** The original's sizes: a handle 17 px across, picked within 9 px; another handle within 7 px is marked as the one it would join. */
const HANDLE = 17, PICK = 9, JOIN = 7;

export function createAssistantTool(c: AssistToolCtx) {
  /** The assistant being made: its kind, whether it is limited to an area, its handles so far (the last follows the pointer); a
   *  perspective drawn out of another's side: the points it shares (null: its own), and where the pointer was. */
  let making: { id: string; kind: AssistantKind; local: boolean; pts: Pt[]; reuse?: Array<number | null>; spawn?: Pt } | null = null;
  let selected: string | null = null;
  /** A handle being dragged (a point's index), where it was, where the drag snaps from, the handle it would join. */
  let drag: { index: number; prev: Pt; from: Pt; join: number | null; radius?: number; adjust?: Pt | null } | null = null;
  /** An assistant being moved by its Move button: from where, how far so far. */
  let moving: { id: string; start: Pt; done: Pt; dup: boolean; moved: boolean } | null = null;
  /** An editor being dragged by its grip (or by its background), and where the pointer was. */
  let editorDrag: { id: string; at: Pt; dup: boolean; moved: boolean } | null = null;
  let hover: number | null = null;
  let editing = false;

  const shared = (p: Painting, id: string): AssistShared => p.assistShared.get(id) ?? SHARED_DEFAULTS;
  const list = (p: Painting): Placed[] => p.assists.list.map((a) => placed(p.assists, a, shared(p, a.id)));
  const near = (p: Painting, q: Pt, max: number, skip?: number): number | null => {
    // (the nearest handle of an unlocked assistant within `max` screen px)
    const s = c.toStage(q);
    let best: number | null = null, bd = max * max;
    for (const a of p.assists.list) {
      if (shared(p, a.id).locked) continue;
      for (const i of [...a.h, ...a.side]) {
        if (i === skip) continue;
        const v = c.toStage(p.assists.points[i]!), d = (v[0] - s[0]) ** 2 + (v[1] - s[1]) ** 2;
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
    }
    return best;
  };
  const owner = (p: Painting, i: number): AssistItem | undefined => {
    // (the one drawn last, on top, as the original's)
    for (let k = p.assists.list.length - 1; k >= 0; k--) {
      const a = p.assists.list[k]!;
      if (!shared(p, a.id).locked && (a.h.includes(i) || a.side.includes(i))) return a;
    }
    return undefined;
  };
  const pick = (id: string | null): void => {
    selected = id;
    c.picked();
  };
  /** The assistants as they are now kept by the command, with this title as their undo step. */
  const commit = (p: Painting, title: string): void => c.run("assistants", { assistants: writeAssistants(p.assists, p.assistShared), title });

  /** The new assistant added, as the original's: its side handles for a vanishing point. */
  function add(p: Painting): void {
    const m = making!;
    making = null;
    const l = cloneLayout(p.assists);
    const h = m.pts.map((q, i) => m.reuse?.[i] ?? l.points.push([q[0], q[1]]) - 1);
    const item: AssistItem = { id: m.id, kind: m.kind, h, side: [] };
    if (m.kind === "vanishingPoint") {
      const s = vanishingSides(m.pts[0]!), b = l.points.length;
      l.points.push(...s);
      item.side = s.map((_, i) => b + i);
    }
    if (m.kind === "twoPoint") {
      // (handles on top of each other spread over a third of the view's width either side)
      const r = c.layer.getBoundingClientRect(), span = c.toPainting(r.right, r.top)[0];
      const hs = h.slice(0, 3).map((i) => l.points[i]!), sides = twoPointSetUp(hs, span);
      hs.forEach((q, k) => (l.points[h[k]!] = q));
      item.side = sides.map((q) => l.points.push(q) - 1);
    }
    if (m.kind === "perspective") {
      item.side = [0, 1, 2, 3].map(() => l.points.push([0, 0]) - 1);
      followPerspective(l, item);
    }
    l.list.push(item);
    const sh = new Map(p.assistShared);
    // (a perspective's grid: 8 lines each way to start with, as the original's)
    sh.set(m.id, { ...SHARED_DEFAULTS, local: m.local, ...(m.kind === "perspective" ? { subdivisions: 8 } : {}) });
    c.run("assistants", { assistants: writeAssistants(l, sh), title: "Add Assistant" });
    pick(m.id);
  }

  function press(e: PointerEvent): void {
    const p = c.painting();
    if (!p) return;
    const q = c.toPainting(e.clientX, e.clientY);
    if (making) {
      if (!snapNew(e, q)) making.pts[making.pts.length - 1] = q;
      if (making.pts.length >= handlesOf(making.kind, making.local)) add(p);
      else making.pts.push([q[0], q[1]]);
      return c.redraw();
    }
    const h = near(p, q, PICK);
    if (h !== null) {
      const a = owner(p, h)!;
      // (it comes to the top and is the one picked)
      p.assists.list.splice(p.assists.list.indexOf(a), 1);
      p.assists.list.push(a);
      pick(a.id);
      const pt = p.assists.points[h]!;
      // (where a key held snaps it from: a ruler's other end, a vanishing point's editor)
      let from: Pt = [pt[0], pt[1]];
      let radius: number | undefined;
      if (ELLIPSE_KINDS.includes(a.kind) && a.h.length > 2) {
        // (an end of its axis from the other end; its third point round the editor at the distance it is from the first)
        if (h === a.h[0]) from = [...p.assists.points[a.h[1]!]!] as Pt;
        else if (h === a.h[1]) from = [...p.assists.points[a.h[0]!]!] as Pt;
        else if (h === a.h[2]) {
          from = editorAt(placed(p.assists, a, shared(p, a.id)));
          const h0 = p.assists.points[a.h[0]!]!;
          radius = Math.hypot(h0[0] - from[0], h0[1] - from[1]);
        }
      } else if ((a.kind === "ruler" || a.kind === "infiniteRuler" || a.kind === "parallelRuler" || a.kind === "spline" || a.kind === "curvilinear") && a.h.length > 1) {
        const k = a.h.indexOf(h);
        const other = k === 0 ? a.h[1] : k === 1 ? a.h[0] : k === 2 ? a.h[0] : k === 3 ? a.h[1] : undefined;
        if (other !== undefined) from = [...p.assists.points[other]!] as Pt;
      } else if (a.kind === "perspective" && a.h.length === 4) {
        const corners = a.h.map((i) => p.assists.points[i]!), [tl, tr, bl, br] = perspectiveCorners(corners).map((k) => a.h[k]!) as [number, number, number, number];
        const side = a.side.indexOf(h);
        if (side >= 0) {
          // (a side's middle drawn out: a new perspective sharing that side's corners, its other two copies of them that follow the
          // pointer, as the original's)
          const P = p.assists.points, at = (i: number): Pt => [P[i]![0], P[i]![1]];
          const [order, reuse] =
            side === 1 ? [[at(tl), at(tl), at(bl), at(bl)], [tl, null, null, bl]]
            : side === 0 ? [[at(tr), at(tr), at(br), at(br)], [tr, null, null, br]]
            : side === 3 ? [[at(tl), at(tr), at(tr), at(tl)], [null, null, tr, tl]]
            : [[at(bl), at(br), at(br), at(bl)], [bl, br, null, null]];
          making = { id: newAssistId(), kind: "perspective", local: false, pts: order as Pt[], reuse: reuse as Array<number | null>, spawn: [q[0], q[1]] };
          return c.redraw();
        }
        // (a corner from its neighbour along the top or the bottom)
        const other = h === tl ? tr : h === tr ? tl : h === bl ? br : bl;
        from = [...p.assists.points[other]!] as Pt;
      } else if (a.kind === "twoPoint" && a.h.length > 2) {
        // (a vanishing point with its centre outside them: from its mirror across the centre, as the original's; otherwise its own place)
        const [p1, p2, p3] = a.h.slice(0, 3).map((i) => p.assists.points[i]!) as [Pt, Pt, Pt], f = twoPointFrame(p1, p2, p3);
        if (f.to(p1)[0] * f.to(p2)[0] > 0 && (h === a.h[0] || h === a.h[1])) from = f.from([-f.to(h === a.h[0] ? p1 : p2)[0], f.to(p1)[1]]);
      } else if (a.kind === "vanishingPoint" && h === a.h[0]) from = editorAt(placed(p.assists, a, shared(p, a.id)));
      // (a side handle: from the point itself, the original's own start being whatever was dragged before)
      else if (a.kind === "vanishingPoint" && a.side.includes(h)) from = [...p.assists.points[a.h[0]!]!] as Pt;
      drag = { index: h, prev: [pt[0], pt[1]], from, join: null, ...(radius !== undefined ? { radius } : {}) };
      return c.redraw();
    }
    // a new assistant of the kind chosen, its first handle here (and its next following the pointer)
    const kind = c.kind(), local = c.local() && LOCAL_KINDS.includes(kind);
    making = { id: newAssistId(), kind, local, pts: [[q[0], q[1]]] };
    if (handlesOf(kind, local) <= 1) add(p);
    else making.pts.push([q[0], q[1]]);
    c.redraw();
  }
  /** With a key held, a new assistant's second handle at 15° steps from its first, as the original's. */
  function snapNew(e: PointerEvent | MouseEvent, q: Pt): boolean {
    if (!making || !(e.shiftKey || e.ctrlKey || e.altKey || e.metaKey)) return false;
    const n = making.pts.length;
    if (n === 2) {
      making.pts[1] = niceAngle(q, making.pts[0]!);
      return true;
    }
    if (making.kind === "perspective") {
      // (its third corner at 15° steps from its second, its fourth from its third)
      making.pts[n - 1] = niceAngle(q, making.pts[n - 2]!);
      return true;
    }
    if (making.kind === "spline") {
      // (its handles at 15° steps from the end each belongs to)
      making.pts[n - 1] = niceAngle(q, making.pts[n === 3 ? 0 : 1]!);
      return true;
    }
    if (ELLIPSE_KINDS.includes(making.kind)) {
      // (its third point at the distance the axis' ends are from its middle)
      const [a, b] = [making.pts[0]!, making.pts[1]!], c: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], r = Math.hypot(a[0] - c[0], a[1] - c[1]);
      const d: Pt = [q[0] - c[0], q[1] - c[1]], l = Math.hypot(d[0], d[1]) || 1;
      making.pts[n - 1] = [c[0] + (d[0] / l) * r, c[1] + (d[1] / l) * r];
      return true;
    }
    return false;
  }
  function move(e: PointerEvent): boolean {
    const p = c.painting();
    if (!p) return false;
    const q = c.toPainting(e.clientX, e.clientY);
    if (making?.spawn) {
      // (the new perspective's own two corners follow the pointer)
      const d: Pt = [q[0] - making.spawn[0], q[1] - making.spawn[1]];
      making.pts.forEach((pt, i) => {
        if (making!.reuse?.[i] !== null) return;
        pt[0] += d[0];
        pt[1] += d[1];
      });
      making.spawn = q;
      c.redraw();
      return true;
    }
    if (drag) {
      const keyed = e.shiftKey || e.ctrlKey || e.altKey || e.metaKey;
      const radial = (): Pt => {
        const d: Pt = [q[0] - drag!.from[0], q[1] - drag!.from[1]], l = Math.hypot(d[0], d[1]) || 1;
        return [drag!.from[0] + (d[0] / l) * drag!.radius!, drag!.from[1] + (d[1] / l) * drag!.radius!];
      };
      const pt = p.assists.points[drag.index]!, was: Pt = [pt[0], pt[1]];
      const two = keyed && !(e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) ? p.assists.list.find((a) => a.id === selected && a.kind === "twoPoint" && a.h.length >= 3 && a.h[2] !== drag!.index) : undefined;
      if (two) {
        // (a 2 point perspective's handle with Ctrl, Ctrl+Shift or Alt: its other vanishing point moves to keep its shape)
        const P = p.assists.points, oi = drag.index === two.h[0] ? two.h[1]! : two.h[0]!;
        const mode = e.ctrlKey && e.shiftKey ? "ratio" : e.ctrlKey && !e.altKey ? "distortion" : e.altKey && !e.ctrlKey && !e.shiftKey ? "horizon" : null;
        const r = twoPointSnap(q, P[oi]!, P[two.h[2]!]!, drag.adjust ?? drag.from, drag.from, mode);
        if (Number.isFinite(r.drag[0]) && Number.isFinite(r.drag[1])) {
          [pt[0], pt[1]] = r.drag;
          P[oi]![0] = r.opp[0];
          P[oi]![1] = r.opp[1];
          drag.adjust = r.prev;
        }
      } else {
        const at = keyed ? (drag.radius !== undefined ? radial() : niceAngle(q, drag.from)) : q;
        pt[0] = at[0];
        pt[1] = at[1];
      }
      // (Shift: no joining; otherwise the handle within 7 px it would join is marked, as the original's, though handles do not join)
      drag.join = e.shiftKey ? null : near(p, q, JOIN, drag.index);
      for (const a of p.assists.list) {
        if (!a.h.includes(drag.index) && !a.side.includes(drag.index)) continue;
        followVanishing(p.assists, a, drag.index);
        followPerspective(p.assists, a);
        followTwoPoint(p.assists, a, drag.index);
        keepLength(p.assists, a, shared(p, a.id), drag.index, was);
      }
      drag.prev = was;
      c.redraw();
      return true;
    }
    if (moving) {
      const a = p.assists.list.find((x) => x.id === moving!.id);
      if (!a) return true;
      let d: Pt = [q[0] - moving.start[0], q[1] - moving.start[1]];
      // (Shift: along 45° steps)
      if (e.shiftKey) d = niceAngle(d, [0, 0], Math.PI / 4);
      const step: Pt = [d[0] - moving.done[0], d[1] - moving.done[1]];
      for (const i of new Set([...a.h, ...a.side])) {
        p.assists.points[i]![0] += step[0];
        p.assists.points[i]![1] += step[1];
      }
      moving.done = d;
      moving.moved ||= step[0] !== 0 || step[1] !== 0;
      c.redraw();
      return true;
    }
    if (editorDrag) {
      const sh = p.assistShared.get(editorDrag.id);
      if (sh) {
        sh.offset = [sh.offset[0] + q[0] - editorDrag.at[0], sh.offset[1] + q[1] - editorDrag.at[1]];
        editorDrag.moved = true;
      }
      editorDrag.at = q;
      c.redraw();
      return true;
    }
    return false;
  }
  /** The pointer over the painting, no button held: it carries the new assistant's handle, and marks the handle under it. */
  function hoverAt(e: PointerEvent): void {
    const p = c.painting();
    if (!p) return;
    const q = c.toPainting(e.clientX, e.clientY);
    if (making) {
      if (making.spawn) return;
      if (!snapNew(e, q)) making.pts[making.pts.length - 1] = q;
    } else hover = near(p, q, PICK);
    c.redraw();
  }
  function up(): boolean {
    const p = c.painting();
    if (!p) return false;
    if (making?.spawn) {
      add(p);
      return true;
    }
    if (drag) {
      drag = null;
      commit(p, "Edit Assistants");
      return true;
    }
    if (moving) {
      const m = moving;
      moving = null;
      // (a duplicate only clicked: its editor set off 20 px, so it shows apart from the one it copies)
      if (m.dup && !m.moved) {
        const sh = p.assistShared.get(m.id);
        if (sh) c.run("assistantOptions", { id: m.id, offset: [sh.offset[0] + 20 / c.zoom(), sh.offset[1] + 20 / c.zoom()] });
      }
      commit(p, "Edit Assistants");
      return true;
    }
    if (editorDrag) {
      const d = editorDrag;
      editorDrag = null;
      const sh = p.assistShared.get(d.id);
      if (sh) c.run("assistantOptions", { id: d.id, offset: d.dup && !d.moved ? [sh.offset[0] + 20 / c.zoom(), sh.offset[1] + 20 / c.zoom()] : sh.offset });
      return true;
    }
    return false;
  }
  function escape(): boolean {
    if (!making) return false;
    making = null;
    c.redraw();
    return true;
  }

  /** A press on an editor: its buttons, as the original's; elsewhere on it, a drag of the editor. */
  function editorPress(e: PointerEvent, id: string, btn: EditorButton | "grip"): void {
    const p = c.painting();
    const a = p?.assists.list.find((x) => x.id === id);
    if (!p || !a) return;
    const sh = shared(p, id), q = c.toPainting(e.clientX, e.clientY);
    p.assists.list.splice(p.assists.list.indexOf(a), 1);
    p.assists.list.push(a);
    pick(id);
    if (btn === "move") {
      if (!sh.locked) moving = { id, start: q, done: [0, 0], dup: false, moved: false };
    } else if (btn === "snap") c.run("assistantOptions", { id, snap: !sh.snap });
    else if (btn === "lock") c.run("assistantOptions", { id, locked: !sh.locked });
    else if (btn === "delete") {
      if (sh.locked) return;
      const l = cloneLayout(p.assists);
      l.list = l.list.filter((x) => x.id !== id);
      pick(null);
      c.run("assistants", { assistants: writeAssistants(l, p.assistShared), title: "Remove Assistant" });
    } else if (btn === "duplicate") {
      // (a copy with its own handles and its values, picked; dragged at once unless the copied one is locked, then only its editor)
      const l = cloneLayout(p.assists), base = l.points.length, ids = [...new Set([...a.h, ...a.side])], map = new Map(ids.map((i, k) => [i, base + k]));
      l.points.push(...ids.map((i): Pt => [...p.assists.points[i]!] as Pt));
      const copy: AssistItem = { id: newAssistId(), kind: a.kind, h: a.h.map((i) => map.get(i)!), side: a.side.map((i) => map.get(i)!) };
      l.list.push(copy);
      const shs = new Map(p.assistShared);
      shs.set(copy.id, { ...sh, offset: [...sh.offset] as Pt });
      c.run("assistants", { assistants: writeAssistants(l, shs), title: "Add Assistant" });
      pick(copy.id);
      if (sh.locked) editorDrag = { id: copy.id, at: q, dup: true, moved: false };
      else moving = { id: copy.id, start: q, done: [0, 0], dup: true, moved: false };
    } else editorDrag = { id, at: q, dup: false, moved: false };
    c.redraw();
  }

  // view-state: (an editor's buttons and grip: the press starts what it does, the drag follows until let go)
  c.layer.addEventListener("pointerdown", (e) => {
    const t = e.target as HTMLElement, ed = t.closest<HTMLElement>("[data-assist-editor]");
    if (!ed || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    c.layer.setPointerCapture(e.pointerId);
    const b = t.closest<HTMLElement>("[data-assist-btn]");
    editorPress(e, ed.dataset["assistEditor"]!, (b?.dataset["assistBtn"] as EditorButton | undefined) ?? "grip");
  });
  // view-state: (the drag of an editor, or of the assistant its Move button moves)
  c.layer.addEventListener("pointermove", (e) => {
    if (moving || editorDrag) move(e);
  });
  // commands: painting.assistants, painting.assistantOptions (an editor's drag let go)
  c.layer.addEventListener("pointerup", () => void up());

  /** The editors, one by each assistant, as the original's (Move, Snapping, Lock, Duplicate, Delete, three to a row, a grip at the side). */
  function placeEditors(): void {
    const p = c.painting(), show = editing && !!p, btns = c.buttons(), on = EDITOR_BUTTONS.filter(([b]) => btns[b]);
    c.layer.hidden = !show || !on.length;
    if (!show || !on.length || !p) return void c.layer.replaceChildren();
    const have = new Map([...c.layer.querySelectorAll<HTMLElement>("[data-assist-editor]")].map((el) => [el.dataset["assistEditor"]!, el]));
    const keep = new Set<string>();
    const w = c.layer.clientWidth, h = c.layer.clientHeight;
    for (const pa of list(p)) {
      if (pa.pts.length < handlesOf(pa.item.kind, pa.sh.local)) continue;
      const id = pa.item.id, sh = pa.sh;
      keep.add(id);
      const label = (b: EditorButton): string => (b === "move" ? "Move" : b === "snap" ? (sh.snap ? "Snapping on" : "Snapping off") : b === "lock" ? (sh.locked ? "Locked" : "Unlocked") : b === "duplicate" ? "Duplicate" : "Delete");
      const icon = (b: EditorButton): string => c.icon(b === "move" ? "move" : b === "snap" ? (sh.snap ? "eye" : "eyeOff") : b === "lock" ? (sh.locked ? "lock" : "lockOpen") : b === "duplicate" ? "copyPlus" : "trash");
      const html = `<div class="pt-assist-btns">${on.map(([b]) => `<button type="button" class="pt-btn" data-assist-btn="${b}"${b === "snap" || b === "lock" ? ` aria-pressed="${b === "snap" ? sh.snap : sh.locked}"` : ""} aria-label="${label(b)}" title="${label(b)}">${icon(b)}</button>`).join("")}</div><span class="pt-assist-grip" aria-hidden="true">${c.icon("gripVertical")}</span>`;
      let el = have.get(id);
      if (!el) {
        el = document.createElement("div");
        el.className = "pt-assist";
        el.dataset["assistEditor"] = id;
        el.setAttribute("role", "toolbar");
        c.layer.append(el);
      }
      el.setAttribute("aria-label", `${kindName(pa.item.kind)} editor`);
      if (el.dataset["html"] !== html) {
        el.innerHTML = html;
        el.dataset["html"] = html;
      }
      el.toggleAttribute("data-selected", id === selected);
      // (at its place on the view, kept inside it with 16 px to spare, as the original's; 10 px off the point)
      const s = c.toStage(editorAt(pa)), ew = el.offsetWidth, eh = el.offsetHeight;
      const x = Math.max(0, Math.min(w - (ew + 16), s[0])) + 10, y = Math.max(0, Math.min(h - (eh + 16), s[1])) + 10;
      el.style.left = `${Math.round(x)}px`;
      el.style.top = `${Math.round(y)}px`;
      el.style.zIndex = String(p.assists.list.findIndex((x) => x.id === id) + 1);
    }
    for (const [id, el] of have) if (!keep.has(id)) el.remove();
  }

  /** The handles, the new assistant and the handle being dragged or under the pointer, view px, as the original's. */
  function draw(x: CanvasRenderingContext2D, v: DrawView): void {
    const p = c.painting();
    if (!p || !editing) return;
    const dot = (q: Pt, colour: string, alpha: number): void => {
      const s = c.toStage(q);
      x.save();
      x.globalAlpha = alpha;
      x.fillStyle = colour;
      x.beginPath();
      x.ellipse(s[0], s[1], HANDLE / 2, HANDLE / 2, 0, 0, Math.PI * 2);
      x.fill();
      x.restore();
    };
    const hex = (c8: string): [string, number] => [c8.slice(0, 7), parseInt(c8.slice(7, 9), 16) / 255];
    for (const pa of list(p)) {
      const [col, a] = hex(effectiveColour(pa, p.assistColour));
      for (const q of [...pa.pts, ...pa.side]) dot(q, col, a);
    }
    if (making) {
      const pa: Placed = { item: { id: making.id, kind: making.kind, h: [], side: [] }, pts: making.pts, side: [], sh: { ...SHARED_DEFAULTS, local: making.local } };
      drawAssistant(x, pa, { ...v, editing: true, assistantVisible: true, previewVisible: false });
      const [col, a] = hex(effectiveColour(pa, p.assistColour));
      for (const q of making.pts) dot(q, col, (80 / 255) * a);
    }
    // (the handle dragged, the one it would join and the one under the pointer: a ring 4 px wide)
    for (const i of [drag?.index, drag?.join, drag ? null : hover]) {
      if (i === null || i === undefined || !p.assists.points[i]) continue;
      const a = owner(p, i) ?? p.assists.list.find((x) => x.h.includes(i) || x.side.includes(i));
      if (!a) continue;
      const [col, al] = hex(effectiveColour(placed(p.assists, a, shared(p, a.id)), p.assistColour)), s = c.toStage(p.assists.points[i]!);
      x.save();
      x.globalAlpha = (80 / 255) * al;
      x.strokeStyle = col;
      x.lineWidth = 4;
      x.beginPath();
      x.ellipse(s[0], s[1], HANDLE / 2, HANDLE / 2, 0, 0, Math.PI * 2);
      x.stroke();
      x.restore();
    }
  }

  return {
    press,
    move,
    hover: hoverAt,
    up,
    escape,
    draw,
    placeEditors,
    /** The tool came into use or went out of it (its handles and editors show only while it is in use). */
    setEditing(on: boolean): void {
      if (on === editing) return;
      editing = on;
      if (!on) {
        making = null;
        drag = null;
        moving = null;
        editorDrag = null;
        hover = null;
        selected = null;
      }
      placeEditors();
    },
    get editing(): boolean {
      return editing;
    },
    get busy(): boolean {
      return !!(drag || moving || editorDrag || making?.spawn);
    },
    get making(): boolean {
      return !!making;
    },
    selected(): string | null {
      return selected;
    },
    pick,
    /** The editor's place, painting px (for the tests and the state). */
    editorOf(p: Painting, id: string): Pt | null {
      const a = p.assists.list.find((x) => x.id === id);
      return a ? editorAt(placed(p.assists, a, shared(p, id))) : null;
    },
  };
}
