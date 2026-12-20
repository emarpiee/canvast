import { canvasShortcutsActive } from "./shortcut-scope";
import { pressCommand } from "../commands/registry";
import { panBy, screenToWorld, worldToScreen, zoomAt } from "../core/camera";
import { MAX_FRAME_JUMP, depthOf } from "../core/frames";
import type { ScreenPoint } from "../core/camera";
import type { ViewState } from "../app/view-state";

/**
 * Wheel, trackpad, keyboard and pointer pan/pinch navigation. All input is
 * converted to two primitives, anchored zoom and pan, so every device follows
 * the same camera contract. Pointer routing (which tool gets a pointer) lives
 * in tools.ts; it hands navigation pointers to a PanGesture.
 */

/** Log2 zoom levels per pixel of plain wheel delta (100 px notch ≈ ×1.33). */
const WHEEL_ZOOM_PER_PX = 1 / 240;
/** Log2 zoom levels per pixel of ctrl+wheel delta (trackpad pinch). */
const PINCH_ZOOM_PER_PX = 1 / 100;
/**
 * Upper bound on the zoom change from one wheel event. This is a rate limit
 * for page-mode wheel deltas, not a zoom range limit.
 */
const MAX_DZ_PER_EVENT = 2;
export const KEY_ZOOM_STEP = 0.5;
const LINE_HEIGHT_PX = 16;

export function zoomByStep(view: ViewState, dz: number): void {
  view.zoomBy(dz);
}

/**
 * Largest single typed/button zoom jump, in levels. This is not a zoom
 * limit (repeat the jump, or use wheel and keys, to go further): zoom
 * counts are doubles, so beyond 2^50 a jump would no longer be exact
 * (ADR 0014). Depth itself is unbounded.
 */
export const MAX_JUMP_LEVELS = MAX_FRAME_JUMP;

/** Absolute zoom level of the view (a double: exact up to 2^53 levels). */
export function viewLevel(view: ViewState): number {
  const d = depthOf(view.frameCamera);
  return Number(d.levels) + d.frac;
}

/** Zoom to an absolute level, keeping the world point at the viewport centre fixed. */
export function zoomTo(view: ViewState, level: number): void {
  view.zoomBy(level - viewLevel(view));
}

/**
 * Parse a zoom level typed by the user: "3000", "-12.5", "2^3000",
 * "10^900" (decimal magnification), "×2^40"/"x2^40". Returns null if invalid.
 */
export function parseZoomLevel(text: string): number | null {
  const s = text.replace(/\s+/g, "").replace(/^[×x*]/i, "").replace(/−/g, "-");
  const num = "([-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?)";
  let m = new RegExp(`^2\\^${num}$`, "i").exec(s);
  let level: number | null = null;
  if (m) level = Number(m[1]);
  else if ((m = new RegExp(`^10\\^${num}$`, "i").exec(s))) level = Number(m[1]) / Math.log10(2);
  else if ((m = new RegExp(`^${num}$`, "i").exec(s))) level = Number(m[1]);
  return level !== null && Number.isFinite(level) ? level : null;
}

export function goHome(view: ViewState): void {
  view.home();
}

