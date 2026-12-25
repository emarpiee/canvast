import { ctxOf, makeCanvas, type Canvas, type Painting } from "./engine";
import { encodeGif } from "./gif";

/**
 * How a timelapse is exported, as the original's Recorder export: pictures a second, the finished painting shown first for a moment
 * (its result preview) and held at the end, and its longest side (0: as recorded).
 */
export interface FilmOptions {
  fps: number;
  first: number;
  last: number;
  size: number;
}
export const FILM_DEFAULTS: FilmOptions = { fps: 30, first: 2, last: 5, size: 0 };
export function cleanFilm(v: unknown): FilmOptions {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const n = (k: keyof FilmOptions, lo: number, hi: number): number => (typeof o[k] === "number" && Number.isFinite(o[k]) ? Math.max(lo, Math.min(hi, o[k] as number)) : FILM_DEFAULTS[k]);
  return { fps: Math.round(n("fps", 1, 60)), first: n("first", 0, 20), last: n("last", 0, 20), size: Math.round(n("size", 0, 4096)) };
}

/**
 * The timelapse: a picture of the painting every few strokes (not a video of the screen), at its whole size, half or a quarter
 * (`resolution` 0, 1 or 2, as the original's Original, Half, Quarter), packed (WebP at `quality`) only while the painter rests, and kept
 * with the painting. It plays in its panel, and becomes a GIF to share (under 2 MB when no size is asked for) or a video.
 */
export class Recorder {
  on = false;
  every = 4;
  resolution = 0;
  quality = 80;
  /** The pictures, packed. */
  readonly frames: Blob[] = [];
  private waiting: Canvas[] = [];
  private lastAt = 0;
  private packTimer = 0;
  /** Told when the number of pictures changes. */
  onFrames: () => void = () => undefined;

  /** Start counting from the painting's strokes now (a painting opened, or recording turned on). */
  reset(p: Painting): void {
    this.lastAt = p.strokes;
  }

  /** After a stroke: a picture when it is time. */
  afterStroke(p: Painting): void {
    if (!this.on) return;
    if (p.strokes < this.lastAt) this.lastAt = p.strokes; // (undone strokes come off the count)
    if (p.strokes - this.lastAt < this.every) return;
    this.lastAt = p.strokes;
    this.take(p);
  }

  take(p: Painting): void {
    this.waiting.push(p.picture(Math.max(64, Math.round(Math.max(p.width, p.height) / 2 ** this.resolution))));
    this.onFrames();
    clearTimeout(this.packTimer);
    this.packTimer = window.setTimeout(() => void this.pack(), 1500);
  }

  get count(): number {
    return this.frames.length + this.waiting.length;
  }

  /** Pack the pictures that wait (while the painter rests). */
  async pack(): Promise<void> {
    const list = this.waiting;
    this.waiting = [];
    for (const c of list) {
      const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/webp", this.quality / 100));
      if (b) this.frames.push(b);
    }
  }

  clear(): void {
    this.frames.length = 0;
    this.waiting = [];
    this.onFrames();
  }

  /** Picture `i` drawn (packed or waiting). */
  async picture(i: number): Promise<CanvasImageSource | null> {
    if (i < this.frames.length) return createImageBitmap(this.frames[i]!).catch(() => null);
    return this.waiting[i - this.frames.length] ?? null;
  }

  /** The pictures to show for a film of at most `most`, taken evenly, the last always in. */
  pick(most: number): number[] {
    const n = this.count;
    if (n <= most) return [...Array(n).keys()];
    return [...Array(most).keys()].map((k) => Math.round((k * (n - 1)) / (most - 1)));
  }

  /**
   * The pictures of a film in order: the finished painting first for `first` seconds, every picture (at most `most`, taken evenly), the
   * last held for `last` seconds.
   */
  private film(o: FilmOptions, most = Infinity): number[] {
    const idx = this.pick(Math.min(most, this.count)), end = this.count - 1;
    return [...Array<number>(Math.round(o.first * o.fps)).fill(end), ...idx, ...Array<number>(Math.round(o.last * o.fps)).fill(end)];
  }

  /**
   * A GIF of the timelapse at the options' pictures a second (a GIF counts in hundredths, at least 2). With no size asked for: at most
   * 300 pictures and 480 px a side, made smaller until it is under 2 MB.
   */
  async gif(o: FilmOptions = FILM_DEFAULTS): Promise<Blob | null> {
    await this.pack();
    if (!this.count) return null;
    const delay = Math.max(2, Math.round(100 / o.fps)), fps = 100 / delay;
    let most = o.size ? Infinity : 300, side = o.size || 480;
    for (;;) {
      const idx = this.film({ ...o, fps }, most);
      const first = await this.picture(idx[0]!);
      if (!first) return null;
      const w0 = (first as ImageBitmap).width, h0 = (first as ImageBitmap).height, k = Math.min(1, side / Math.max(w0, h0));
      const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
      const c = makeCanvas(w, h), x = c.getContext("2d", { willReadFrequently: true })!;
      const frames: Array<{ data: Uint8ClampedArray }> = [];
      let was = -1;
      for (const i of idx) {
        // (a picture held is the same frame again)
        if (i === was && frames.length) {
          frames.push(frames[frames.length - 1]!);
          continue;
        }
        const pic = await this.picture(i);
        if (!pic) continue;
        was = i;
        x.fillStyle = "#fff";
        x.fillRect(0, 0, w, h);
        x.drawImage(pic, 0, 0, w, h);
        frames.push({ data: x.getImageData(0, 0, w, h).data });
      }
      const bytes = encodeGif(w, h, frames, delay);
      if (o.size || bytes.length < 2_000_000 || (most <= 40 && side <= 200)) return new Blob([bytes as BlobPart], { type: "image/gif" });
      if (most > 40) most = Math.round(most * 0.6);
      else side = Math.round(side * 0.75);
    }
  }

  /** A video of the timelapse (every picture, at the options' pictures a second), as the browser makes them: MP4 where it can, else WebM. */
  async video(o: FilmOptions = FILM_DEFAULTS): Promise<Blob | null> {
    await this.pack();
    if (!this.count || typeof MediaRecorder === "undefined") return null;
    const first = await this.picture(0);
    if (!first) return null;
    const w0 = (first as ImageBitmap).width, h0 = (first as ImageBitmap).height, k = o.size ? o.size / Math.max(w0, h0) : 1;
    const w = Math.max(2, Math.round((w0 * k) / 2) * 2), h = Math.max(2, Math.round((h0 * k) / 2) * 2);
    const c = makeCanvas(w, h), x = ctxOf(c);
    const type = ["video/mp4;codecs=avc1", "video/webm;codecs=vp9", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
    if (!type) return null;
    const stream = c.captureStream(0), track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack | undefined;
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 4_000_000 });
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => void (e.data.size && parts.push(e.data));
    const done = new Promise<void>((ok) => (rec.onstop = () => ok()));
    rec.start();
    const fps = o.fps, idx = this.film(o);
    let was = -1, pic: CanvasImageSource | null = null;
    for (const i of idx) {
      // (a picture held is not read again)
      if (i !== was) (pic = await this.picture(i)), (was = i);
      x.fillStyle = "#fff";
      x.fillRect(0, 0, w, h);
      if (pic) x.drawImage(pic, 0, 0, w, h);
      track?.requestFrame();
      await new Promise((ok) => setTimeout(ok, 1000 / fps));
    }
    rec.stop();
    await done;
    return new Blob(parts, { type: type.split(";")[0] ?? type });
  }
}

export { makeCanvas };
