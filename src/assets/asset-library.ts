import { CARD_SCALE } from "../notes/note-preview";
import type { RasterSource } from "../render/draw-objects";
import { plural } from "../doc/plural";
import { sha256Hex } from "./sha256";
import { isDataText, noteKindOf } from "../notes/note-file";
import type { OriginalStore } from "../storage/store";
import { makeThumb } from "./thumb";
import { BlankPictureError, decodeAudio, decodeVideo } from "./video";
import { GifFrames } from "./gif";
import { probeMp4 } from "./mp4-probe";
import { makeFileCardFrom } from "./adapters";
import { MAX_IMPORT_BYTES } from "../storage/disk-file";
import { externalFolder } from "../storage/external-folder";
import { artCardPicture, artFullPicture, isArtFile } from "./art-preview";
import { FILE_CARD_H, FILE_CARD_W, cardFromPicture, makeCard } from "./card";
import { describeFile, isCard, isMediaType } from "./file-kind";

/**
 * Shared, content-addressed source files. A placed image is an *instance*
 * referencing an asset by SHA-256; the original bytes are stored once no
 * matter how many instances exist, and are never modified.
 */
/**
 * A record whose bytes are a file of a folder (`ext: 1`), as stored: without its empty `blob` (thousands of stored empty files made every
 * read of the records slow; the bytes are always read from the folder). Read back, a stub's `blob` is filled in where it is used.
 */
export function storedStub(rec: AssetRecord): AssetRecord {
  const { blob: _empty, ...rest } = rec;
  return rest as AssetRecord;
}

export interface AssetRecord {
  hash: string;
  type: string;
  size: number;
  name: string;
  pixelW: number;
  pixelH: number;
  blob: Blob;
  importedAt: number;
  /** Video, audio and animated GIF: length in seconds. */
  duration?: number;
  /** Kept as a card: the browser cannot show this file (ADR 0078). Always set for files that are not pictures, video or audio. */
  card?: boolean;
  /** Animated GIF: number of frames (absent on a still GIF and on one imported before frames were read). */
  frames?: number;
  /** 1 on a stub: the bytes are a file of the library folder (ADR 0159) and `blob` is empty. `size` is the file's size. */
  ext?: 1;
  /** On a stub: the file's name in the folder (hash and extension). Absent on a stub made before names had extensions: then the hash alone. */
  file?: string;
}

/** Largest accepted import, to fail fast instead of exhausting memory. */
export { MAX_IMPORT_BYTES };

/** The long edge of an art file's card on a canvas. */
const ART_CARD_EDGE = 800;
/** A card's size for a picture, in that picture's shape; null when it does not decode. */
const shapeOfPicture = async (picture: Blob): Promise<{ w: number; h: number } | null> => {
  const bmp = await createImageBitmap(picture).catch(() => null);
  if (!bmp) return null;
  const k = ART_CARD_EDGE / Math.max(bmp.width, bmp.height);
  const shape = { w: Math.max(1, Math.round(bmp.width * k)), h: Math.max(1, Math.round(bmp.height * k)) };
  bmp.close();
  return shape;
};

export class ImportError extends Error {}

export interface ImportOutcome {
  record: AssetRecord;
  /** The bytes were already in the library: "present", or "restored" from the deleted list; null for a new original. */
  duplicate: "present" | "restored" | null;
}

/** One line for the user about files that were already in the library (null when none were). */
export function duplicateNotice(names: ReadonlyArray<{ name: string; duplicate: "present" | "restored" }>, total: number): string | null {
  if (!names.length) return null;
  const restored = names.filter((n) => n.duplicate === "restored").length;
  if (names.length === 1) {
    const n = names[0]!;
    const label = n.name ? `“${n.name}”` : "This picture";
    return n.duplicate === "restored" ? `${label} was in the deleted list and is back in your library.` : `${label} is already in your library: no second copy is stored.`;
  }
  return `${names.length} of ${plural(total, "file")} were already in your library: no second copies are stored${restored ? ` (${restored} restored from the deleted list)` : ""}.`;
}

interface Decoded extends RasterSource {
  readonly pixelW: number;
  readonly pixelH: number;
  readonly scale?: number;
  /** Memory the decoded pixels take (RGBA, 4 bytes a pixel). */
  readonly bytes: number;
  /** Last time a frame asked for it (performance.now). */
  lastUsed: number;
  /** Last time a frame was drawn from it, asked for or standing in for the copy asked for while that one is made. */
  servedAt: number;
  /** Free the decoded pixels now (an ImageBitmap is released at once; an <img> when it is collected). */
  release(): void;
}

