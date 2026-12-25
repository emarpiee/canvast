//! The radix-2 FFT of `src/painting/filter-convolve.ts` (`fft`, `fft2`), step for step and in the same order, so every value is the same
//! to the last bit; its tables (bit-reversed places, cosines, sines) come from the page. Its numbers live in one space the page asks
//! for (`fft_space`) and reads through views made after asking.

pub(crate) static mut SPACE: Vec<f64> = Vec::new();

/// A space of `len` numbers (kept and grown as needed); its address. Views of it made before are no longer valid after it grows.
#[no_mangle]
pub extern "C" fn fft_space(len: u32) -> *mut f64 {
    let s = unsafe { &mut *core::ptr::addr_of_mut!(SPACE) };
    if s.len() < len as usize { s.resize(len as usize, 0.0); }
    s.as_mut_ptr()
}

/// One line of `n` (`re`, `im`), its tables at `tab`: n places, then n/2 cosines, then n/2 sines (one each when n < 2).
///
/// # Safety
/// `re`, `im` hold n numbers each and `tab` n + 2·max(1, n/2).
#[inline(always)]
pub unsafe fn fft_at(re: *mut f64, im: *mut f64, tab: *const f64, n: usize, inverse: bool) {
    if n < 2 { return; }
    let half_n = n >> 1;
    let (rev, cos, sin) = (tab, tab.add(n), tab.add(n + half_n));
    for i in 0..n {
        let j = *rev.add(i) as usize;
        if j > i {
            core::ptr::swap(re.add(i), re.add(j));
            core::ptr::swap(im.add(i), im.add(j));
        }
    }
    let mut size = 2;
    while size <= n {
        let half = size >> 1;
        let step = n / size;
        let mut i = 0;
        while i < n {
            let mut k = 0;
            for j in 0..half {
                let wr = *cos.add(k);
                let wi = if inverse { *sin.add(k) } else { -*sin.add(k) };
                let (a, b) = (i + j, i + j + half);
                let (rb, ib) = (*re.add(b), *im.add(b));
                let xr = rb * wr - ib * wi;
                let xi = rb * wi + ib * wr;
                let (ra, ia) = (*re.add(a), *im.add(a));
                *re.add(b) = ra - xr;
                *im.add(b) = ia - xi;
                *re.add(a) = ra + xr;
                *im.add(a) = ia + xi;
                k += step;
            }
            i += size;
        }
        size <<= 1;
    }
}

/// `fft_at` on places of one slice, checked.
#[inline(always)]
fn fft(s: &mut [f64], re: usize, im: usize, n: usize, inverse: bool, tab: usize) {
    if n < 2 { return; }
    assert!(tab + n + 2 * (n >> 1) <= s.len() && re + n <= s.len() && im + n <= s.len());
    let p = s.as_mut_ptr();
    // (safe: the lengths are checked above)
    unsafe { fft_at(p.add(re), p.add(im), p.add(tab), n, inverse) }
}

/// As `fft`, for two lines at once laid side by side (`re`: a₀ b₀ a₁ b₁ …, `im` the same), each with the very same operations as `fft`
/// does for it (two numbers an instruction, nothing fused).
#[inline(always)]
fn fft_pair(s: &mut [f64], re: usize, im: usize, n: usize, inverse: bool, tab: usize) {
    use core::arch::wasm32::*;
    if n < 2 { return; }
    let half_n = n >> 1;
    assert!(tab + n + 2 * half_n <= s.len() && re + 2 * n <= s.len() && im + 2 * n <= s.len());
    let p = s.as_mut_ptr();
    // (safe: every place below is under the lengths checked above; a pair is 16 bytes, read and written unaligned)
    unsafe {
        let (rev, cos, sin) = (p.add(tab), p.add(tab + n), p.add(tab + n + half_n));
        let (re, im) = (p.add(re) as *mut v128, p.add(im) as *mut v128);
        for i in 0..n {
            let j = *rev.add(i) as usize;
            if j > i {
                core::ptr::swap(re.add(i), re.add(j));
                core::ptr::swap(im.add(i), im.add(j));
            }
        }
        let mut size = 2;
        while size <= n {
            let half = size >> 1;
            let step = n / size;
            let mut i = 0;
            while i < n {
                let mut k = 0;
                for j in 0..half {
                    let wr = f64x2_splat(*cos.add(k));
                    let wi = f64x2_splat(if inverse { *sin.add(k) } else { -*sin.add(k) });
                    let (a, b) = (i + j, i + j + half);
                    let (rb, ib) = (v128_load(re.add(b)), v128_load(im.add(b)));
                    let xr = f64x2_sub(f64x2_mul(rb, wr), f64x2_mul(ib, wi));
                    let xi = f64x2_add(f64x2_mul(rb, wi), f64x2_mul(ib, wr));
                    let (ra, ia) = (v128_load(re.add(a)), v128_load(im.add(a)));
                    v128_store(re.add(b), f64x2_sub(ra, xr));
                    v128_store(im.add(b), f64x2_sub(ia, xi));
                    v128_store(re.add(a), f64x2_add(ra, xr));
                    v128_store(im.add(a), f64x2_add(ia, xi));
                    k += step;
                }
                i += size;
            }
            size <<= 1;
        }
    }
}