export function attachNavigation(el: HTMLElement, view: ViewState, /** This view is the one in use (several views of canvases): its keys only then. */ active: () => boolean = () => true): () => void {
  const local = (e: { clientX: number; clientY: number }): ScreenPoint => {
    return view.pointOn(el, e);
  };

  /** The wheel's current run of events (none for a moment: over), and whether it began as a pan or a zoom: it stays that (B72). */
  let wheelRun: { kind: "pan" | "zoom"; at: number } | null = null;
  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const kind = e.shiftKey && !e.ctrlKey ? "pan" : "zoom";
    const now = performance.now();
    if (!wheelRun || now - wheelRun.at > WHEEL_RUN_GAP_MS) wheelRun = { kind, at: now };
    wheelRun.at = now;
    // (a pan by a hand, a pen or the middle button never zooms until it is lifted; a run of the wheel keeps to what it began as)
    if (kind !== wheelRun.kind || (kind === "zoom" && panning.size > 0)) return;
    const unit =
      e.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? LINE_HEIGHT_PX
        : e.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? view.viewport.height
          : 1;
    const dx = e.deltaX * unit;
    const dy = e.deltaY * unit;
    if (e.shiftKey && !e.ctrlKey) {
      // Shift+wheel pans; many mice report the vertical wheel as deltaY here.
      view.setCamera(panBy(view.camera, -(dx || dy), dx ? -dy : 0));
      return;
    }
    const rate = e.ctrlKey ? PINCH_ZOOM_PER_PX : WHEEL_ZOOM_PER_PX;
    const dz = Math.max(-MAX_DZ_PER_EVENT, Math.min(MAX_DZ_PER_EVENT, -dy * rate));
    if (dz !== 0) view.zoomBy(dz, local(e));
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (!active() || !canvasShortcutsActive(e)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // (each key runs its command, ADR 0205; Shift goes four times as far)
    const levels = e.shiftKey ? KEY_ZOOM_STEP * 4 : KEY_ZOOM_STEP;
    const far = e.shiftKey;
    const press = (id: string, o: Record<string, unknown> = {}): boolean => pressCommand(id, o, "key");
    switch (e.key) {
      case "+":
      case "=":
        press("view.zoomIn", { levels });
        break;
      case "-":
      case "_":
        press("view.zoomOut", { levels });
        break;
      case "ArrowLeft":
        press("view.panLeft", { far });
        break;
      case "ArrowRight":
        press("view.panRight", { far });
        break;
      case "ArrowUp":
        press("view.panUp", { far });
        break;
      case "ArrowDown":
        press("view.panDown", { far });
        break;
      case "0":
      case "Home":
        press("view.home");
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  // view-state: (the wheel zooms the view about the pointer)
  el.addEventListener("wheel", onWheel, { passive: false });
  // commands: view.zoomIn, view.zoomOut, view.panLeft/Right/Up/Down, view.home (onKeyDown presses them)
  window.addEventListener("keydown", onKeyDown);
  return () => {
    el.removeEventListener("wheel", onWheel);
    window.removeEventListener("keydown", onKeyDown);
  };
}

/** How far the view turns at a time (degrees): by a key, and by two fingers. */
export const TURN_STEP = 15;
/** A pause of the wheel this long ends its run: what comes after may be the other of pan and zoom. */
const WHEEL_RUN_GAP_MS = 250;
/** The pan gestures under way (a pointer down): the wheel does not zoom meanwhile. */
const panning = new Set<PanGesture>();

/**
 * Pan with one pointer, pan + pinch-zoom with two or more fingers. The gesture keeps
 * the centroid of all its pointers under the fingers. A pan with a pen or a mouse only
 * ever pans (B72): a second pointer that comes while it is held (a pen's driver can send
 * one) is followed by no zoom or turn; only fingers on a touch screen pinch.
 */
export class PanGesture {
  private readonly pointers = new Map<number, ScreenPoint>();
  private readonly fingers = new Set<number>();
  private last: { centroid: ScreenPoint; spread: number } | null = null;

  constructor(private readonly view: ViewState) {}

  get size(): number {
    return this.pointers.size;
  }

  has(id: number): boolean {
    return this.pointers.has(id);
  }

  /** `finger`: a touch on a touch screen (only fingers together pinch and turn). */
  add(id: number, p: ScreenPoint, finger = false): void {
    this.from = null;
    if (finger) this.fingers.add(id);
    this.pointers.set(id, p);
    panning.add(this);
    this.last = this.together ? this.measure() : this.measureOne(this.pointers.keys().next().value!);
  }

  /** Whether the pointers move the view together (pinch, turn): fingers only. */
  private get together(): boolean {
    return this.pointers.size >= 2 && [...this.pointers.keys()].every((id) => this.fingers.has(id));
  }

  move(id: number, p: ScreenPoint): void {
    if (!this.pointers.has(id) || !this.last) return;
    // (with a pen or a mouse in it, only the first pointer pans: no other one can make a pinch of it)
    if (!this.together && this.pointers.size > 1 && id !== this.pointers.keys().next().value) return;
    this.pointers.set(id, p);
    if (!this.together) {
      const next = this.measureOne(id);
      this.view.setCamera(panBy(this.view.camera, next.centroid.x - this.last.centroid.x, next.centroid.y - this.last.centroid.y));
      this.last = next;
      return;
    }
    if (this.pointers.size === 2 && this.twist()) return;
    const next = this.measure();
    let cam = this.view.camera;
    if (this.pointers.size >= 2 && this.last.spread > 0 && next.spread > 0) {
      cam = zoomAt(cam, this.view.viewport, this.last.centroid, Math.log2(next.spread / this.last.spread));
    }
    cam = panBy(cam, next.centroid.x - this.last.centroid.x, next.centroid.y - this.last.centroid.y);
    this.last = next;
    this.view.setCamera(cam);
  }

  remove(id: number): void {
    if (!this.pointers.delete(id)) return;
    this.fingers.delete(id);
    if (!this.pointers.size) panning.delete(this);
    this.last = this.pointers.size ? (this.together ? this.measure() : this.measureOne(this.pointers.keys().next().value!)) : null;
  }
  private measureOne(id: number): { centroid: ScreenPoint; spread: number } {
    return { centroid: { ...this.pointers.get(id)! }, spread: 0 };
  }

  /** Two fingers turned against each other turn the view, a step at a time; whether they did just now. */
  private twist(): boolean {
    const [p, q] = [...this.pointers.values()] as [ScreenPoint, ScreenPoint], now = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
    if (this.from === null || Math.hypot(q.x - p.x, q.y - p.y) < 60) { this.from = now; return false; }
    const by = ((now - this.from + 540) % 360) - 180;
    if (Math.abs(by) < TURN_STEP) return false;
    // (the fingers stay where they are in the window: where that is on the surface is another place now)
    const { view } = this, at = [...this.pointers].map(([id, s]) => [id, view.toWindow(s.x, s.y)] as const), mid = (l: ReadonlyArray<ScreenPoint>): ScreenPoint => ({ x: (l[0]!.x + l[1]!.x) / 2, y: (l[0]!.y + l[1]!.y) / 2 });
    const was = mid([p, q]), held = screenToWorld(view.camera, view.viewport, was);
    view.setTurn(view.turn.deg + (view.turn.mirror ? -1 : 1) * Math.sign(by) * TURN_STEP);
    for (const [id, s] of at) this.pointers.set(id, view.toSurface(s.x, s.y));
    const there = mid([...this.pointers.values()]), old = worldToScreen(view.camera, view.viewport, held);
    view.setCamera(panBy(view.camera, there.x - old.x, there.y - old.y));
    this.last = this.measure();
    this.from = null;
    return true;
  }
  private from: number | null = null;

  private measure(): { centroid: ScreenPoint; spread: number } {
    let x = 0;
    let y = 0;
    for (const p of this.pointers.values()) {
      x += p.x;
      y += p.y;
    }
    const n = this.pointers.size;
    const centroid = { x: x / n, y: y / n };
    let spread = 0;
    for (const p of this.pointers.values()) spread += Math.hypot(p.x - centroid.x, p.y - centroid.y);
    return { centroid, spread: spread / n };
  }
}

/** Pan the view by an eighth of its smaller side (`far`: half of it), as the arrow keys do. */
export function panStep(view: ViewState, dir: "left" | "right" | "up" | "down", far = false): void {
  const vp = view.viewport;
  const step = (far ? 0.5 : 0.125) * Math.min(vp.width, vp.height);
  const [wx, wy] = dir === "left" ? [step, 0] : dir === "right" ? [-step, 0] : dir === "up" ? [0, step] : [0, -step];
  // (left is the window's left, however the view is turned)
  const a = view.toSurface(0, 0), b = view.toSurface(wx!, wy!), dx = b.x - a.x, dy = b.y - a.y;
  view.setCamera(panBy(view.camera, dx, dy));
}