/**
 * Decoded images are cached for drawing, which costs memory far beyond the stored file (a 1920x1080 PNG of 1 MB is
 * 8 MB decoded). They are a cache: the original stays stored and is decoded again when needed. Over the budget, the
 * least recently used ones that no recent frame asked for are released (ADR 0027).
 */
export const DEFAULT_DECODED_BUDGET = 384 * 2 ** 20;
/** Key suffix of the reduced copy of an image in the decoded cache. */
const SMALL_KEY = "@small";
/** Key of a reduced copy whose longer side is `edge` (512: "@small", 1024: "@small1024"). */
const reducedKey = (edge: number): string => (edge === SMALL_EDGE ? SMALL_KEY : `${SMALL_KEY}${edge}`);
/** The hash a decoded cache key is of (without a video's time or a reduced copy's mark). */
const baseOf = (k: string): string => k.split("#")[0]!.replace(/@small\d*$/, "");
/** The size of a note's card laid out at its own size (`hash#pWxH`, doc/model.ts rasterKey), else null. */
const pageOf = (k: string): { w: number; h: number } | null => {
  const m = /#p(\d+)x(\d+)/.exec(k);
  return m ? { w: +m[1]!, h: +m[2]! } : null;
};
/** What an object shows of its file (`hash#pWxH#v…`, doc/model.ts rasterKey), else undefined. */
const previewOf = (k: string): string | undefined => {
  const m = /#v([^@#]*)/.exec(k);
  return m ? decodeURIComponent(m[1]!) : undefined;
};
/**
 * Images are decoded at most this many at a time. Hundreds of images asking at once (a big batch placed on the canvas)
 * would otherwise decode in parallel, each briefly holding its full pixels: gigabytes for a few seconds (ADR 0030).
 */
export const MAX_DECODES = 3;
/** What the pictures being decoded at once may take, all their pixels, even when a smaller copy is what is kept. One bigger than this still goes, alone. */
const DECODING_BYTES = 400 * 2 ** 20;
/** A queued decode nothing has asked for within this many ms is dropped (the image left the view). */
const QUEUE_STALE_MS = 1500;
/** An image asked for within this many ms is in use and is never released. */
const IN_USE_MS = 1500;
/** A copy of a file not drawn from for this many ms while another copy of it was is let go when over the budget, though in use (two copies drawn in
 * one frame, the same picture shown twice at two sizes, are both kept). */
const SUPERSEDED_MS = 250;

/** `at` is the part after `#` of a decoded key: milliseconds for a video, a frame index for a GIF (doc/model.ts rasterKey). */
async function decode(blob: Blob, at = 0): Promise<CanvasImageSource & { width: number; height: number }> {
  if (blob.type.startsWith("video/")) return (await decodeVideo(blob, at / 1000)).bitmap;
  if (blob.type === "image/gif") {
    try {
      const g = new GifFrames(new Uint8Array(await blob.arrayBuffer()));
      return await createImageBitmap(new ImageData(g.frame(Math.min(at, g.count - 1)), g.width, g.height));
    } catch {
      // not a GIF this decoder reads: the browser's own picture (first frame)
    }
  }
  if (blob.type.startsWith("audio/")) return (await decodeAudio(blob)).bitmap;
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(blob);
    } catch {
      // fall back to an <img> element (e.g. SVG in some engines)
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * An image drawn small (at most SMALL_EDGE device px on its longer side) is drawn from a reduced copy of this
 * longer side, decoded straight at that size: a 1920x1080 image then costs 0.6 MB instead of 8 MB, and drawing it
 * is faster. Only images whose longer side is above SMALL_EDGE have one (ADR 0030).
 */
export const SMALL_EDGE = 512;
/**
 * A second, middle copy (ADR 0030): an image shown up to MID_EDGE device px (a long note's page, a big photo at a middle zoom)
 * is drawn from a copy of this longer side, not from all its pixels: drawing a few of those is what made panning slow.
 */
export const MID_EDGE = 1024;
/**
 * The copies a picture may be drawn from, smallest first (all its pixels past the last): each serves the picture while it takes at most its
 * longer side in device pixels on the screen. Without the bigger ones, a photo shown at half a screen held all its pixels (48 MB for 12 MP).
 */
const LEVELS = [SMALL_EDGE, MID_EDGE, 2048, 4096];

function makeSource(img: CanvasImageSource & { width: number; height: number }, fullW = img.width): Decoded {
  let scratch: HTMLCanvasElement | null = null;
  let lastKey = "";
  let lastData = new Uint8ClampedArray(0);
  return {
    source: img,
    pixelW: img.width,
    pixelH: img.height,
    ...(img.width !== fullW ? { scale: img.width / fullW } : {}),
    bytes: img.width * img.height * 4,
    lastUsed: performance.now(),
    servedAt: performance.now(),
    release() {
      scratch = null;
      lastData = new Uint8ClampedArray(0);
      (img as Partial<ImageBitmap>).close?.();
    },
    readPixels(x, y, w, h) {
      const key = `${x},${y},${w},${h}`;
      if (key === lastKey) return lastData;
      scratch ??= document.createElement("canvas");
      scratch.width = w;
      scratch.height = h;
      const ctx = scratch.getContext("2d", { willReadFrequently: true })!;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, x, y, w, h, 0, 0, w, h);
      lastData = ctx.getImageData(0, 0, w, h).data;
      lastKey = key;
      return lastData;
    },
  };
}

