/**
 * Saving a painting's pixels fast: its layers' and masks' squares packed as the original's tiles on the computer's other cores (helpers
 * of the painting's worker, one core kept for the page), a few dozen squares a job, so the page keeps answering and the pen keeps
 * painting while a big file is written; and what did not change since the last save taken as it was then (a layer's packed pixels or
 * its picture, by the versions of its squares), so a save after a stroke packs only the layers the stroke touched. Without helpers (no
 * workers, the unit tests) the page packs them itself, a job at a time with a moment between: the same bytes either way.
 */
import workerText from "virtual:dab-worker";
import { packSquares, type PackDone, type PackJob, type PackKind, type PackSquare } from "./kra-pack";
import { TILE, deviceBlob, deviceHead } from "./kra-tiles";
import { crc32, crc32Combine } from "./crc32";
import { tileOf } from "./tiles";

/** Squares in one job: big enough that sending it costs little, small enough that the helpers share a layer evenly. */
const BATCH = 48;
/** The most helpers. */
const MOST = 8;
/** The helpers go after this long with nothing to pack (their memory given back). */
const IDLE_MS = 20_000;

let helpers: Worker[] | null = null;
let url: string | null = null;
const free: Worker[] = [];
const waiting: Array<(w: Worker | null) => void> = [];
const jobs = new Map<number, { ok: (p: Packed) => void; bad: (e: Error) => void }>();
let nextJob = 1;
let idle: ReturnType<typeof setTimeout> | undefined;
/** Turned off for a comparison (the tests' and the bench's): the page packs everything. */
export const savePool = { on: true };