/// Columns taken together through the column pass (the same sums, read from memory a block at a time).
pub const BLOCK: usize = 8;

/// The 2D FFT of the `nx` × `ny` grid at `re`, `im` (rows `r0`..`r1` only for the row pass), as `fft2`: `tx`, `ty` its tables, `col` room
/// for `BLOCK` columns (2 × BLOCK × ny). All are places in the space.
#[no_mangle]
pub extern "C" fn fft2(re: u32, im: u32, nx: u32, ny: u32, inverse: u32, r0: u32, r1: u32, tx: u32, ty: u32, col: u32) {
    let s = unsafe { &mut *core::ptr::addr_of_mut!(SPACE) };
    let (re, im, nx, ny, inv, tx, ty, cr) = (re as usize, im as usize, nx as usize, ny as usize, inverse != 0, tx as usize, ty as usize, col as usize);
    let ci = cr + BLOCK * ny;
    let rows = |s: &mut [f64]| for y in r0 as usize..r1 as usize { fft(s, re + y * nx, im + y * nx, nx, inv, tx); };
    if !inv { rows(s); }
    if ny > 1 {
        let mut x0 = 0;
        while x0 < nx {
            let bw = core::cmp::min(BLOCK, nx - x0);
            // (columns two by two, side by side: pair q's at q × 2ny, a last odd one alone after them)
            let pairs = bw / 2;
            let at = |c: usize, y: usize| -> usize { if c < 2 * pairs { (c / 2) * 2 * ny + 2 * y + (c & 1) } else { pairs * 2 * ny + y } };
            for y in 0..ny {
                for c in 0..bw {
                    s[cr + at(c, y)] = s[re + y * nx + x0 + c];
                    s[ci + at(c, y)] = s[im + y * nx + x0 + c];
                }
            }
            for q in 0..pairs { fft_pair(s, cr + q * 2 * ny, ci + q * 2 * ny, ny, inv, ty); }
            if bw & 1 == 1 { fft(s, cr + pairs * 2 * ny, ci + pairs * 2 * ny, ny, inv, ty); }
            for y in 0..ny {
                for c in 0..bw {
                    s[re + y * nx + x0 + c] = s[cr + at(c, y)];
                    s[im + y * nx + x0 + c] = s[ci + at(c, y)];
                }
            }
            x0 += bw;
        }
    }
    if inv { rows(s); }
}

/// Each of `n` numbers of the grid (`re`, `im`) times the kernel's (`kr`, `ki`), as `convolveFFT` multiplies them.
#[no_mangle]
pub extern "C" fn fft_times(re: u32, im: u32, kr: u32, ki: u32, n: u32) {
    let s = unsafe { &mut *core::ptr::addr_of_mut!(SPACE) };
    let (re, im, kr, ki) = (re as usize, im as usize, kr as usize, ki as usize);
    for g in 0..n as usize {
        let (xr, xi, p, q) = (s[kr + g], s[ki + g], s[re + g], s[im + g]);
        s[re + g] = p * xr - q * xi;
        s[im + g] = p * xi + q * xr;
    }
}
