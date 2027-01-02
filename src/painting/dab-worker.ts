/**
 * A dab worker (`dab-pool.ts`): its own instance of the compiled stamp, laying the squares of a big dab it is given, straight into the
 * stroke's squares the page shares with it; then it counts itself done. The same code as the page's (`stampWith`): the same values.
 */
import { packSquares, type PackDone, type PackJob } from "./kra-pack";
import { crc32 } from "./crc32";
import { StampViews, stampWith, type NativeLay, type NativeTexture, type NativeTip, type StampExports } from "./native-stamp";

/** One square's part of the dab: its square (and its colours), the square's corner, and the part. */
export type DabPart = [tile: Float32Array, colours: Float32Array | null, bx: number, by: number, xa: number, ya: number, xb: number, yb: number];
export interface DabJob {
  /** The compiled code, sent once. */
  module?: WebAssembly.Module;
  /** The tip's table, picture colours and texture pattern when they are new (by their number; kept until another comes). */
  tables?: Array<[id: number, v: Float32Array]>;
  /** Those to let go of, by number. */
  drop?: number[];
  tip?: { kind: number; p: number[]; table: number; rgb: number };
  texture?: (Omit<NativeTexture, "v"> & { v: number }) | null;
  lay?: Omit<NativeLay, "texture">;
  dab?: [n: number, cx: number, cy: number, cos: number, sin: number, fx: number, fy: number];
  size?: number;
  parts?: DabPart[];
  /** Shared with the page and the other helpers: [squares laid, 1 when one could not be, the next square to take]. */
  done?: Int32Array;
}

let views: StampViews | null = null;
const tables = new Map<number, Float32Array>();
const scope = self as unknown as { onmessage: ((e: MessageEvent<DabJob>) => void) | null };
scope.onmessage = (e) => {
  const j = e.data as DabJob & { pack?: PackJob };
  // (a save helper's job (save-pool.ts): squares packed as the original's tiles, sent back)
  if (j.pack) {
    const post = (self as unknown as { postMessage(m: PackDone, t?: Transferable[]): void }).postMessage.bind(self);
    try {
      const out = packSquares(j.pack.squares, j.pack.kind);
      let crc = 0;
      for (const o of out) crc = crc32(o, crc);
      post({ pack: j.pack.id, out, crc }, out.map((o) => o.buffer as ArrayBuffer));
    } catch (err) {
      post({ pack: j.pack.id, error: String(err) });
    }
    return;
  }
  if (j.module) views = new StampViews(new WebAssembly.Instance(j.module).exports as unknown as StampExports);
  for (const [id, v] of j.tables ?? []) tables.set(id, v);
  for (const id of j.drop ?? []) tables.delete(id);
  if (!j.parts || !j.done || !views || !j.tip || !j.lay || !j.dab) return;
  const tip: NativeTip = { kind: j.tip.kind, p: j.tip.p, ...(j.tip.table ? { table: tables.get(j.tip.table)! } : {}), ...(j.tip.rgb ? { rgb: tables.get(j.tip.rgb)! } : {}) };
  const tex = j.texture ? ({ ...j.texture, v: tables.get(j.texture.v)! } as NativeTexture) : null;
  const lay: NativeLay = { ...j.lay, texture: tex };
  const [n, cx, cy, cos, sin, fx, fy] = j.dab;
  // (the next square no one took yet, until none is left: one laid by whoever is free)
  for (let i = Atomics.add(j.done, 2, 1); i < j.parts.length; i = Atomics.add(j.done, 2, 1)) {
    const [t, c, bx, by, xa, ya, xb, yb] = j.parts[i]!;
    if (!stampWith(views, tip, t, j.size!, bx, by, xa, ya, xb, yb, n, cx, cy, cos, sin, fx, fy, lay, c)) Atomics.store(j.done, 1, 1);
    Atomics.add(j.done, 0, 1);
  }
};
