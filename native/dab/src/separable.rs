//! The gaussian blurs' convolution (`convolveSeparable` of `src/painting/filter-convolve.ts`, with its `lineConvolver`, `readWeighted`
//! and `finish`), step for step and in the same order: a row pass then a column pass, in strips as wide as the page says, short kernels
//! summed directly and long ones through the FFT (its tables from the page), so every byte is the same.

use crate::fft::fft_at;

static mut SRC: Vec<u8> = Vec::new();
static mut DST: Vec<u8> = Vec::new();
static mut IDX: Vec<i32> = Vec::new();
static mut NUM: Vec<f64> = Vec::new();

/// Room for the source's bytes, the box's, the columns' and rows' places and the numbers (kernels, tables); 1 when made.
#[no_mangle]
pub extern "C" fn sep_room(src: u32, dst: u32, idx: u32, num: u32) -> u32 {
    unsafe {
        (*core::ptr::addr_of_mut!(SRC)).resize(src as usize, 0);
        (*core::ptr::addr_of_mut!(DST)).resize(dst as usize, 0);
        (*core::ptr::addr_of_mut!(IDX)).resize(idx as usize, 0);
        (*core::ptr::addr_of_mut!(NUM)).resize(num as usize, 0.0);
    }
    1
}
#[no_mangle]
pub extern "C" fn sep_src() -> *mut u8 { unsafe { (*core::ptr::addr_of_mut!(SRC)).as_mut_ptr() } }
#[no_mangle]
pub extern "C" fn sep_dst() -> *mut u8 { unsafe { (*core::ptr::addr_of_mut!(DST)).as_mut_ptr() } }
#[no_mangle]
pub extern "C" fn sep_idx() -> *mut i32 { unsafe { (*core::ptr::addr_of_mut!(IDX)).as_mut_ptr() } }
#[no_mangle]
pub extern "C" fn sep_num() -> *mut f64 { unsafe { (*core::ptr::addr_of_mut!(NUM)).as_mut_ptr() } }

#[inline(always)]
fn pow2(n: usize) -> usize { if n <= 1 { 1 } else { n.next_power_of_two() } }
#[inline(always)]
fn limit(v: f64) -> f64 { if v > 255.0 { 255.0 } else if v >= 0.0 { v } else { 0.0 } }

/// A 1D convolution of lines of 4 interleaved channels (`lineConvolver`): `len` in, `len − k + 1` out.
struct Line<'a> { k: &'a [f64], len: usize, fft: Option<(usize, Vec<f64>, Vec<f64>, *const f64)>, ar: Vec<f64>, ai: Vec<f64>, br: Vec<f64>, bi: Vec<f64> }