/**
 * The record with its GIF's frame count, counted from the file when the record lacks it (items brought in by a backup made before
 * backups carried it): without it an animated GIF would be placed as a still, with no player.
 */
export async function withGifFrames(rec: AssetRecord): Promise<AssetRecord> {
  if (rec.type !== "image/gif" || rec.card || rec.frames !== undefined) return rec;
  try {
    const g = new GifFrames(new Uint8Array(await rec.blob.arrayBuffer()));
    return g.count > 1 ? { ...rec, frames: g.count, duration: g.duration } : rec;
  } catch {
    return rec; // (a still)
  }
}

export class AssetLibrary {
  private readonly decoded = new Map<string, Decoded>();
  private readonly pending = new Set<string>();
  private readonly missing = new Set<string>();
  /** Of the missing: hidden items' encrypted files while the Hidden items are locked (drawn with a padlock). */
  private readonly locked = new Set<string>();
  /**
   * Library items that are hidden: drawn on a canvas as a padlock, unless `revealing` (the screen only: the Hidden password remembered
   * and open). What makes files (exports, copies, pattern fills, baked pictures) uses `forFiles()`, which never shows them.
   */
  private hidden = new Set<string>();
  /** Hidden items' pictures are drawn on the screen (see `hidden`). */
  revealing = false;
  /** Originals the browser could not decode at a reduced size. */
  private readonly noReduced = new Set<string>();
  private readonly memoryOnly = new Map<string, AssetRecord>();
  private budget = DEFAULT_DECODED_BUDGET;
  private running = 0;
  maxRunning = 0;
  private readonly queue = new Map<string, { hash: string; edge: number; wanted: number }>();
  private decodingBytes = 0;
  private readonly decodeWaiters: Array<() => void> = [];
  private lastEvictCheck = 0;

  constructor(
    private readonly store: OriginalStore | null,
    private readonly onReady: () => void,
  ) {
    if (store) store.onNotice = (text) => this.onNotice?.(text);
  }

  /** Told once when storage is nearly full (set by the app, which shows it as a notice). */
  onNotice: ((text: string) => void) | null = null;
  /** Told when an item's entry is stored (an import, a new version): what was read of the library is old. */
  onStored: (() => void) | null = null;

  /** Import a file: hash, decode (validates it is an image), store once. */
  async importFile(file: Blob & { name?: string }): Promise<AssetRecord> {
    return (await this.importFileDetailed(file)).record;
  }

  /**
   * Like `importFile`, and says whether these bytes were already in the library: "present" (nothing stored again) or
   * "restored" (it had been deleted from the library and is back).
   */
  /**
   * A file of the workspace folder too big to read into the page (desktop build): taken in where it lies as a card (its name, kind and
   * size), from its SHA-256 read in the main process. It opens in the system's app for its kind.
   * shortcut: a card only, no picture or playback; serve the file to the page from disk to show or play it.
   */
  /** Set in the desktop build: a file too big to read into the page, into the workspace folder. `path` is null when the library has that content already. */
  bigImport: ((file: Blob & { name?: string }) => Promise<{ hash: string; path: string | null }>) | null = null;

  async importLargeFound(name: string, type: string, size: number, hash: string, at: string): Promise<ImportOutcome> {
    const existing = await this.record(hash);
    if (existing) return { record: existing, duplicate: "present" };
    // (an art file's card has the shape of the picture it keeps, read from its file a part at a time)
    const parts = isArtFile(name) ? await externalFolder.fileOf({ hash, size, file: at, blob: new Blob([]) }) : null;
    const art = parts && (await artCardPicture(parts, name).catch(() => null));
    const shape = art && (await shapeOfPicture(art));
    const record: AssetRecord = { hash, type, size, name, pixelW: shape ? shape.w : FILE_CARD_W, pixelH: shape ? shape.h : FILE_CARD_H, blob: new Blob([]), importedAt: Date.now(), card: true, file: at };
    if (this.store) await this.save(record, true);
    else this.memoryOnly.set(hash, record);
    this.onReady();
    return { record, duplicate: null };
  }

