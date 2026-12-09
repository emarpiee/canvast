import type { TileFrame } from "../render/tile-cache";

/** Timing breakdown of one rendered frame (ms). */
export interface FrameBreakdown {
  totalMs: number;
  /** Background, grid, axes, landmarks. */
  baseMs: number;
  /** Finding and projecting the visible objects. */
  visibleMs: number;
  /** Drawing objects and overlays. */
  drawMs: number;
  visibleCount: number;
  /** Tile cache use this frame, or null when the frame was rendered directly. */
  tiles: TileFrame | null;
}

/** Rolling window of render durations (ms) for diagnostics and benchmarks. */
export class FrameStats {
  last: FrameBreakdown | null = null;
  private readonly samples: number[] = [];
  count = 0;

  constructor(private readonly capacity = 2048) {}

  record(ms: number): void {
    this.count++;
    this.samples.push(ms);
    if (this.samples.length > this.capacity) this.samples.shift();
  }

  /** The p-th percentile of the last `n` frame times. */
  recent(p: number, n = 60): number {
    const xs = this.samples.slice(-n).sort((a, b) => a - b);
    return xs.length ? xs[Math.min(xs.length - 1, Math.ceil((p / 100) * xs.length) - 1)]! : 0;
  }

  private sorted: number[] = [];
  private sortedAt = -1;
  percentile(p: number): number {
    if (this.samples.length === 0) return 0;
    // (sorted once per new frame: the readouts ask for three percentiles on every camera change, many a frame while zooming)
    if (this.sortedAt !== this.count) [this.sorted, this.sortedAt] = [[...this.samples].sort((a, b) => a - b), this.count];
    const sorted = this.sorted;
    const i = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
    return sorted[Math.max(0, i)]!;
  }

  snapshot(): number[] {
    return [...this.samples];
  }

  reset(): void {
    this.samples.length = 0;
    this.count = 0;
    this.sortedAt = -1;
  }
}