impl<'a> Line<'a> {
    fn new(k: &'a [f64], len: usize, table: &dyn Fn(usize) -> *const f64) -> Line<'a> {
        let kl = k.len();
        if kl <= 32 { return Line { k, len, fft: None, ar: Vec::new(), ai: Vec::new(), br: Vec::new(), bi: Vec::new() }; }
        let n = pow2(len);
        let (mut kr, mut ki) = (vec![0.0; n], vec![0.0; n]);
        kr[..kl].copy_from_slice(k);
        let tab = table(n);
        // (safe: n numbers each, and the page's table for n)
        unsafe { fft_at(kr.as_mut_ptr(), ki.as_mut_ptr(), tab, n, false) };
        Line { k, len, fft: Some((n, kr, ki, tab)), ar: vec![0.0; n], ai: vec![0.0; n], br: vec![0.0; n], bi: vec![0.0; n] }
    }
    fn run(&mut self, inp: &[f64], out: &mut [f64]) {
        let (kl, len) = (self.k.len(), self.len);
        let out_len = len - kl + 1;
        match &self.fft {
            None => {
                // (a line with nothing in it gives nothing)
                if !inp[..len * 4].iter().any(|&v| v != 0.0) {
                    out[..out_len * 4].fill(0.0);
                    return;
                }
                use core::arch::wasm32::*;
                assert!(inp.len() >= len * 4 && out.len() >= out_len * 4 && len >= kl);
                let (ip, op) = (inp.as_ptr() as *const v128, out.as_mut_ptr() as *mut v128);
                for x in 0..out_len {
                    // (two channels an instruction: each sums as the four sums of the JavaScript, nothing fused)
                    let (mut s01, mut s23) = (f64x2_splat(0.0), f64x2_splat(0.0));
                    for q in 0..kl {
                        let v = f64x2_splat(self.k[q]);
                        let o = (x + kl - 1 - q) * 2;
                        // (safe: o + 1 < 2 × len, checked above)
                        unsafe {
                            s01 = f64x2_add(s01, f64x2_mul(v, v128_load(ip.add(o))));
                            s23 = f64x2_add(s23, f64x2_mul(v, v128_load(ip.add(o + 1))));
                        }
                    }
                    unsafe {
                        v128_store(op.add(x * 2), s01);
                        v128_store(op.add(x * 2 + 1), s23);
                    }
                }
            }
            Some((n, kr, ki, tab)) => {
                let (n, tab) = (*n, *tab);
                let sc = 1.0 / n as f64;
                let (mut first, mut second) = (false, false);
                let mut x = 0;
                while x < len * 4 {
                    if inp[x] != 0.0 || inp[x + 1] != 0.0 { first = true; }
                    if inp[x + 2] != 0.0 || inp[x + 3] != 0.0 { second = true; }
                    x += 4;
                }
                let pair = |re: &mut Vec<f64>, im: &mut Vec<f64>| {
                    // (safe: n numbers each, and the page's table for n)
                    unsafe { fft_at(re.as_mut_ptr(), im.as_mut_ptr(), tab, n, false) };
                    for g in 0..n {
                        let (xr, xi, p, q) = (kr[g], ki[g], re[g], im[g]);
                        re[g] = p * xr - q * xi;
                        im[g] = p * xi + q * xr;
                    }
                    unsafe { fft_at(re.as_mut_ptr(), im.as_mut_ptr(), tab, n, true) };
                };
                if first {
                    self.ar.fill(0.0);
                    self.ai.fill(0.0);
                    for x in 0..len { self.ar[x] = inp[x * 4]; self.ai[x] = inp[x * 4 + 1]; }
                    pair(&mut self.ar, &mut self.ai);
                }
                if second {
                    self.br.fill(0.0);
                    self.bi.fill(0.0);
                    for x in 0..len { self.br[x] = inp[x * 4 + 2]; self.bi[x] = inp[x * 4 + 3]; }
                    pair(&mut self.br, &mut self.bi);
                }
                for x in 0..out_len {
                    let g = x + kl - 1;
                    out[x * 4] = if first { self.ar[g] * sc } else { 0.0 };
                    out[x * 4 + 1] = if first { self.ai[g] * sc } else { 0.0 };
                    out[x * 4 + 2] = if second { self.br[g] * sc } else { 0.0 };
                    out[x * 4 + 3] = if second { self.bi[g] * sc } else { 0.0 };
                }
            }
        }
    }
}

/// The box `w` × `h` convolved with row kernel `hk` (kx numbers) and column kernel `vk` (ky), in strips of `strip`, into the box's
/// bytes. In the numbers: the tables' directory (`ntab`, then each table's size and place), then hk, then vk. In the places: the
/// columns (w + kx − 1) then the rows (h + ky − 1) of the source (`sw` a row) each pixel reads, as `colsOf` and `rowsOf` give them.
#[no_mangle]
pub extern "C" fn sep_run(w: u32, h: u32, kx: u32, ky: u32, strip: u32, f_inv: f64, sw: u32) -> u32 {
    let (src, dst, idx, num) = unsafe { (&*core::ptr::addr_of!(SRC), &mut *core::ptr::addr_of_mut!(DST), &*core::ptr::addr_of!(IDX), &*core::ptr::addr_of!(NUM)) };
    let (w, h, kx, ky, s_w, sw) = (w as usize, h as usize, kx as usize, ky as usize, strip as usize, sw as usize);
    let ih = h + ky - 1;
    let ntab = num[0] as usize;
    let dir = &num[1..1 + 2 * ntab];
    let hk = &num[1 + 2 * ntab..1 + 2 * ntab + kx];
    let vk = &num[1 + 2 * ntab + kx..1 + 2 * ntab + kx + ky];
    let base = num.as_ptr();
    let table = |n: usize| -> *const f64 {
        for t in 0..ntab { if dir[2 * t] as usize == n { return unsafe { base.add(dir[2 * t + 1] as usize) }; } }
        core::ptr::null()
    };
    // (every FFT size this needs has its table, else nothing is done and the page does it)
    if ky > 32 && table(pow2(ih)).is_null() { return 0; }
    let (cols, rows) = (&idx[..w + kx - 1], &idx[w + kx - 1..w + kx - 1 + ih]);
    let mut vconv = Line::new(vk, ih, &table);
    let mut mid = vec![0.0; ih * s_w * 4];
    let (mut col, mut out_col) = (vec![0.0; ih * 4], vec![0.0; h * 4]);
    let mut cs = 0;
    while cs < w {
        let sw_ = core::cmp::min(s_w, w - cs);
        let iw = sw_ + kx - 1;
        if kx > 32 && table(pow2(iw)).is_null() { return 0; }
        let (mut row, mut out) = (vec![0.0; iw * 4], vec![0.0; sw_ * 4]);
        let mut hconv = Line::new(hk, iw, &table);
        for j in 0..ih {
            // (readWeighted: colour × alpha, and alpha)
            let rb = rows[j] as usize * sw;
            for i in 0..iw {
                let si = (rb + cols[cs + i] as usize) * 4;
                let a = src[si + 3] as f64;
                row[i * 4] = src[si] as f64 * a;
                row[i * 4 + 1] = src[si + 1] as f64 * a;
                row[i * 4 + 2] = src[si + 2] as f64 * a;
                row[i * 4 + 3] = a;
            }
            hconv.run(&row, &mut out);
            mid[j * sw_ * 4..(j + 1) * sw_ * 4].copy_from_slice(&out);
        }
        for c in 0..sw_ {
            for j in 0..ih {
                let s = (j * sw_ + c) * 4;
                col[j * 4..j * 4 + 4].copy_from_slice(&mid[s..s + 4]);
            }
            vconv.run(&col, &mut out_col);
            for y in 0..h {
                // (finish: alpha first, then colour divided by it, each rounded half up)
                let di = (y * w + cs + c) * 4;
                let (r, g, b, a) = (out_col[y * 4], out_col[y * 4 + 1], out_col[y * 4 + 2], out_col[y * 4 + 3]);
                let al = limit(a * f_inv + 0.0);
                if al != 0.0 {
                    let inv = 1.0 / al;
                    dst[di] = (limit(r * f_inv * inv + 0.0) + 0.5).floor() as u8;
                    dst[di + 1] = (limit(g * f_inv * inv + 0.0) + 0.5).floor() as u8;
                    dst[di + 2] = (limit(b * f_inv * inv + 0.0) + 0.5).floor() as u8;
                } else {
                    dst[di] = 0;
                    dst[di + 1] = 0;
                    dst[di + 2] = 0;
                }
                dst[di + 3] = (al + 0.5).floor() as u8;
            }
        }
        cs += s_w;
    }
    1
}