  async importFileDetailed(file: Blob & { name?: string }, keepDecoded = true, /** A file of the workspace folder, kept where it is (desktop build). */ at?: string, /** Its bytes' SHA-256, when the caller has just worked it out (a painting saved): not worked out again. */ known?: string): Promise<ImportOutcome> {
    if (file.size > MAX_IMPORT_BYTES) {
      // (the desktop build copies it into the workspace folder a part at a time, and takes it in where it lies)
      if (at || !this.bigImport) throw new ImportError(`file is larger than ${MAX_IMPORT_BYTES / 2 ** 20} MiB`);
      const big = await this.bigImport(file);
      return this.importLargeFound(file.name ?? "", file.type || "application/octet-stream", file.size, big.hash, big.path ?? "");
    }
    const type = file.type || "application/octet-stream";
    const bytes = await file.arrayBuffer();
    const hash = known ?? (await sha256Hex(bytes));
    const existing = await this.record(hash);
    if (existing) {
      const state = this.store ? await this.store.entryState(hash) : undefined;
      // Another note with the same words (an empty template, say) is a note of its own: one line more at its end, as an item is its bytes.
      if (!at && state === "active" && file.name && file.name !== existing.name && noteKindOf(file.name) && !isDataText(file.name)) return this.importFileDetailed(new File([bytes, "\n"], file.name, { type: file.type }), keepDecoded);
      const duplicate: ImportOutcome["duplicate"] = state && state !== "active" ? "restored" : "present";
      const had = this.decoded.has(hash);
      if (keepDecoded || Math.max(existing.pixelW, existing.pixelH) <= SMALL_EDGE) await this.ensureDecoded(existing);
      this.missing.delete(hash);
      if (!had) this.onReady(); // e.g. a missing original restored: redraw what showed its placeholder
      if (this.store) await this.save(existing, false);
      return { record: existing, duplicate };
    }
    let img!: CanvasImageSource & { width: number; height: number };
    let duration: number | undefined;
    let frames: number | undefined;
    let size: { w: number; h: number } | undefined;
    // Anything the browser cannot show (a 3D model, a document, a picture or sound of a format it cannot read) is kept as it is
    // and shown as a card with its extension, name and kind (ADR 0078).
    let carded = false;
    const asCard = async (): Promise<void> => {
      carded = true;
      // An art file's card is the picture it keeps, in that picture's shape.
      const art = isArtFile(file.name ?? "") ? await artCardPicture(file, file.name ?? "").catch(() => null) : null;
      const shape = art && (await shapeOfPicture(art));
      if (art && shape) {
        size = shape;
        img = await cardFromPicture(art, size);
        duration = undefined;
        return;
      }
      img = await makeFileCardFrom(file.name ?? "", describeFile(file.name ?? "", type).chip, async () => new Uint8Array(bytes.slice(0)));
      size = { w: img.width, h: img.height }; // (400 × 300, but a note's page is as tall as the note)
      duration = undefined;
    };
    if (!isMediaType(type)) await asCard();
    else {
      try {
        if (type.startsWith("video/") || type.startsWith("audio/")) {
          try {
            const m = type.startsWith("video/") ? await decodeVideo(file) : await decodeAudio(file);
            img = m.bitmap;
            duration = m.duration;
          } catch (e) {
            // A video this browser cannot decode is still kept (for another browser or player), as a card of its own shape.
            const pr = type.startsWith("video/") ? probeMp4(new Uint8Array(bytes)) : null;
            if (!pr) {
              if (!(e instanceof BlankPictureError)) throw e;
              img = e.result.bitmap; // nothing better to show than the flat picture
              duration = e.result.duration;
            } else {
              img = await makeCard(pr.w, pr.h, pr.codec);
              duration = pr.duration;
              size = { w: pr.w, h: pr.h };
            }
          }
        } else {
          img = await decode(file);
          if (!(img.width >= 1 && img.height >= 1)) throw new Error("no pixels"); // e.g. an SVG with no size: kept as a card
        }
        if (type === "image/gif") {
          try {
            const g = new GifFrames(new Uint8Array(bytes));
            if (g.count > 1) {
              frames = g.count;
              duration = g.duration;
            }
          } catch {
            // shown as a still
          }
        }
      } catch {
        await asCard();
      }
    }
    const record: AssetRecord = {
      hash,
      type,
      size: file.size,
      name: file.name ?? "",
      pixelW: size?.w ?? img.width,
      pixelH: size?.h ?? img.height,
      blob: new Blob([bytes], { type }),
      importedAt: Date.now(),
      ...(duration !== undefined ? { duration } : {}),
      ...(frames !== undefined ? { frames } : {}),
      ...(carded ? { card: true } : {}),
      ...(at ? { file: at } : {}),
    };
    if (record.pixelW < 1 || record.pixelH < 1) throw new ImportError("image has no pixels");
    if (this.store) await this.save(record, true);
    else this.memoryOnly.set(hash, record);
    if (keepDecoded || Math.max(record.pixelW, record.pixelH) <= SMALL_EDGE) this.decoded.set(hash, makeSource(img, record.pixelW));
    else (img as Partial<ImageBitmap>).close?.(); // part of a big batch: it is decoded again, reduced, when it is drawn
    this.evict();
    this.missing.delete(hash);
    this.onReady(); // redraw any placeholder of this original (a restored missing asset)
    return { record, duplicate: null };
  }

