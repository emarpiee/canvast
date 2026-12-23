/**
 * A closed outline's coverage, by scanlines: how much of each pixel of a w × h box (its corner at ox, oy) the outline holds, 0 to 1,
 * with the winding rule or the even-odd one; a hard edge samples each pixel's middle alone, a soft one 4 × 4 points of it.
 */
export function fillOutline(cov: Float32Array, w: number, h: number, ox: number, oy: number, pts: readonly (readonly [number, number])[], winding: boolean, hard: boolean): void {
  const n = pts.length, s = hard ? 1 : 4, add = 1 / (s * s), xs: Array<[number, number]> = [];
  if (n < 3) return;
  for (let sy = 0; sy < h * s; sy++) {
    const y = oy + (sy + 0.5) / s;
    xs.length = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[i]!, b = pts[(i + 1) % n]!;
      if ((a[1] <= y) === (b[1] <= y)) continue;
      xs.push([a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), b[1] > a[1] ? 1 : -1]);
    }
    if (xs.length < 2) continue;
    xs.sort((p, q) => p[0] - q[0]);
    const row = Math.floor(sy / s) * w;
    let wind = 0;
    for (let i = 0; i < xs.length - 1; i++) {
      wind += winding ? xs[i]![1] : 1;
      if (winding ? wind === 0 : wind % 2 === 0) continue;
      // (the sample columns whose middles fall in this span)
      const c0 = Math.max(0, Math.ceil((xs[i]![0] - ox) * s - 0.5)), c1 = Math.min(w * s, Math.ceil((xs[i + 1]![0] - ox) * s - 0.5));
      for (let c = c0; c < c1; c++) cov[row + Math.floor(c / s)]! += add;
    }
  }
}
