//! A layer style's alpha grown by a round reach (`dilate` of `src/painting/layer-style.ts`): its running sums along each row and its
//! loop over the pixels step for step, the kernel's rows given by the page (which works them out with its own `Math.hypot`).

static mut A: Vec<u8> = Vec::new();
static mut K: Vec<f64> = Vec::new();

/// Room for an alpha of `n` bytes (grown in place) and a kernel of `k` numbers; the alpha's address (the kernel's is `morph_kernel`).
#[no_mangle]
pub extern "C" fn morph_room(n: u32, k: u32) -> *mut u8 {
    let (a, kk) = unsafe { (&mut *core::ptr::addr_of_mut!(A), &mut *core::ptr::addr_of_mut!(K)) };
    if a.len() < n as usize { a.resize(n as usize, 0); }
    if kk.len() < k as usize { kk.resize(k as usize, 0.0); }
    a.as_mut_ptr()
}
#[no_mangle]
pub extern "C" fn morph_kernel() -> *mut f64 { unsafe { (*core::ptr::addr_of_mut!(K)).as_mut_ptr() } }

/// JavaScript's `Math.round` for v ≥ 0.
#[inline(always)]
fn round(v: f64) -> f64 { let r = v.floor(); if v - r >= 0.5 { r + 1.0 } else { r } }

/// The alpha (`w` × `h`, in `morph_room`) grown by reach `rr` (its whole part, R), the kernel's rows in `morph_kernel`: their count, then
/// for each its dy, lo, hi, the number of fading cells and each one's dx and weight. The result in place of the alpha.
#[no_mangle]
pub extern "C" fn dilate(w: u32, h: u32, rr: u32) -> u32 {
    let (a, k) = unsafe { (&mut *core::ptr::addr_of_mut!(A), &*core::ptr::addr_of!(K)) };
    let (w, h, r) = (w as usize, h as usize, rr as i64);
    if a.len() < w * h || w == 0 || h == 0 { return 0; }
    let pw = w + 2 * r as usize;
    // (the kernel's rows: (dy, lo, hi, first fading cell, how many))
    let mut rows: Vec<(i64, i64, i64, usize, usize)> = Vec::new();
    let mut fade: Vec<(i64, f64)> = Vec::new();
    let n = k[0] as usize;
    let mut p = 1;
    for _ in 0..n {
        let (dy, lo, hi, nf) = (k[p] as i64, k[p + 1] as i64, k[p + 2] as i64, k[p + 3] as usize);
        p += 4;
        let first = fade.len();
        for _ in 0..nf { fade.push((k[p] as i64, k[p + 1])); p += 2; }
        rows.push((dy, lo, hi, first, nf));
    }
    let src: Vec<u8> = a[..w * h].to_vec();
    let mut sums = vec![0.0f64; h * (pw + 1)];
    let (wl, hl) = (w as i64, h as i64);
    let clampx = |v: i64| -> usize { (if v < 0 { 0 } else if v > wl - 1 { wl - 1 } else { v }) as usize };
    let clampy = |v: i64| -> usize { (if v < 0 { 0 } else if v > hl - 1 { hl - 1 } else { v }) as usize };
    for y in 0..h {
        let o = y * (pw + 1);
        for i in 0..pw { sums[o + i + 1] = sums[o + i] + src[y * w + clampx(i as i64 - r)] as f64; }
    }
    let ru = r as usize;
    let lit = |sums: &Vec<f64>, yy: usize, x: usize| -> bool { let o = yy * (pw + 1); sums[o + x + 2 * ru + 1] - sums[o + x] > 0.0 };
    let mut any = vec![0i32; w];
    if ru == 0 { return 0; }
    for yy in 0..=core::cmp::min(h - 1, ru - 1) { for x in 0..w { if lit(&sums, yy, x) { any[x] += 1; } } }
    let out = &mut a[..w * h];
    for y in 0..h {
        let (add, drop) = (y as i64 + r, y as i64 - r - 1);
        if add < hl { for x in 0..w { if lit(&sums, add as usize, x) { any[x] += 1; } } }
        if drop >= 0 { for x in 0..w { if lit(&sums, drop as usize, x) { any[x] -= 1; } } }
        for x in 0..w {
            if any[x] == 0 { out[y * w + x] = 0; continue; }
            if src[y * w + x] == 255 { out[y * w + x] = 255; continue; }
            let mut s = 0.0f64;
            for &(dy, lo, hi, first, nf) in &rows {
                let yy = clampy(y as i64 + dy);
                let o = yy * (pw + 1);
                if lo <= hi { s += sums[(o as i64 + x as i64 + r + hi + 1) as usize] - sums[(o as i64 + x as i64 + r + lo) as usize]; }
                for &(dx, v) in &fade[first..first + nf] { s += src[yy * w + clampx(x as i64 + dx)] as f64 * v; }
                if s >= 255.0 { break; }
            }
            let v = round(s);
            out[y * w + x] = if v < 255.0 { v as u8 } else { 255 };
        }
    }
    1
}