  /** Store the original (when new) and its library entry; a new one gets its thumbnail made in the background. */
  private async save(record: AssetRecord, writeBytes: boolean): Promise<void> {
    await this.store!.put(record, writeBytes);
    this.onStored?.();
    if (writeBytes) this.queueThumb(record);
  }

  private thumbQueue: Promise<void> = Promise.resolve();
  /** Make the new asset's thumbnail in the background, one at a time (a big import must not decode them all at once). */
  private queueThumb(record: AssetRecord): void {
    const store = this.store!;
    this.thumbQueue = this.thumbQueue
      .then(async () => {
        const t = await makeThumb(record);
        if (t && !noteKindOf(record.name)) await store.putThumb(t); // (a note's follows the preview look: made when shown)
      })
      .catch(() => undefined); // derived data: made again when the library is viewed
  }

  /** Decoded images held: how many, how many bytes, and the budget. */
  stats(): { count: number; bytes: number; budget: number } {
    let bytes = 0;
    for (const d of this.decoded.values()) bytes += d.bytes;
    return { count: this.decoded.size, bytes, budget: this.budget };
  }

  /** Decodes waiting for a slot and decodes running now. */
  decodeLoad(): { queued: number; running: number } {
    return { queued: this.queue.size, running: this.running };
  }

  /** Let go of every decoded image not drawn in the last moment (the canvas is left for the Library or Settings): they are decoded again when drawn. */
  releaseIdle(now = performance.now()): void {
    for (const [hash, d] of [...this.decoded.entries()]) {
      if (now - d.lastUsed <= IN_USE_MS) continue;
      this.decoded.delete(hash);
      d.release();
    }
  }

  /**
   * At rest: let go of every decoded picture but every copy of the files of `files`, and the copies of `copies`
   * (each picture on the screen at the size it is shown: a photo zoomed in on and out again held all its pixels beside its small copy; while
   * that copy is still being made, the one drawn last instead). Any other is decoded again when drawn (B125).
   */
  releaseExcept(files: ReadonlySet<string>, copies: ReadonlySet<string> = new Set()): void {
    const last = new Map<string, Decoded>();
    for (const c of copies) if (!this.decoded.has(c)) for (const [key, d] of this.decoded) if (baseOf(key) === baseOf(c) && d.servedAt > (last.get(c)?.servedAt ?? -Infinity)) last.set(c, d);
    const kept = new Set(last.values());
    for (const [key, d] of [...this.decoded.entries()]) {
      if (files.has(baseOf(key)) || copies.has(key) || kept.has(d)) continue; // (at rest nothing was drawn for a while: none is in use)
      this.decoded.delete(key);
      d.release();
    }
  }

  setBudget(bytes: number): void {
    this.budget = bytes;
    this.evict();
  }

  /**
   * Release the least recently used decoded images, not those in use, until the rest fits the budget. True when it is still over the
   * budget with images in use a moment ago, which may be let go once they are idle (the caller looks again then).
   */
  evict(now = performance.now()): boolean {
    this.lastEvictCheck = now;
    let bytes = this.stats().bytes;
    if (bytes <= this.budget) return false;
    // (a zoom passes a picture through each of its copies in a moment: those passed are let go, though drawn a moment ago; a copy standing in
    // for the one asked for is not in use, but the last one a file was drawn from stays until the one asked for is made)
    const newest = new Map<string, number>(), served = new Map<string, Decoded>();
    for (const [k, d] of this.decoded) {
      const b = baseOf(k);
      newest.set(b, Math.max(newest.get(b) ?? -Infinity, d.lastUsed));
      if (d.servedAt > (served.get(b)?.servedAt ?? -Infinity)) served.set(b, d);
    }
    const idle = [...this.decoded.entries()]
      .filter(([k, d]) => (now - d.lastUsed > IN_USE_MS || d.lastUsed < newest.get(baseOf(k))! - SUPERSEDED_MS) && !(served.get(baseOf(k)) === d && now - d.servedAt <= IN_USE_MS))
      .sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    for (const [hash, d] of idle) {
      if (bytes <= this.budget) break;
      this.decoded.delete(hash);
      d.release();
      bytes -= d.bytes;
    }
    return bytes > this.budget && [...this.decoded.values()].some((d) => now - d.servedAt <= IN_USE_MS);
  }

