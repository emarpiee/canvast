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
  cloneLayout,
  drawAssistant,
  editorAt,
  effectiveColour,
  followVanishing,
  handlesOf,
  keepLength,
  newAssistId,
  niceAngle,
  placed,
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
  /** The assistant being made: its kind, whether it is limited to an area, its handles so far (the last follows the pointer). */
  let making: { id: string; kind: AssistantKind; local: boolean; pts: Pt[] } | null = null;
  let selected: string | null = null;
  /** A handle being dragged (a point's index), where it was, where the drag snaps from, the handle it would join. */
  let drag: { index: number; prev: Pt; from: Pt; join: number | null } | null = null;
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
    const l = cloneLayout(p.assists), base = l.points.length;
    l.points.push(...m.pts.map((q): Pt => [q[0], q[1]]));
    const item: AssistItem = { id: m.id, kind: m.kind, h: m.pts.map((_, i) => base + i), side: [] };
    if (m.kind === "vanishingPoint") {
      const s = vanishingSides(m.pts[0]!), b = l.points.length;
      l.points.push(...s);
      item.side = s.map((_, i) => b + i);
    }
    l.list.push(item);
    const sh = new Map(p.assistShared);
    sh.set(m.id, { ...SHARED_DEFAULTS, local: m.local });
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
      if ((a.kind === "ruler" || a.kind === "infiniteRuler" || a.kind === "parallelRuler") && a.h.length > 1) {
        const k = a.h.indexOf(h);
        const other = k === 0 ? a.h[1] : k === 1 ? a.h[0] : k === 2 ? a.h[0] : k === 3 ? a.h[1] : undefined;
        if (other !== undefined) from = [...p.assists.points[other]!] as Pt;
      } else if (a.kind === "vanishingPoint" && h === a.h[0]) from = editorAt(placed(p.assists, a, shared(p, a.id)));
      // (a side handle: from the point itself, the original's own start being whatever was dragged before)
      else if (a.kind === "vanishingPoint" && a.side.includes(h)) from = [...p.assists.points[a.h[0]!]!] as Pt;
      drag = { index: h, prev: [pt[0], pt[1]], from, join: null };
      return c.redraw();
    }
    // a new assistant of the kind chosen, its first handle here (and its next following the pointer)
    const kind = c.kind(), local = c.local() && (kind === "vanishingPoint" || kind === "parallelRuler");
    making = { id: newAssistId(), kind, local, pts: [[q[0], q[1]]] };
    if (handlesOf(kind, local) <= 1) add(p);
    else making.pts.push([q[0], q[1]]);
    c.redraw();
  }
  /** With a key held, a new assistant's second handle at 15° steps from its first, as the original's. */
  function snapNew(e: PointerEvent | MouseEvent, q: Pt): boolean {
    if (!making || !(e.shiftKey || e.ctrlKey || e.altKey || e.metaKey)) return false;
    if (making.pts.length !== 2) return false;
    making.pts[1] = niceAngle(q, making.pts[0]!);
    return true;
  }
  function move(e: PointerEvent): boolean {
    const p = c.painting();
    if (!p) return false;
    const q = c.toPainting(e.clientX, e.clientY);
    if (drag) {
      const keyed = e.shiftKey || e.ctrlKey || e.altKey || e.metaKey;
      const at = keyed ? niceAngle(q, drag.from) : q, pt = p.assists.points[drag.index]!;
      const was: Pt = [pt[0], pt[1]];
      pt[0] = at[0];
      pt[1] = at[1];
      // (Shift: no joining; otherwise the handle within 7 px it would join is marked, as the original's, though handles do not join)
      drag.join = e.shiftKey ? null : near(p, q, JOIN, drag.index);
      for (const a of p.assists.list) {
        if (!a.h.includes(drag.index) && !a.side.includes(drag.index)) continue;
        followVanishing(p.assists, a, drag.index);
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
      if (!snapNew(e, q)) making.pts[making.pts.length - 1] = q;
    } else hover = near(p, q, PICK);
    c.redraw();
  }
  function up(): boolean {
    const p = c.painting();
    if (!p) return false;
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
      el.setAttribute("aria-label", `${pa.item.kind === "vanishingPoint" ? "Vanishing point" : pa.item.kind === "parallelRuler" ? "Parallel ruler" : pa.item.kind === "infiniteRuler" ? "Infinite ruler" : "Ruler"} editor`);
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
      return !!(drag || moving || editorDrag);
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
