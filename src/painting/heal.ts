import { lab16Into, rgb8OfLab16Into } from "./lab";

/**
 * Healing, as the original's clone brush: each channel of the copied patch (RGBA, w × h) is scaled, in 16-bit Lab, by the ratio of the
 * paint under it to the patch, that ratio smoothed until it settles (up to 100 rounds, its edge kept). So the patch takes the light and
 * colour of where it lands while keeping its own detail. A patch under 3 px either way is left as it is.
 */
export function healPatch(patch: Uint8ClampedArray, under: Uint8ClampedArray, w: number, h: number): void {
  if (w < 3 || h < 3) return;
  const n = w * h, src = new Float64Array(3 * n), tmp = new Float64Array(3 * n);
  let m = new Float64Array(3 * n), sol = new Float64Array(3 * n);
  for (let i = 0; i < n; i++) {
    lab16Into(under[i * 4]!, under[i * 4 + 1]!, under[i * 4 + 2]!, src, i * 3);
    lab16Into(patch[i * 4]!, patch[i * 4 + 1]!, patch[i * 4 + 2]!, tmp, i * 3);
    for (let k = 0; k < 3; k++) m[i * 3 + k] = src[i * 3 + k]! / Math.max(Math.trunc(tmp[i * 3 + k]!), 1);
  }
  const row = 3 * w;
  for (let iter = 0; iter < 100; iter++) {
    let err = 0;
    sol.set(m.subarray(0, row), 0);
    sol.set(m.subarray(row * (h - 1)), row * (h - 1));
    for (let y = 1; y < h - 1; y++) {
      const r = y * row;
      for (let k = 0; k < 3; k++) (sol[r + k] = m[r + k]!), (sol[r + row - 3 + k] = m[r + row - 3 + k]!);
      for (let j = 3; j < row - 3; j++) {
        const i = r + j, was = sol[i]!;
        sol[i] = (m[i - 3]! + m[i + 3]! + m[i - row]! + m[i + row]! + 2 * m[i]!) / 6;
        err += (sol[i]! - was) ** 2;
      }
    }
    [m, sol] = [sol, m];
    if (err <= 0.00001) break;
  }
  const out = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const L = Math.min(65535, Math.max(0, Math.trunc(m[i * 3]! * Math.max(Math.trunc(tmp[i * 3]!), 1))));
    const a = Math.min(65535, Math.max(0, Math.trunc(m[i * 3 + 1]! * Math.max(Math.trunc(tmp[i * 3 + 1]!), 1))));
    const b = Math.min(65535, Math.max(0, Math.trunc(m[i * 3 + 2]! * Math.max(Math.trunc(tmp[i * 3 + 2]!), 1))));
    rgb8OfLab16Into(L, a, b, out, 0);
    patch[i * 4] = out[0]!;
    patch[i * 4 + 1] = out[1]!;
    patch[i * 4 + 2] = out[2]!;
  }
}