  /** Put a picture under a decoded key: what a player showed when it paused, so the canvas draws exactly that. */
  setPoster(key: string, bmp: ImageBitmap): void {
    this.decoded.get(key)?.release();
    this.decoded.set(key, makeSource(bmp));
    this.evict();
    this.onReady();
  }

  /** An item's custom thumbnail, for its file card on a canvas (null: none, or one that must not show here). Set by the app. */
  customPicture: ((hash: string) => Promise<Blob | null>) | null = null;
  /** An art file's card on a canvas from its whole merged picture (else the small one it keeps). */
  artFullSize: () => boolean = () => false;

  /** Drop the decoded copy of an erased original (after garbage collection). */
  forget(hash: string): void {
    for (const k of [...this.decoded.keys()]) {
      if (k === hash || k.startsWith(hash + "#") || baseOf(k) === hash) {
        this.decoded.get(k)?.release();
        this.decoded.delete(k);
      }
    }
    for (const set of [this.missing, this.locked]) for (const k of [...set]) if (k === hash || k.startsWith(hash + "#")) set.delete(k);
  }

  /** Forget every missing hash so the next draw retries (the library folder came back, the hidden items were opened). */
  retryAll(): void {
    this.missing.clear();
    this.locked.clear();
    this.onReady();
  }

  /** The hidden items were locked: their decoded pictures leave memory, and draw as locked. */
  async dropLocked(): Promise<void> {
    if (!this.store) return;
    const bases = new Set([...this.decoded.keys()].map((k) => baseOf(k)));
    for (const h of bases) if (await this.store.locked(h)) this.forget(h);
    this.onReady();
  }

  isLocked(hash: string): boolean {
    return this.locked.has(hash) || (!this.revealing && this.hidden.has(baseOf(hash)));
  }

  /** Show hidden items' pictures on the screen, or not (their decoded pictures leave memory when not). */
  reveal(on: boolean): void {
    if (on === this.revealing) return;
    this.revealing = on;
    if (!on) for (const h of this.hidden) this.forget(h);
    this.onReady();
  }

  /**
   * The same library for what makes a file or a copy (exports, the clipboard, pattern fills, baked pictures): hidden items are a padlock
   * there whatever is shown on the screen, so nothing readable of them leaves the app.
   */
  forFiles(): AssetLibrary {
    const hidden = (h: string): boolean => this.hidden.has(baseOf(h));
    return new Proxy(this, {
      get: (t, k) => {
        if (k === "get") return (h: string, ...rest: [number?, number?]) => (hidden(h) ? null : t.get(h, ...rest));
        if (k === "isLocked") return (h: string) => hidden(h) || t.isLocked(h);
        const v = Reflect.get(t, k, t) as unknown;
        return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(t) : v;
      },
    });
  }

  /** Whether this original is a hidden item's (its picture is not shown outside the library). */
  isHidden(hash: string): boolean {
    return this.hidden.has(hash);
  }

  /** The hidden items now: the newly hidden leave memory, the shown again are read. True when anything changed (tiles must be drawn again). */
  setHidden(hashes: ReadonlySet<string>): boolean {
    const changed = hashes.size !== this.hidden.size || [...hashes].some((h) => !this.hidden.has(h));
    if (!changed) return false;
    const was = this.hidden;
    this.hidden = new Set(hashes);
    for (const h of hashes) if (!was.has(h)) this.forget(h);
    for (const h of was) if (!hashes.has(h)) this.retry(h);
    this.onReady();
    return true;
  }

  /** Forget that a hash was missing so the next draw retries (after a restore). */
  retry(hash: string): void {
    this.missing.delete(hash);
  }

  async record(hash: string): Promise<AssetRecord | undefined> {
    return this.store ? this.store.get(hash) : this.memoryOnly.get(hash);
  }

  /** Names changed (ADR 0085): the cards drawn from them are made again, here and on the canvas. */
  renamed(hashes: readonly string[]): void {
    for (const h of hashes) this.forget(h);
    this.onReady();
  }

  /**
   * Decoded source if ready; otherwise starts loading and returns null. `shownPx` is how many pixels of what it is drawn into (device
   * pixels on the screen, fewer in a coarse preview) the image's longer side takes and `edge` its longer side in source pixels: a big image shown small is served from a
   * reduced copy (made without decoding the whole image), and while the copy wanted is not ready the other one is used.
   */
  get(hash: string, shownPx = Infinity, edge = 0): RasterSource | null {
    const now = performance.now();
    if (!this.revealing && this.hidden.has(hash.split("#")[0]!)) return null;
    const { level, wanted, pick } = this.pickOf(hash, shownPx, edge);
    if (pick) {
      pick.servedAt = now;
      if (pick === wanted) pick.lastUsed = now;
      if (now - this.lastEvictCheck > 500) this.evict(now); // images that fell idle since the last load
    }
    if (!wanted && !this.missing.has(hash)) this.request(hash, level, now);
    return pick ?? null;
  }

