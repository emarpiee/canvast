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
import { bandRows, runBand, setBandHelpers, type BandJob } from "./filter-band";

const shares = typeof SharedArrayBuffer !== "undefined" && (globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated === true;
/** Numbers for a stroke's square, in memory the helpers can write into when they can share it. */
export const tileArray = (n: number): Float32Array => (shares ? new Float32Array(new SharedArrayBuffer(n * 4)) : new Float32Array(n));

/** The most helpers (a dab of a few squares is shared among few). */
const MOST = 15;
/** The fewest squares a dab must reach to be shared: below it, sending it costs more than it saves. */
const LEAST_PARTS = 3;
let helpers: Worker[] | null = null;
let tried = false;
/** Helpers that said they are ready (their code loaded and their compiled code made): none is sent work before all are. */
let ready = 0;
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
      // view-state: (a helper's answer that it is ready)
      w.onmessage = () => void ready++;
      w.postMessage({ module: m } satisfies DabJob);
      return w;
    });
  } catch {
    helpers = null;
  }
  return helpers;
}
/** The helpers, once every one of them is ready (a worker that failed to load never is: the page works alone). */
const readyPool = (): Worker[] | null => {
  const ws = pool();
  return ws && ready >= ws.length ? ws : null;
};
// (the helpers made as soon as the compiled code is: by the time a file is opened or a big dab comes they are ready; made at the first
// big dab, the first strokes and the opened file's first drawing were the page's alone while they loaded)
void nativeReady.then(() => pool());
/** How many helpers lay dabs (0: the page alone), for the tests and the speed bench. */
export const dabHelpers = (): number => (helpers && ready >= helpers.length ? helpers.length : 0);
/** Turned off for a comparison (the tests' and the bench's). */
export const dabPool = { on: true };

/** The tables the helpers were sent (a tip's picture, its colours, a texture's pattern), by number: each is sent once. */
const ids = new WeakMap<Float32Array, number>();
let nextId = 1;
function idOf(v: Float32Array, ws: Worker[]): number {
  let id = ids.get(v);
  if (!id) {
    ids.set(v, (id = nextId++));
    const copy = Float32Array.from(v);
    for (const w of ws) w.postMessage({ tables: [[id, copy]] } satisfies DabJob);
  }
  return id;
}

let done: Int32Array | null = null;
/**
 * A dab's parts laid by the helpers and the page together, each square by one of them. False: not shared (too few parts, no helpers,
 * or the compiled stamp cannot lay this dab), nothing laid: the caller lays them as before. Whether it can is the same for every
 * square of a dab (its tip, its colours), so the page lays the first itself and shares the rest only when that one was laid.
 */
export function layShared(tip: NativeTip, parts: DabPart[], size: number, n: number, cx: number, cy: number, cos: number, sin: number, fx: number, fy: number, lay: NativeLay): boolean {
  if (!dabPool.on || parts.length < LEAST_PARTS) return false;
  const ws = readyPool();
  if (!ws) return false;
  const [t0, c0, bx0, by0, xa0, ya0, xb0, yb0] = parts[0]!;
  if (!nativeStamp(tip, t0, size, bx0, by0, xa0, ya0, xb0, yb0, n, cx, cy, cos, sin, fx, fy, lay, c0)) return false;
  const rest = parts.slice(1), k = Math.min(ws.length, rest.length - 1);
  // (round the squares go, so each gets a share across the dab, its middle squares, the fullest, spread among them)
  const share: DabPart[][] = Array.from({ length: k + 1 }, () => []);
  rest.forEach((p, i) => share[i % (k + 1)]!.push(p));
  done ??= new Int32Array(new SharedArrayBuffer(8));
  Atomics.store(done, 0, 0);
  Atomics.store(done, 1, 0);
  const tex = lay.texture;
  const job: Omit<DabJob, "parts"> = {
    tip: { kind: tip.kind, p: [...tip.p], table: tip.table ? idOf(tip.table, ws) : 0, rgb: tip.rgb ? idOf(tip.rgb, ws) : 0 },
    texture: tex ? { w: tex.w, h: tex.h, ox: tex.ox, oy: tex.oy, mode: tex.mode, soft: tex.soft, k: tex.k, v: idOf(tex.v, ws) } : null,
    lay: { reach: lay.reach, wash: lay.wash, hard: lay.hard, cap: lay.cap, avg: lay.avg, flow: lay.flow, threshold: lay.threshold, soften: lay.soften, tint: lay.tint },
    dab: [n, cx, cy, cos, sin, fx, fy],
    size,
    done,
  };
  for (let i = 0; i < k; i++) ws[i]!.postMessage({ ...job, parts: share[i + 1]! } satisfies DabJob);
  // (the page lays its own share meanwhile, then waits for the others: the dab's time shared)
  for (const [t, c, bx, by, xa, ya, xb, yb] of share[0]!) nativeStamp(tip, t, size, bx, by, xa, ya, xb, yb, n, cx, cy, cos, sin, fx, fy, lay, c);
  const start = performance.now();
  while (Atomics.load(done, 0) < k) {
    if (performance.now() - start > 5000) {
      // (a helper gone: the page alone from now on)
      for (const w of ws) w.terminate();
      helpers = null;
      throw new Error("A dab helper did not answer.");
    }
  }
  if (Atomics.load(done, 1)) throw new Error("A dab helper could not lay its share.");
  return true;
}

/** Bytes copied into memory the helpers can read and write. */
const sharedBytes = (a: Uint8ClampedArray): Uint8ClampedArray => {
  const c = new Uint8ClampedArray(new SharedArrayBuffer(a.length));
  c.set(a);
  return c;
};
/** The longest a filter's band may take before the page stops waiting for a helper and works it itself. */
const BAND_WAIT = 120_000;
// (a big filter's box cut in bands: the page works the first, each helper one of the others, all into one shared result; a band a helper
// could not work (a filter that needs the page) is worked by the page after, so the result is whole and the same)
setBandHelpers((job, d) => {
  if (!dabPool.on) return false;
  const ws = readyPool();
  if (!ws) return false;
  const rows = bandRows(d, job.v, job.w, job.y1 - job.y0, ws.length + 1);
  if (rows.length < 3) return false;
  try {
    structuredClone(job.res);
  } catch {
    return false; // (resources a helper cannot be sent)
  }
  const k = rows.length - 2, src = sharedBytes(job.src), out = sharedBytes(job.out);
  const flags = new Int32Array(new SharedArrayBuffer(4 * (k + 1)));
  const band = (i: number): BandJob => ({ ...job, src, out, b0: job.y0 + rows[i]!, b1: job.y0 + rows[i + 1]! });
  for (let i = 0; i < k; i++) ws[i]!.postMessage({ band: band(i + 1), flag: i + 1, flags } satisfies DabJob);
  runBand(band(0), d);
  const start = performance.now();
  while (Atomics.load(flags, 0) < k) {
    if (performance.now() - start > BAND_WAIT) {
      for (const w of ws) w.terminate();
      helpers = null;
      throw new Error("A filter helper did not answer.");
    }
  }
  // (1 laid, 2 could not: the page works that band)
  for (let i = 1; i <= k; i++) if (Atomics.load(flags, i) !== 1) runBand(band(i), d);
  job.out.set(out);
  return true;
});
