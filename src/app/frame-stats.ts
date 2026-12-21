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
}

/** Rolling window of render durations (ms) for diagnostics and benchmarks. */
export class FrameStats {
  last: FrameBreakdown | null = null;
  private readonly samples: number[] = [];
  private readonly drawnListeners = new Set<() => void>();
  count = 0;

  constructor(private readonly capacity = 2048) {}

  record(ms: number): void {
    this.count++;
    this.samples.push(ms);
    if (this.samples.length > this.capacity) this.samples.shift();
    for (const fn of this.drawnListeners) fn();
  }

  /** Told after each frame the canvas draws (the frame meter wakes on it: at rest nothing is drawn, so nothing is counted). */
  onDrawn(fn: () => void): () => void {
    this.drawnListeners.add(fn);
    return () => this.drawnListeners.delete(fn);
  }

  /** The p-th percentile of the last `n` frame times. */
  recent(p: number, n = 60): number {
    const xs = this.samples.slice(-n).sort((a, b) => a - b);
    return xs.length ? xs[Math.min(xs.length - 1, Math.ceil((p / 100) * xs.length) - 1)]! : 0;
  }

  percentile(p: number): number {
    if (this.samples.length === 0) return 0;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const i = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
    return sorted[Math.max(0, i)]!;
  }

  snapshot(): number[] {
    return [...this.samples];
  }

  reset(): void {
    this.samples.length = 0;
    this.count = 0;
  }
}
