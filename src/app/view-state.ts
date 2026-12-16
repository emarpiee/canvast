import type { Camera, ScreenPoint, Viewport } from "../core/camera";
import { HOME, zoomAt } from "../core/camera";
import type { Frame, FrameCamera, FrameSpace } from "../core/frames";
import { K, approxIn, expressExactIn, fjump, fromAbsoluteCamera, fromLocal, levelsBetween, localCamera, normalize, toAbsoluteCamera } from "../core/frames";
import * as D from "../core/dyadic";

/** Levels of zoom-out a smooth glide may use before the trip dives instead; and how far out a dive goes (both under a frame step). */
const DIVE_ARC = 8;
const DIVE_OUT = 24;
/** The most levels apart (frames) for a continuous flight; farther trips dive (the exact position of the target is a number this many bits long). */
const MAX_FLIGHT_LEVELS = 20000;
const RHO = Math.SQRT2;

/** A trip as one continuous path: `efolds` long (in e-folds of zoom, a measure of how far it is), `at(q)` the camera `q` along it. */
interface Flight {
  efolds: number;
  at(q: number): FrameCamera;
}

/**
 * Smooth and efficient zooming and panning (van Wijk and Nuij, 2003) between two cameras of any frames: zoom out from here until the places are
 * about a view apart, move across with the constant-speed path of the paper, zoom in to there. The target is expressed exactly in this frame
 * (bits as long as the levels between), so the way is one continuous camera and nothing cuts. `d` is the distance, the unit of the maths;
 * widths are clamped to [2^-2, 2^40] of it so the numbers stay small whatever the depth.
 */
