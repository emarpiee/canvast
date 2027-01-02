/**
 * The dab helpers: workers on the computer's other cores, one each (but one core kept for the page), that lay a big dab's squares at
 * once, each its share, straight into the stroke's squares (memory they share with the page). Each runs its own instance of the same
 * compiled stamp (`stampWith`), square by square, so the pixels are the same as the page laying them alone. Only where the page may
 * share memory with workers (the desktop app's page is kept apart from other origins for it); elsewhere the page lays every square.
 */
import workerText from "virtual:dab-worker";
import { nativeModule, nativeReady, nativeStamp } from "./native-dab";
import type { DabJob, DabPart } from "./dab-worker";
import type { NativeLay, NativeTip } from "./native-stamp";

const shares = typeof SharedArrayBuffer !== "undefined" && (globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated === true;
/** Numbers for a stroke's square, in memory the helpers can write into when they can share it. */
export const tileArray = (n: number): Float32Array => (shares ? new Float32Array(new SharedArrayBuffer(n * 4)) : new Float32Array(n));

/** The most helpers (a dab of a few squares is shared among few). */
const MOST = 15;
/** The fewest squares a dab must reach to be shared: below it, sending it costs more than it saves. */
const LEAST_PARTS = 3;
let helpers: Worker[] | null = null;
let tried = false;
/** The helpers, made once the compiled code is (none: no shared memory, no compiled code, or one core). */
function pool(): Worker[] | null {
  if (helpers || tried) return helpers;
  const m = nativeModule();
  if (!shares || !m) return null;
  tried = true;
  const n = Math.min(MOST, Math.max(0, (navigator.hardwareConcurrency || 1) - 1));
  if (n < 1) return null;
  try {
    const url = URL.createObjectURL(new Blob([workerText], { type: "text/javascript" }));
    helpers = Array.from({ length: n }, () => {
      const w = new Worker(url);
      w.postMessage({ module: m } satisfies DabJob);
      return w;
    });
  } catch {
    helpers = null;
  }
  return helpers;
}
// (the helpers made as soon as the compiled code is: by the time a file is opened or a big dab comes they are ready; made at the first
// big dab, the first strokes and the opened file's first drawing were the page's alone while they loaded)
void nativeReady.then(() => pool());
/** How many helpers lay dabs (0: the page alone), for the tests and the speed bench. */
export const dabHelpers = (): number => helpers?.length ?? 0;
/** Turned off for a comparison (the tests' and the bench's). */
export const dabPool = { on: true };

/** The tables the helpers were sent (a tip's picture, its colours, a texture's pattern), by number: each is sent once. */
const ids = new WeakMap<Float32Array, number>();
/** What the helpers hold, by number: its bytes, the least lately used first. Past `KEPT_BYTES` they let go of the oldest (a tip made
 *  again for each stroke, as a coloured one is, piled up in every helper); one needed again is sent again. */
const held = new Map<number, number>();
let heldBytes = 0;
const KEPT_BYTES = 32 * 1024 * 1024;
let nextId = 1;
/** Lets the helpers go of the oldest tables past `KEPT_BYTES`, never one of the dab just laid. */
function trim(ws: Worker[], tip: NonNullable<DabJob["tip"]>, texture: DabJob["texture"]): void {
  const drop: number[] = [];
  for (const [id, bytes] of held) {
    if (heldBytes <= KEPT_BYTES) break;
    if (id === tip.table || id === tip.rgb || id === texture?.v) continue;
    held.delete(id);
    heldBytes -= bytes;
    drop.push(id);
  }
  if (drop.length) for (const w of ws) w.postMessage({ drop } satisfies DabJob);
}
function idOf(v: Float32Array, ws: Worker[]): number {
  let id = ids.get(v);
  if (!id || !held.has(id)) {
    ids.set(v, (id = nextId++));
    const copy = Float32Array.from(v);
    for (const w of ws) w.postMessage({ tables: [[id, copy]] } satisfies DabJob);
    heldBytes += v.byteLength;
  } else held.delete(id);
  held.set(id, v.byteLength); // (last in the list: the latest used)
  return id;
}

/**
 * A dab's parts laid by the helpers and the page together, each square by one of them. False: not shared (too few parts, no helpers,
 * or the compiled stamp cannot lay this dab), nothing laid: the caller lays them as before. Whether it can is the same for every
 * square of a dab (its tip, its colours), so the page lays the first itself and shares the rest only when that one was laid.
 * Each takes the next square not taken yet (a count they share) until none is left, the page too: a helper that wakes late finds less
 * to do, never holds the page up. Given fixed shares, the page laid its own, then waited for the slowest helper, spinning: once a dab's
 * filled squares cost little (1.4.606), the desktop app's big brushes were no faster than the page alone.
 */
export function layShared(tip: NativeTip, parts: DabPart[], size: number, n: number, cx: number, cy: number, cos: number, sin: number, fx: number, fy: number, lay: NativeLay): boolean {
  if (!dabPool.on || parts.length < LEAST_PARTS) return false;
  const ws = pool();
  if (!ws) return false;
  const [t0, c0, bx0, by0, xa0, ya0, xb0, yb0] = parts[0]!;
  if (!nativeStamp(tip, t0, size, bx0, by0, xa0, ya0, xb0, yb0, n, cx, cy, cos, sin, fx, fy, lay, c0)) return false;
  const rest = parts.slice(1), k = Math.min(ws.length, rest.length - 1);
  // (the dab's own count, so a helper still at an older dab's never takes one of this dab's squares: [squares laid, one failed, the next
  // to take])
  const done = new Int32Array(new SharedArrayBuffer(12));
  const tex = lay.texture;
  const job: Omit<DabJob, "parts"> = {
    tip: { kind: tip.kind, p: [...tip.p], table: tip.table ? idOf(tip.table, ws) : 0, rgb: tip.rgb ? idOf(tip.rgb, ws) : 0 },
    texture: tex ? { w: tex.w, h: tex.h, ox: tex.ox, oy: tex.oy, mode: tex.mode, soft: tex.soft, k: tex.k, v: idOf(tex.v, ws) } : null,
    lay: { reach: lay.reach, wash: lay.wash, hard: lay.hard, cap: lay.cap, avg: lay.avg, flow: lay.flow, threshold: lay.threshold, soften: lay.soften, tint: lay.tint },
    dab: [n, cx, cy, cos, sin, fx, fy],
    size,
    done,
  };
  for (let i = 0; i < k; i++) ws[i]!.postMessage({ ...job, parts: rest } satisfies DabJob);
  // (the page takes squares meanwhile, then waits only for those still being laid)
  for (let i = Atomics.add(done, 2, 1); i < rest.length; i = Atomics.add(done, 2, 1)) {
    const [t, c, bx, by, xa, ya, xb, yb] = rest[i]!;
    nativeStamp(tip, t, size, bx, by, xa, ya, xb, yb, n, cx, cy, cos, sin, fx, fy, lay, c);
    Atomics.add(done, 0, 1);
  }
  const start = performance.now();
  while (Atomics.load(done, 0) < rest.length) {
    if (performance.now() - start > 5000) {
      // (a helper gone: the page alone from now on)
      for (const w of ws) w.terminate();
      helpers = null;
      held.clear();
      heldBytes = 0;
      throw new Error("A dab helper did not answer.");
    }
  }
  trim(ws, job.tip!, job.texture);
  if (Atomics.load(done, 1)) throw new Error("A dab helper could not lay its share.");
  return true;
}