  /** The copy a picture shown so large should be drawn from, and the one there is. */
  private pickOf(hash: string, shownPx: number, edge: number): { level: ReturnType<AssetLibrary["levelOf"]>; wanted: Decoded | undefined; pick: Decoded | undefined } {
    const level = this.levelOf(hash, shownPx, edge);
    const wanted = this.decoded.get(level ? hash + reducedKey(level) : hash);
    // (while the copy wanted is not ready, another serves: the nearest bigger one, else any)
    const others = [...LEVELS.filter((l) => level && l > level), 0, ...LEVELS.filter((l) => !level || l < level).reverse()].filter((l) => l !== level).map((l) => this.decoded.get(l ? hash + reducedKey(l) : hash));
    // (a note's card at a size not drawn yet, being resized: its picture at another size serves meanwhile)
    return { level, wanted, pick: wanted ?? others.find(Boolean) ?? (pageOf(hash) ? this.anyPage(baseOf(hash)) : undefined) };
  }

  private anyPage(base: string): Decoded | undefined {
    for (const [k, d] of this.decoded) if (baseOf(k) === base && pageOf(k)) return d;
    return undefined;
  }

  /** The key of the copy `get` serves for this size (made or not). */
  wantedKey(hash: string, shownPx = Infinity, edge = 0): string {
    const level = this.levelOf(hash, shownPx, edge);
    return level ? hash + reducedKey(level) : hash;
  }

  /** Whether the copy `get` should serve for this size is ready (not a stopgap or a placeholder): tiles drawn before this must be redrawn. */
  wantedReady(hash: string, shownPx = Infinity, edge = 0): boolean {
    return this.decoded.has(this.wantedKey(hash, shownPx, edge));
  }

  /** Which copy serves an image shown `shownPx` px (its longer side, in the pixels it is drawn in; `edge` in source pixels): the smallest of LEVELS that covers it, or all of it (0). */
  private levelOf(hash: string, shownPx: number, edge: number): number {
    if (this.noReduced.has(hash)) return 0;
    return LEVELS.find((l) => edge > l && shownPx <= l) ?? 0;
  }

  isMissing(hash: string): boolean {
    return this.missing.has(hash);
  }

  /** The picture of a file shown as a card, at `size` (its own, or a reduced copy's): a custom thumbnail, or the file's own card (a note's page). */
  private async cardOf(rec: AssetRecord, size = { w: rec.pixelW, h: rec.pixelH }, /** A note's page width (a smaller copy keeps the full card's). */ layoutW?: number, /** What this object shows of the file. */ preview?: string): Promise<ImageBitmap> {
    // A custom thumbnail stands for a file card on a canvas too (never a hidden one: see `customPicture`).
    // (and an art file's card shows the picture the file keeps)
    // (an art file's: the small picture it keeps, or its whole merged one: Settings > Performance > Art file pictures)
    const art = (file: Blob): Promise<Blob | null> => (this.artFullSize() ? artFullPicture(file, rec.name) : artCardPicture(file, rec.name));
    const own = preview ? null : (await this.customPicture?.(rec.hash).catch(() => null)) ?? (isArtFile(rec.name) ? await art(await externalFolder.fileOf(rec)) : null);
    if (own) {
      try {
        return await cardFromPicture(own, size);
      } catch {
        // (a picture that does not decode: the file's own card)
      }
    }
    return makeFileCardFrom(rec.name, describeFile(rec.name, rec.type).chip, async () => new Uint8Array(await rec.blob.arrayBuffer()), { size, hash: rec.hash, layoutW, preview, fileSize: rec.blob.size, blob: rec.blob });
  }

  /** `key` is the hash, or `hash#ms` for the picture of a video at a time (doc/model.ts rasterKey). */
  private async ensureDecoded(rec: AssetRecord, key = rec.hash): Promise<void> {
    if (!this.decoded.has(key)) {
      const ms = key.includes("#") ? Number(key.slice(key.indexOf("#") + 1)) : 0;
      let img: CanvasImageSource & { width: number; height: number };
      const page = pageOf(key);
      const card = (): Promise<ImageBitmap> => this.cardOf(rec, page ?? undefined, undefined, previewOf(key));
      try {
        img = isCard(rec) ? await card() : await decode(rec.blob, ms);
      } catch (e) {
        if (!rec.type.startsWith("video/")) img = await card();
        else {
          const pr = probeMp4(new Uint8Array(await rec.blob.arrayBuffer()));
          if (!pr) {
            if (!(e instanceof BlankPictureError)) img = await card();
            else img = e.result.bitmap;
          } else img = await makeCard(pr.w, pr.h, pr.codec);
        }
      }
      if (this.decoded.has(key)) {
        (img as Partial<ImageBitmap>).close?.(); // a player put the picture it showed here meanwhile (setPoster): that one wins
        return;
      }
      this.decoded.set(key, makeSource(img, page?.w ?? rec.pixelW));
      this.evict();
    }
  }