function flightPlan(space: FrameSpace, a: FrameCamera, target: FrameCamera, viewWidth: number): Flight | null {
  const L = levelsBetween(a.f, target.f);
  const z1 = target.z + L; // the target's zoom in the units of this frame
  // Everything is first judged in the units of the deeper end's frame (D), where the numbers stay small whatever the depth: the shallower
  // end's centre is expressed there to 2^-63 of itself (approxIn), which is far more than the judgement needs.
  const deepIsA = a.z >= z1;
  const fD = deepIsA ? a.f : target.f;
  const cD = deepIsA ? { x: a.x, y: a.y } : { x: target.x, y: target.y };
  const sEnd = deepIsA ? target : a;
  const cSD = sEnd.f === fD ? { x: sEnd.x, y: sEnd.y } : approxIn(space, sEnd.f, { x: sEnd.x, y: sEnd.y }, fD);
  const Ld = deepIsA ? 0 : L; // a zoom in this frame's units, in D's units: minus Ld
  const zSd = (deepIsA ? z1 : a.z) - Ld;
  const zDd = (deepIsA ? a.z : z1) - Ld;
  // The offset from the deeper centre to the shallower one; the deeper centre is dropped when it is far below the offset's digits (a sum of
  // numbers whose exponents are a million apart would have a million bits).
  const off = (s: D.Dyadic, c: D.Dyadic): D.Dyadic => (D.log2Abs(s) - D.log2Abs(c) > 200 ? s : D.sub(s, c));
  const ox = off(cSD.x, cD.x), oy = off(cSD.y, cD.y);
  const dlogD = Math.max(D.log2Abs(ox), D.log2Abs(oy));
  const hD = dlogD === -Infinity ? 1 : Math.hypot(D.toNumber(D.shift(ox, -dlogD)), D.toNumber(D.shift(oy, -dlogD)));
  // log2 of the wider view over the distance between the centres
  const lwTop = dlogD === -Infinity ? Infinity : Math.log2(viewWidth) - zSd - dlogD - Math.log2(hD);
  if (lwTop >= 0) {
    // One place within a view of the other (the target's centre is on or near the screen at the start, or the start's at the end): just a
    // zoom about the fixed point that maps one view to the other, with no zoom out first (the pan is part of the zoom, as with the wheel).
    const dz = zDd - zSd;
    const efolds = dz * Math.LN2 + 2 ** -lwTop;
    const e = dz, ei = Math.floor(e), ef = e - ei;
    const scale = D.shift(D.fromNumber(2 ** -ef * (e < 60 ? 1 / (1 - 2 ** -e) : 1)), -ei);
    return {
      efolds,
      at(q) {
        const u = Math.min(1, q / efolds);
        const zd = deepIsA ? zDd - dz * u : zSd + dz * u; // along the way from the start, in D's units
        // The fraction of the way from the deeper end, exact in its digits: (2^(zDd - z) - 1) / (2^(zDd - zSd) - 1).
        const a1 = zDd - zd, a1i = Math.floor(a1);
        const m = D.shift(D.fromNumber(2 ** (a1 - a1i)), a1i);
        const g = e < 1e-6 ? D.fromNumber(deepIsA ? u : 1 - u) : D.mul(a1 < 60 ? D.sub(m, D.fromNumber(1)) : m, scale);
        const P = { x: D.add(cD.x, D.mul(ox, g)), y: D.add(cD.y, D.mul(oy, g)) };
        // The camera in the frame that suits this zoom (normalize rebases up any number of steps at once), and the point in that frame.
        const n = normalize(space, { f: fD, x: D.ZERO, y: D.ZERO, z: zd, pz: Math.ceil(zd) + 12 });
        const at = n.f === fD ? P : approxIn(space, fD, P, n.f);
        return { f: n.f, x: at.x, y: at.y, z: n.z, pz: n.pz };
      },
    };
  }
  // Farther apart than a view: the way is shown by the van Wijk path, which needs the target's exact position in this frame's units.
  if (Math.abs(L) > MAX_FLIGHT_LEVELS) return null;
  let T: { x: D.Dyadic; y: D.Dyadic };
  try {
    T = a.f === target.f ? { x: target.x, y: target.y } : expressExactIn(space, target.f, { x: target.x, y: target.y }, a.f);
  } catch {
    return null;
  }
  const dx = D.sub(T.x, a.x), dy = D.sub(T.y, a.y);
  const dlog = Math.max(D.log2Abs(dx), D.log2Abs(dy));
  const cam = (x: D.Dyadic, y: D.Dyadic, z: number, pz: number): FrameCamera => ({ f: a.f, x, y, z, pz: Math.max(pz, Math.ceil(z)) });
  const h = Math.hypot(D.toNumber(D.shift(dx, -dlog)), D.toNumber(D.shift(dy, -dlog)));
  const base = Math.log2(viewWidth) - dlog - Math.log2(h); // z = base - log2(width / d), the width of the view in frame units
  const clampW = (z: number): number => Math.min(40, Math.max(-2, base - z));
  const lw0 = clampW(a.z), lw1 = clampW(z1);
  const zc0 = base - lw0, zc1 = base - lw1;
  const w0 = 2 ** lw0, w1 = 2 ** lw1;
  const wo = (u: number, v: number): { r0: number; S: number } => {
    const r0 = -Math.asinh((v * v - u * u + 4) / (4 * u));
    const r1 = -Math.asinh((v * v - u * u - 4) / (4 * v));
    return { r0, S: Math.abs(r1 - r0) / RHO };
  };
  const fwd = wo(w0, w1), rev = wo(w1, w0);
  const S = fwd.S;
  const along = (u: number, r0: number, s: number): number => (u / 2) * (Math.cosh(r0) * Math.tanh(RHO * s + r0) - Math.sinh(r0));
  const lenA = Math.abs(zc0 - a.z) * Math.LN2, lenB = RHO * S, lenC = Math.abs(z1 - zc1) * Math.LN2;
  const ex = (f: number, fromEnd: boolean): [D.Dyadic, D.Dyadic] => {
    const k = D.fromNumber(f);
    return fromEnd ? [D.sub(T.x, D.mul(dx, k)), D.sub(T.y, D.mul(dy, k))] : [D.add(a.x, D.mul(dx, k)), D.add(a.y, D.mul(dy, k))];
  };
  return {
    efolds: lenA + lenB + lenC,
    at(q) {
      if (q < lenA) return cam(a.x, a.y, a.z + (zc0 - a.z) * (q / lenA), a.pz);
      if (q < lenA + lenB) {
        const s = (q - lenA) / RHO;
        const w = (w0 * Math.cosh(fwd.r0)) / Math.cosh(RHO * s + fwd.r0);
        const z = base - Math.log2(w);
        const f = along(w0, fwd.r0, s);
        // Past the middle the distance still to go is computed from the other end, so a tiny remainder keeps all its digits.
        const [x, y] = f <= 0.5 ? ex(f, false) : ex(along(w1, rev.r0, S - s), true);
        return cam(x, y, z, a.pz);
      }
      return cam(T.x, T.y, zc1 + (z1 - zc1) * (lenC > 0 ? (q - lenA - lenB) / lenC : 1), target.pz + L);
    },
  };
}