function start(): Worker[] {
  if (helpers) return helpers;
  if (!savePool.on || !workerText || typeof Worker === "undefined") return [];
  const n = Math.min(MOST, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
  try {
    url ??= URL.createObjectURL(new Blob([workerText], { type: "text/javascript" }));
    helpers = Array.from({ length: n }, () => {
      const w = new Worker(url!);
      w.onmessage = (e: MessageEvent<PackDone>) => {
        const r = e.data, j = jobs.get(r.pack);
        if (!j) return;
        jobs.delete(r.pack);
        if (r.out) j.ok({ out: r.out, crc: r.crc ?? crcOf(r.out) });
        else j.bad(new Error(r.error ?? "the helper could not pack it"));
      };
      return w;
    });
  } catch {
    helpers = null;
    return [];
  }
  free.push(...helpers);
  return helpers;
}
function stop(): void {
  if (!helpers || jobs.size) return;
  for (const w of helpers) w.terminate();
  helpers = null;
  free.length = 0;
}
const take = (): Promise<Worker | null> => (free.length ? Promise.resolve(free.pop()!) : new Promise((r) => waiting.push(r)));
function give(w: Worker): void {
  const next = waiting.shift();
  if (next) next(w);
  else free.push(w);
  clearTimeout(idle);
  idle = setTimeout(stop, IDLE_MS);
}
const breathe = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** What a job packed, and its CRC-32. */
interface Packed {
  out: Uint8Array[];
  crc: number;
}
const crcOf = (out: readonly Uint8Array[]): number => out.reduce((c, o) => crc32(o, c), 0);
const onPage = (squares: PackSquare[], kind: PackKind): Packed => {
  const out = packSquares(squares, kind);
  return { out, crc: crcOf(out) };
};
/** One job packed: by a helper, or by the page when there is none (or it failed: the page packs it again, the same bytes). */
async function packJob(squares: PackSquare[], kind: PackKind): Promise<Packed> {
  if (!start().length) {
    await breathe();
    return onPage(squares, kind);
  }
  const w = await take();
  if (!w) return onPage(squares, kind);
  try {
    return await new Promise<Packed>((ok, bad) => {
      const id = nextJob++;
      jobs.set(id, { ok, bad });
      w.postMessage({ pack: { id, kind, squares } satisfies PackJob });
    });
  } catch {
    return onPage(squares, kind);
  } finally {
    give(w);
  }
}

/** A paint device's file (as a Blob: its parts are never copied into one) from squares in the file's order. */
async function deviceOf(squares: readonly PackSquare[], kind: PackKind): Promise<Blob> {
  const jobsOf: Array<Promise<Packed>> = [];
  for (let i = 0; i < squares.length; i += BATCH) jobsOf.push(packJob(squares.slice(i, i + BATCH), kind));
  return deviceFrom(kind, await Promise.all(jobsOf));
}
/** Each device file's CRC-32, put together from its packed pieces' own: the host gives it to its ZIP writer, which then never reads the file. */
const packedCrcs = new WeakMap<Blob, number>();
export const packedCrc = (b: Blob): number | undefined => packedCrcs.get(b);
/** The device file of packed jobs in order, its CRC-32 put together from theirs (`packedCrc`). */
function deviceFrom(kind: PackKind, jobs: readonly Packed[]): Blob {
  const chunks = jobs.flatMap((j) => j.out), head = deviceHead(kind === "rgba" ? 4 : 1, chunks.length);
  let crc = crc32(head);
  for (const j of jobs) crc = crc32Combine(crc, j.crc, j.out.reduce((k, o) => k + o.length, 0));
  const b = deviceBlob(kind === "rgba" ? 4 : 1, chunks);
  packedCrcs.set(b, crc >>> 0);
  return b;
}

/** Kept squares (key "x,y" and pixels) as squares to pack, in the file's order (top row first, each from the left). */
export function keptSquares(sq: ReadonlyArray<[string, ImageData]>): PackSquare[] {
  return sq
    .map(([k, img]) => {
      const [sx, sy] = tileOf(k);
      return { x: sx * TILE, y: sy * TILE, w: img.width, h: img.height, data: img.data };
    })
    .sort((a, b) => a.y - b.y || a.x - b.x);
}
/**
 * A whole picture's device file, read a band of one tile's height at a time (never its whole pixels at once: a big layer read at once
 * stopped the page for a fifth of a second at every autosave), each band cut in squares and packed while the next is read.
 */
export async function pictureDevice(read: (y: number, h: number) => ImageData, width: number, height: number, kind: PackKind): Promise<Blob> {
  const all: Array<Promise<Packed>> = [];
  for (let y = 0; y < height; y += TILE) {
    const h = Math.min(TILE, height - y), band = read(y, h), squares: PackSquare[] = [];
    for (let x = 0; x < width; x += TILE) {
      const w = Math.min(TILE, width - x), data = new Uint8ClampedArray(w * h * 4);
      for (let r = 0; r < h; r++) data.set(band.data.subarray((r * width + x) * 4, (r * width + x + w) * 4), r * w * 4);
      squares.push({ x, y, w, h, data });
    }
    all.push(packJob(squares, kind));
    // (one band in the helpers' hands at a time per helper: the page reads the next while they pack)
    if (all.length % Math.max(1, helpers?.length ?? 1) === 0) await all[all.length - 1];
  }
  return deviceFrom(kind, await Promise.all(all));
}

/** Each kept square's number (its pixels never change: a change is a new square), to know a layer as it was at the last save. */
const numbers = new WeakMap<ImageData, number>();
let nextNumber = 1;
const signature = (sq: ReadonlyArray<[string, ImageData]>): string => {
  let s = "";
  for (const [k, img] of sq) {
    let n = numbers.get(img);
    if (n === undefined) numbers.set(img, (n = nextNumber++));
    s += `${k}=${n};`;
  }
  return s;
};
/** What each painting's last saves made, by layer and part: the squares' signature it was made from, and the part. */
const kept = new WeakMap<object, Map<string, { sig: string; blob: Blob }>>();
/**
 * A part made from a layer's kept squares, or taken as the last save made it when its squares are the same ones. `key` is the layer's
 * id, a "|" and the part (its tiles, its picture); `sq` null (a change not kept in squares yet) makes it again and keeps nothing.
 */
export async function partOf(owner: object, key: string, sq: ReadonlyArray<[string, ImageData]> | null, make: () => Promise<Blob>): Promise<Blob> {
  if (!sq) return make();
  let m = kept.get(owner);
  if (!m) kept.set(owner, (m = new Map()));
  const sig = signature(sq), had = m.get(key);
  if (had && had.sig === sig) return had.blob;
  const blob = await make();
  m.set(key, { sig, blob });
  return blob;
}
/**
 * Takes `blob` as the part the last save made from these squares (a file just opened, whose part holds these very pixels): the first
 * save after opening then writes it as it is, without packing the layer again.
 */
export function seedPart(owner: object, key: string, sq: ReadonlyArray<[string, ImageData]>, blob: Blob): void {
  let m = kept.get(owner);
  if (!m) kept.set(owner, (m = new Map()));
  m.set(key, { sig: signature(sq), blob });
}
/** The packed tiles of a layer's or mask's kept squares (taken as the last save made them when they are the same squares). */
export const squaresDevice = (owner: object, key: string, sq: ReadonlyArray<[string, ImageData]>, kind: PackKind): Promise<Blob> =>
  partOf(owner, `${key}|${kind}`, sq, () => deviceOf(keptSquares(sq), kind));
/** Lets go of what a painting's saves kept for the layers and masks not named (gone since): called once a file is made. */
export function keepOnly(owner: object, keys: ReadonlySet<string>): void {
  const m = kept.get(owner);
  if (m) for (const k of [...m.keys()]) if (!keys.has(k.slice(0, k.lastIndexOf("|")))) m.delete(k);
}
/** How many helpers pack now (0: the page alone), for the tests and the bench. */
export const saveHelpers = (): number => helpers?.length ?? 0;