  /** Ask for a decode: queued, and run when one of the few decode slots is free (the most recently asked first). */
  private request(hash: string, edge: number, now: number): void {
    const key = hash + (edge ? reducedKey(edge) : "");
    const q = this.queue.get(key);
    if (q) {
      q.wanted = now; // still in view: keep its place
      return;
    }
    if (this.pending.has(key)) return;
    this.pending.add(key);
    this.queue.set(key, { hash, edge, wanted: now });
    this.pump();
  }

  private pump(): void {
    const now = performance.now();
    while (this.running < MAX_DECODES && this.queue.size) {
      let bestKey = "";
      let best = -Infinity;
      for (const [k, q] of this.queue) {
        if (now - q.wanted > QUEUE_STALE_MS) {
          this.queue.delete(k); // left the view while waiting: forget it (it is asked for again if it comes back)
          this.pending.delete(k);
        } else if (q.wanted > best) {
          best = q.wanted;
          bestKey = k;
        }
      }
      const q = this.queue.get(bestKey);
      if (!q) return;
      this.queue.delete(bestKey);
      this.running++;
      this.maxRunning = Math.max(this.maxRunning, this.running);
      void this.load(q.hash, q.edge).finally(() => {
        this.running--;
        this.pump();
      });
    }
  }

  /** Wait until this picture's pixels fit beside what is being decoded, and count them: returns what was counted. */
  private async decodeRoom(rec: AssetRecord): Promise<number> {
    const cost = rec.pixelW * rec.pixelH * 4;
    while (this.decodingBytes > 0 && this.decodingBytes + cost > DECODING_BYTES) await new Promise<void>((go) => this.decodeWaiters.push(go));
    this.decodingBytes += cost;
    return cost;
  }

  private async load(hash: string, edge = 0): Promise<void> {
    const key = hash + (edge ? reducedKey(edge) : "");
    let cost = 0;
    try {
      const rec = await this.record(hash.split("#")[0]!);
      if (!rec) {
        this.missing.add(hash);
        if (await this.store?.locked(hash.split("#")[0]!)) this.locked.add(hash);
      } else if (edge && Math.max(...Object.values(pageOf(hash) ?? { w: rec.pixelW, h: rec.pixelH })) > edge) {
        cost = await this.decodeRoom(rec);
        await this.ensureReduced(rec, edge, hash);
      } else {
        cost = await this.decodeRoom(rec);
        // (asked for smaller than it is: the whole of it serves from now on, or the copy asked for would never come and the view would keep drawing)
        if (edge) this.noReduced.add(hash);
        await this.ensureDecoded(rec, hash);
      }
    } catch {
      this.missing.add(hash);
    } finally {
      this.decodingBytes -= cost;
      for (const go of this.decodeWaiters.splice(0)) go();
      this.pending.delete(key);
      this.onReady();
    }
  }

  /** A reduced copy (longer side `edge`), decoded straight from the stored bytes at that size. */
  private async ensureReduced(rec: AssetRecord, edge = SMALL_EDGE, of = rec.hash): Promise<void> {
    const key = of + reducedKey(edge);
    if (this.decoded.has(key)) return;
    const full = pageOf(of) ?? { w: rec.pixelW, h: rec.pixelH };
    const s = edge / Math.max(full.w, full.h);
    let bmp: ImageBitmap;
    try {
      // A card (a long note's page) is drawn at the smaller size itself, laid out as the full card is: its file is no picture to decode smaller.
      bmp = isCard(rec) ? await this.cardOf(rec, { w: Math.max(1, Math.round(full.w * s)), h: Math.max(1, Math.round(full.h * s)) }, full.w / CARD_SCALE, previewOf(of)) : await createImageBitmap(rec.blob, { resizeWidth: Math.max(1, Math.round(rec.pixelW * s)), resizeHeight: Math.max(1, Math.round(rec.pixelH * s)), resizeQuality: "medium" });
    } catch {
      this.noReduced.add(rec.hash); // this browser cannot decode at a size: use the full image from now on
      this.noReduced.add(of); // (asked for by its own key: without this the copy would be asked for without end)
      return this.ensureDecoded(rec, of);
    }
    this.decoded.set(key, makeSource(bmp, full.w));
    this.evict();
  }
}