/**
 * Owner of the live camera and viewport. The camera lives in nested frames
 * (ADR 0014): `camera` is the ordinary camera in the coordinates of `frame`,
 * so every number on the per-frame path stays small at any depth. Cameras
 * are replaced, never mutated, so listeners and tests can hold snapshots.
 */
export class ViewState {
  private fc: FrameCamera;
  private local: Camera;
  private vp: Viewport = { width: 1, height: 1 };
  private readonly listeners = new Set<() => void>();

  /** `space` returns the document's frame tree (it is replaced when a canvas loads). */
  constructor(private readonly space: () => FrameSpace) {
    this.fc = { f: space().world, x: HOME.center.x, y: HOME.center.y, z: 0, pz: 0 };
    this.local = localCamera(this.fc);
  }

  /**
   * The view turned (degrees, clockwise) and mirrored, as a sheet of paper on a desk: the canvas is drawn as ever, on a surface large enough,
   * and that surface is turned. Nothing on the canvas changes. `window`: the room the surface is seen in, CSS px.
   */
  private turned = { deg: 0, mirror: false };
  private room: Viewport = { width: 1, height: 1 };
  onTurn: (() => void) | null = null;
  /** Shown in greys, to judge light and dark: the look of the surface alone. */
  greys = false;
  get turn(): { readonly deg: number; readonly mirror: boolean } { return this.turned; }
  setTurn(deg: number, mirror = this.turned.mirror): void {
    const d = ((Math.round(deg * 100) / 100) % 360 + 540) % 360 - 180;
    if (d === this.turned.deg && mirror === this.turned.mirror) return;
    this.turned = { deg: d, mirror };
    this.onTurn?.();
  }
  /** The surface that covers a window of this size, turned as the view is. */
  surfaceFor(window: Viewport): Viewport {
    this.room = window;
    const a = (this.turned.deg * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    return this.turned.deg ? { width: Math.ceil(window.width * c + window.height * s - 1e-6), height: Math.ceil(window.width * s + window.height * c - 1e-6) } : window;
  }
  /** A point of the window as a point of the surface, and back. */
  toSurface(x: number, y: number): { x: number; y: number } {
    const { deg, mirror } = this.turned;
    if (!deg && !mirror) return { x, y };
    const a = (-deg * Math.PI) / 180, u = x - this.room.width / 2, v = y - this.room.height / 2, p = u * Math.cos(a) - v * Math.sin(a);
    return { x: (mirror ? -p : p) + this.vp.width / 2, y: u * Math.sin(a) + v * Math.cos(a) + this.vp.height / 2 };
  }
  toWindow(x: number, y: number): { x: number; y: number } {
    const { deg, mirror } = this.turned;
    if (!deg && !mirror) return { x, y };
    const a = (deg * Math.PI) / 180, u = (x - this.vp.width / 2) * (mirror ? -1 : 1), v = y - this.vp.height / 2;
    return { x: u * Math.cos(a) - v * Math.sin(a) + this.room.width / 2, y: u * Math.sin(a) + v * Math.cos(a) + this.room.height / 2 };
  }
  /** Where a pointer is on the surface `el` is (its box turned with it: its middle is the window's). */
  pointOn(el: Element, e: { clientX: number; clientY: number }): { x: number; y: number } {
    const r = el.getBoundingClientRect();
    return this.turned.deg || this.turned.mirror ? this.toSurface(e.clientX - (r.left + r.width / 2) + this.room.width / 2, e.clientY - (r.top + r.height / 2) + this.room.height / 2) : { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  get frameCamera(): FrameCamera {
    this.adopt();
    return this.fc;
  }

  /** The camera in the coordinates of `frame`. */
  get camera(): Camera {
    this.adopt();
    return this.local;
  }

  get frame(): Frame {
    this.adopt();
    return this.fc.f;
  }

  get viewport(): Viewport {
    return this.vp;
  }

  /** Set the camera from one in the coordinates of the current `frame` (rebased as needed). */
  setCamera(cam: Camera): void {
    if (cam === this.local) return;
    this.setFrameCamera(fromLocal(this.frame, cam));
  }

  /** The base time of a glide to another view (ms); 0: views are reached at once (ADR 0116). */
  glideMs = 0;
  /** How views far away are reached (ADR 0163): "fly" glides near ones and dives (out, then in) to far ones; "near" cuts far ones; "cut" always. */
  travel: "fly" | "near" | "cut" = "fly";
  /** The time grows with the levels travelled (`distanceAware`) or stays `glideMs`, and never passes `maxGlideMs`. */
  distanceAware = true;
  maxGlideMs = 3000;
  ease: "smooth" | "linear" | "out" = "smooth";
  /** Called with the opacity (0 to 1) the canvas should have during a dive, so the switch in the middle is a quick dip, not a cut; null: off. */
  fade: ((opacity: number) => void) | null = null;
  /** Why trips cut because of the motion settings ("" when they do not), and who to tell (once). */
  cutReason = "";
  onCut: ((why: string) => void) | null = null;
  private glide = 0;
  private gliding = false;

  /**
   * Go to another view: at once, or by gliding (ADR 0116) when `glideMs` is set. Near views (the same frame, within a frame step of
   * zoom, not further than `DIVE_ARC` levels of zoom-out away) are reached by one smooth path that eases out and back in when the
   * places are far apart. Farther ones (other frames, or too far to show the way) dive: zoom out from here, then in to there, the
   * switch happening where both are tiny (ADR 0163). A glide is cut short by anything else that moves the camera; `done` runs on arrival
   * (at once when there is no glide), never after an interruption.
   */
  flyTo(target: FrameCamera, done?: () => void): void {
    const a = this.frameCamera;
    this.cancelGlide();
    const land = (): void => {
      if (!(this.glideMs > 0) && this.cutReason) this.onCut?.(this.cutReason);
      this.setFrameCamera(target);
      done?.();
    };
    if (!(this.glideMs > 0) || this.travel === "cut") return land();
    const plan = this.travel === "near" && !(a.f === target.f && Math.abs(target.z - a.z) <= K) ? null : flightPlan(this.space(), a, target, Math.max(1, this.vp.width));
    if (plan) {
      if (plan.efolds < 0.01 * Math.LN2 && a.f === target.f) return land();
      const levels = plan.efolds / Math.LN2;
      const ms = this.distanceAware ? Math.min(Math.max(this.maxGlideMs, this.glideMs), this.glideMs * (1 + levels / 6)) : this.glideMs;
      const t0 = performance.now();
      const run = (now: number): void => {
        const t = Math.min(1, (now - t0) / ms);
        this.gliding = true;
        try {
          if (t >= 1) this.setFrameCamera(target);
          else this.setFrameCamera(plan.at(plan.efolds * this.easeOf(t)));
        } finally {
          this.gliding = false;
        }
        this.glide = t >= 1 ? 0 : requestAnimationFrame(run);
        if (t >= 1) {
          this.fade?.(1);
          done?.();
        }
      };
      this.glide = requestAnimationFrame(run);
      return;
    }
    const sameFrame = a.f === target.f && Math.abs(target.z - a.z) <= K;
    let arc = 0;
    let dive = !sameFrame;
    if (sameFrame) {
      const dx = D.sub(target.x, a.x), dy = D.sub(target.y, a.y);
      const zmin = Math.min(a.z, target.z);
      const apart = Math.hypot(D.toNumber(D.shift(dx, Math.floor(zmin))), D.toNumber(D.shift(dy, Math.floor(zmin)))) * 2 ** (zmin - Math.floor(zmin));
      // When the places are further apart than the view is wide, the glide zooms out in the middle, by the extra levels that would be needed.
      arc = Math.max(0, Math.log2(apart / (0.6 * Math.max(1, this.vp.width))));
      if (apart < 0.5 && Math.abs(target.z - a.z) < 0.01) return land();
      if (arc > DIVE_ARC) dive = true;
    }
    if (dive && this.travel === "near") return land();
    const arcUsed = Math.min(arc, DIVE_ARC);
    const levels = dive ? 2 * DIVE_OUT : Math.abs(target.z - a.z) + 2 * arcUsed;
    const ms = this.distanceAware ? Math.min(Math.max(this.maxGlideMs, this.glideMs), this.glideMs * (1 + levels / 6)) : this.glideMs;
    const ease = (t: number): number => (this.ease === "linear" ? t : this.ease === "out" ? 1 - (1 - t) ** 3 : t * t * (3 - 2 * t));
    const t0 = performance.now();
    const step = (now: number): void => {
      const t = Math.min(1, (now - t0) / ms);
      this.gliding = true;
      try {
        if (t >= 1) this.setFrameCamera(target);
        else if (dive) {
          this.fade?.(Math.min(1, Math.abs(t - 0.5) / 0.08)); // dark for a moment around the switch
          // First half: out from here (speeding up); second half: in to there (slowing down); both linear when the easing is.
          const lin = this.ease === "linear";
          if (t < 0.5) {
            const u = t * 2, e = lin ? u : u * u;
            this.setFrameCamera({ ...a, z: a.z - DIVE_OUT * e });
          } else {
            const u = (t - 0.5) * 2, e = lin ? u : 1 - (1 - u) ** 2;
            this.setFrameCamera({ ...target, z: target.z - DIVE_OUT * (1 - e) });
          }
        } else {
          const e = ease(t);
          const dx = D.sub(target.x, a.x), dy = D.sub(target.y, a.y);
          this.setFrameCamera({ f: a.f, x: D.add(a.x, D.mul(dx, D.fromNumber(e))), y: D.add(a.y, D.mul(dy, D.fromNumber(e))), z: a.z + (target.z - a.z) * e - arcUsed * Math.sin(Math.PI * e), pz: a.pz });
        }
      } finally {
        this.gliding = false;
      }
      this.glide = t >= 1 ? 0 : requestAnimationFrame(step);
      if (t >= 1) {
        this.fade?.(1);
        done?.();
      }
    };
    this.glide = requestAnimationFrame(step);
  }

  private easeOf(t: number): number {
    return this.ease === "linear" ? t : this.ease === "out" ? 1 - (1 - t) ** 3 : t * t * (3 - 2 * t);
  }

  private cancelGlide(): void {
    if (this.glide) this.fade?.(1);
    if (this.glide) cancelAnimationFrame(this.glide);
    this.glide = 0;
  }

  setFrameCamera(fc: FrameCamera): void {
    if (!this.gliding) this.cancelGlide(); // any other move of the camera ends a glide
    const n = normalize(fc.f.space, fc);
    this.fc = n;
    this.local = localCamera(n);
    this.emit();
  }

  /**
   * Run `fn` as if the view were at `fc`, then be where it was: nothing is told and nothing on the screen moves. For work measured from
   * somewhere else than the view (a command's numbers from a sheet's corner); `fn` must do all it does at once (nothing awaited).
   */
  through<T>(fc: FrameCamera, fn: () => T): T {
    const was = { fc: this.frameCamera, local: this.local };
    this.fc = fc;
    this.local = localCamera(fc);
    try {
      return fn();
    } finally {
      this.fc = was.fc;
      this.local = was.local;
    }
  }

  /** Zoom by `dz` levels about a screen point; giant changes (beyond one frame step) about the centre. */
  zoomBy(dz: number, at: ScreenPoint = { x: this.vp.width / 2, y: this.vp.height / 2 }): void {
    if (Math.abs(dz) <= K) this.setCamera(zoomAt(this.camera, this.vp, at, dz));
    else this.setFrameCamera(fjump(this.space(), this.frameCamera, dz));
  }

  home(): void {
    this.setFrameCamera({ f: this.space().world, x: HOME.center.x, y: HOME.center.y, z: 0, pz: 0 });
  }

  /** The camera in world-frame (absolute) form. Exact; costs about the depth in bits (saving, debugging, tests). */
  worldCamera(): Camera {
    return toAbsoluteCamera(this.space(), this.frameCamera);
  }

  /** Set the camera from world-frame (absolute) form, as saved by v0.8 and earlier. */
  setWorldCamera(cam: Camera): void {
    this.setFrameCamera(fromAbsoluteCamera(this.space(), cam.center, cam.zi + cam.zf, cam.pz));
  }

  setViewport(vp: Viewport): void {
    if (vp.width === this.vp.width && vp.height === this.vp.height) return;
    this.vp = vp;
    this.emit();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** After a canvas load replaced the frame tree, re-express the camera in it (exact, once). */
  private adopt(): void {
    const space = this.space();
    if (this.fc.f.space === space) return;
    const w = toAbsoluteCamera(this.fc.f.space, this.fc);
    this.fc = fromAbsoluteCamera(space, w.center, w.zi + w.zf, w.pz);
    this.local = localCamera(this.fc);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }
}
