import { ctxOf, makeCanvas, type Canvas, type Painting } from "./engine";
import { encodeGif } from "./gif";

/**
 * The timelapse: a small picture of the painting every few strokes (not a video of the screen), a quarter of its size. Pictures are
 * packed (WebP) only while the painter rests, and kept with the painting. It plays in its panel, and becomes a GIF to share (at most
 * 30 seconds at 10 pictures a second, under 2 MB) or a whole video.
 */
export class Recorder {
  on = false;
  every = 4;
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
    this.waiting.push(p.picture(Math.max(64, Math.round(Math.max(p.width, p.height) / 4))));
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
      const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/webp", 0.85));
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

  /** A GIF of the timelapse: at most 300 pictures (30 s at 10 a second), at most 480 px a side, made smaller until it is under 2 MB. */
  async gif(): Promise<Blob | null> {
    await this.pack();
    if (!this.count) return null;
    let most = 300, side = 480;
    for (;;) {
      const idx = this.pick(most);
      const first = await this.picture(idx[0]!);
      if (!first) return null;
      const w0 = (first as ImageBitmap).width, h0 = (first as ImageBitmap).height, k = Math.min(1, side / Math.max(w0, h0));
      const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
      const c = makeCanvas(w, h), x = c.getContext("2d", { willReadFrequently: true })!;
      const frames = [];
      for (const i of idx) {
        const pic = await this.picture(i);
        if (!pic) continue;
        x.fillStyle = "#fff";
        x.fillRect(0, 0, w, h);
        x.drawImage(pic, 0, 0, w, h);
        frames.push({ data: x.getImageData(0, 0, w, h).data });
      }
      // (the last picture held a moment, so the finished painting is seen)
      for (let i = 0; i < 10 && frames.length; i++) frames.push(frames[frames.length - 1]!);
      const bytes = encodeGif(w, h, frames, 10);
      if (bytes.length < 2_000_000 || (most <= 40 && side <= 200)) return new Blob([bytes as BlobPart], { type: "image/gif" });
      if (most > 40) most = Math.round(most * 0.6);
      else side = Math.round(side * 0.75);
    }
  }

  /** A whole video of the timelapse (every picture, 10 a second), as the browser makes them: MP4 where it can, else WebM. */
  async video(): Promise<Blob | null> {
    await this.pack();
    if (!this.count || typeof MediaRecorder === "undefined") return null;
    const first = await this.picture(0);
    if (!first) return null;
    const w0 = (first as ImageBitmap).width, h0 = (first as ImageBitmap).height;
    const w = Math.round(w0 / 2) * 2, h = Math.round(h0 / 2) * 2;
    const c = makeCanvas(w, h), x = ctxOf(c);
    const type = ["video/mp4;codecs=avc1", "video/webm;codecs=vp9", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
    if (!type) return null;
    const stream = c.captureStream(0), track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack | undefined;
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 4_000_000 });
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => void (e.data.size && parts.push(e.data));
    const done = new Promise<void>((ok) => (rec.onstop = () => ok()));
    rec.start();
    const fps = 10, total = this.count + 10;
    for (let i = 0; i < total; i++) {
      const pic = await this.picture(Math.min(i, this.count - 1));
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
