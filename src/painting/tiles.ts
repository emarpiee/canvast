/**
 * Versions of a layer's squares (tiles of 64 × 64 px, as the original keeps them: a stroke or a line keeps little more than its own
 * pixels). A layer keeps, for each square that has paint, the version it has now; a version
 * is kept once, however many holders need it (the layer, undo, redo, a checkpoint), and let go when none does. So undo stores only the
 * squares a stroke touched, and a checkpoint is a list of version numbers that costs nothing until the layer changes.
 *
 * The bank holds any kind of picture (`T`): the app's are canvases; the unit tests use plain values.
 */
export const TILE = 64;

/** A square's key: its column and row. */
export const tileKey = (tx: number, ty: number): string => `${tx},${ty}`;
export const tileOf = (key: string): [number, number] => {
  const [a, b] = key.split(",");
  return [Number(a), Number(b)];
};

/** The keys of the squares a box (in px, ends excluded) touches, inside a painting of w × h. */
export function tilesIn(x0: number, y0: number, x1: number, y1: number, w: number, h: number): string[] {
  const out: string[] = [];
  const cx0 = Math.max(0, Math.floor(x0 / TILE)), cy0 = Math.max(0, Math.floor(y0 / TILE));
  const cx1 = Math.min(Math.ceil(w / TILE) - 1, Math.floor((x1 - 1) / TILE)), cy1 = Math.min(Math.ceil(h / TILE) - 1, Math.floor((y1 - 1) / TILE));
  for (let ty = cy0; ty <= cy1; ty++) for (let tx = cx0; tx <= cx1; tx++) out.push(tileKey(tx, ty));
  return out;
}

/** A layer's squares: key → version (a square with no entry is empty). */
export type TileMap = Map<string, number>;

export class TileBank<T> {
  private next = 1;
  private readonly items = new Map<number, { pic: T; refs: number }>();
  /** The bytes of every version held now (by `sizeOf`). */
  bytes = 0;
  constructor(
    private readonly dispose: (pic: T) => void = () => undefined,
    private readonly sizeOf: (pic: T) => number = () => 0,
  ) {}
  /** Keep a picture as a new version (held once). */
  add(pic: T): number {
    const id = this.next++;
    this.items.set(id, { pic, refs: 1 });
    this.bytes += this.sizeOf(pic);
    return id;
  }
  /** The bytes of the versions a map holds. */
  bytesOf(map: TileMap): number {
    let n = 0;
    for (const v of map.values()) {
      const it = this.items.get(v);
      if (it) n += this.sizeOf(it.pic);
    }
    return n;
  }
  get(id: number): T | undefined {
    return this.items.get(id)?.pic;
  }
  hold(id: number | undefined): void {
    if (id === undefined) return;
    const it = this.items.get(id);
    if (it) it.refs++;
  }
  release(id: number | undefined): void {
    if (id === undefined) return;
    const it = this.items.get(id);
    if (!it) return;
    if (--it.refs <= 0) {
      this.items.delete(id);
      this.bytes -= this.sizeOf(it.pic);
      this.dispose(it.pic);
    }
  }
  holdAll(map: TileMap): void {
    for (const v of map.values()) this.hold(v);
  }
  releaseAll(map: TileMap): void {
    for (const v of map.values()) this.release(v);
  }
  get size(): number {
    return this.items.size;
  }
}

/** The squares two maps hold differently: each key with the version in `a` and in `b` (undefined: empty there). */
export function tileDiff(a: TileMap, b: TileMap): Array<{ key: string; from: number | undefined; to: number | undefined }> {
  const out: Array<{ key: string; from: number | undefined; to: number | undefined }> = [];
  for (const [k, v] of a) if (b.get(k) !== v) out.push({ key: k, from: v, to: b.get(k) });
  for (const [k, v] of b) if (!a.has(k)) out.push({ key: k, from: undefined, to: v });
  return out;
}
