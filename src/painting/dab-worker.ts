/**
 * A dab worker (`dab-pool.ts`): its own instance of the compiled stamp, laying the squares of a big dab it is given, straight into the
 * stroke's squares the page shares with it; then it counts itself done. The same code as the page's (`stampWith`): the same values.
 */
import { StampViews, stampWith, type NativeLay, type NativeTexture, type NativeTip, type StampExports } from "./native-stamp";
import { runBand, type BandJob } from "./filter-band";
import { useNativeModule } from "./native-dab";

/** One square's part of the dab: its square (and its colours), the square's corner, and the part. */
export type DabPart = [tile: Float32Array, colours: Float32Array | null, bx: number, by: number, xa: number, ya: number, xb: number, yb: number];
export interface DabJob {
  /** The compiled code, sent once. */
  module?: WebAssembly.Module;
  /** The tip's table, picture colours and texture pattern when they are new (by their number; kept until another comes). */
  tables?: Array<[id: number, v: Float32Array]>;
  tip?: { kind: number; p: number[]; table: number; rgb: number };
  texture?: (Omit<NativeTexture, "v"> & { v: number }) | null;
  lay?: Omit<NativeLay, "texture">;
  dab?: [n: number, cx: number, cy: number, cos: number, sin: number, fx: number, fy: number];
  size?: number;
  parts?: DabPart[];
  /** Counted up by one when the parts are laid (−1 at the start: a part it could not lay, the page lays them all again). */
  done?: Int32Array;
  /** A band of a big filter's box (`filter-band.ts`): worked out, then its flag set (1 done, 2 could not) and the first counted up. */
  band?: BandJob;
  flag?: number;
  flags?: Int32Array;
}

let views: StampViews | null = null;
const tables = new Map<number, Float32Array>();
const scope = self as unknown as { onmessage: ((e: MessageEvent<DabJob>) => void) | null };
scope.onmessage = (e) => {
  const j = e.data;
  if (j.module) {
    views = new StampViews(new WebAssembly.Instance(j.module).exports as unknown as StampExports);
    useNativeModule(j.module); // (the filters' compiled loops too)
    (self as unknown as { postMessage(m: unknown): void }).postMessage("ready");
  }
  if (j.band && j.flags && j.flag) {
    let ok = true;
    try {
      runBand(j.band);
    } catch {
      ok = false;
    }
    Atomics.store(j.flags, j.flag, ok ? 1 : 2);
    Atomics.add(j.flags, 0, 1);
    Atomics.notify(j.flags, 0);
    return;
  }
  for (const [id, v] of j.tables ?? []) tables.set(id, v);
  if (!j.parts || !j.done || !views || !j.tip || !j.lay || !j.dab) return;
  const tip: NativeTip = { kind: j.tip.kind, p: j.tip.p, ...(j.tip.table ? { table: tables.get(j.tip.table)! } : {}), ...(j.tip.rgb ? { rgb: tables.get(j.tip.rgb)! } : {}) };
  const tex = j.texture ? ({ ...j.texture, v: tables.get(j.texture.v)! } as NativeTexture) : null;
  const lay: NativeLay = { ...j.lay, texture: tex };
  const [n, cx, cy, cos, sin, fx, fy] = j.dab;
  let ok = true;
  for (const [t, c, bx, by, xa, ya, xb, yb] of j.parts) if (!stampWith(views, tip, t, j.size!, bx, by, xa, ya, xb, yb, n, cx, cy, cos, sin, fx, fy, lay, c)) ok = false;
  if (!ok) Atomics.store(j.done, 1, 1);
  Atomics.add(j.done, 0, 1);
  Atomics.notify(j.done, 0);
};
