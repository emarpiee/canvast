/**
 * Px smudged in place by a round brush along a line, as a finger does on wet paint: `soften` blurs what it goes over, else its colours are
 * pulled along. What the brush did not reach is cleared, so the result lies over what it was made from. False: the brush met nothing.
 */
export function smudged(d: Uint8ClampedArray, w: number, h: number, line: ReadonlyArray<readonly number[]>, radius: number, strength: number, soften: boolean): boolean {
  // (colours weighed by how opaque they are: a clear px lends no colour)
  const px = new Float32Array(d.length), met = new Uint8Array(w * h), step = Math.max(1, radius / 6), r = Math.ceil(radius), side = 2 * r + 3, was = new Float32Array(side * side * 4);
  let some = false;
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3]! / 255; px[i] = d[i]! * a; px[i + 1] = d[i + 1]! * a; px[i + 2] = d[i + 2]! * a; px[i + 3] = d[i + 3]!; some ||= a > 0; }
  if (!some) return false;
  const stamp = (cx: number, cy: number, dx: number, dy: number): void => {
    const x0 = Math.floor(cx) - r - 1, y0 = Math.floor(cy) - r - 1, reach = Math.max(1, Math.round(radius / 12));
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) { const i = (Math.min(h - 1, Math.max(0, y0 + y)) * w + Math.min(w - 1, Math.max(0, x0 + x))) * 4, j = (y * side + x) * 4; for (let k = 0; k < 4; k++) was[j + k] = px[i + k]!; }
    const at = (x: number, y: number, k: number): number => {
      const X = Math.min(side - 1.001, Math.max(0, x)), Y = Math.min(side - 1.001, Math.max(0, y)), a = Math.floor(X), b = Math.floor(Y), u = X - a, v = Y - b, j = (b * side + a) * 4 + k;
      return (was[j]! * (1 - u) + was[j + 4]! * u) * (1 - v) + (was[j + side * 4]! * (1 - u) + was[j + side * 4 + 4]! * u) * v;
    };
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const X = x0 + x, Y = y0 + y, far = ((X + 0.5 - cx) ** 2 + (Y + 0.5 - cy) ** 2) / (radius * radius);
      if (far >= 1 || X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const i = Y * w + X, m = strength * (1 - far) ** 1.5;
      met[i] = 1;
      for (let k = 0; k < 4; k++) {
        const to = soften ? (2 * at(x, y, k) + at(x - reach, y, k) + at(x + reach, y, k) + at(x, y - reach, k) + at(x, y + reach, k)) / 6 : at(x - dx, y - dy, k);
        px[i * 4 + k]! += (to - px[i * 4 + k]!) * m;
      }
    }
  };
  if (line.length === 1) stamp(line[0]![0]!, line[0]![1]!, 0, 0);
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!, n = Math.max(1, Math.ceil(Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!) / step)), dx = (b[0]! - a[0]!) / n, dy = (b[1]! - a[1]!) / n;
    for (let k = 1; k <= n; k++) stamp(a[0]! + dx * k, a[1]! + dy * k, dx, dy);
  }
  for (let i = 0; i < met.length; i++) { const a = met[i] ? px[i * 4 + 3]! / 255 : 0; for (let k = 0; k < 3; k++) d[i * 4 + k] = a ? px[i * 4 + k]! / a : 0; d[i * 4 + 3] = a * 255; }
  return true;
}
