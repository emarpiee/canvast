//! The filters' 2D convolution by its taps (`convolveDirect` of `src/painting/filter-convolve.ts`): each pixel's four sums over the taps
//! in the page's order, then written as its `finish` writes them (alpha first, colour divided by it, each rounded half up). The page
//! reads the band of weighted pixels into `conv_buf` and the taps into `conv_taps` / `conv_at`.

static mut BUF: Vec<f64> = Vec::new();
static mut TW: Vec<f64> = Vec::new();
static mut TA: Vec<i32> = Vec::new();
static mut OUT: Vec<u8> = Vec::new();

/// Room for a band of `nb` numbers, `nt` taps and `no` result bytes; the band's address.
#[no_mangle]
pub extern "C" fn conv_room(nb: u32, nt: u32, no: u32) -> *mut f64 {
    let (b, w, a, o) = unsafe { (&mut *core::ptr::addr_of_mut!(BUF), &mut *core::ptr::addr_of_mut!(TW), &mut *core::ptr::addr_of_mut!(TA), &mut *core::ptr::addr_of_mut!(OUT)) };
    if b.len() < nb as usize { b.resize(nb as usize, 0.0); }
    if w.len() < nt as usize { w.resize(nt as usize, 0.0); }
    if a.len() < nt as usize { a.resize(nt as usize, 0); }
    if o.len() < no as usize { o.resize(no as usize, 0); }
    b.as_mut_ptr()
}
#[no_mangle]
pub extern "C" fn conv_taps() -> *mut f64 { unsafe { (*core::ptr::addr_of_mut!(TW)).as_mut_ptr() } }
#[no_mangle]
pub extern "C" fn conv_at() -> *mut i32 { unsafe { (*core::ptr::addr_of_mut!(TA)).as_mut_ptr() } }
#[no_mangle]
pub extern "C" fn conv_out() -> *mut u8 { unsafe { (*core::ptr::addr_of_mut!(OUT)).as_mut_ptr() } }

/// The page's `limit`: 0 to 255, NaN to 0.
#[inline(always)]
fn limit(v: f64) -> f64 { if v > 255.0 { 255.0 } else if v >= 0.0 { v } else { 0.0 } }
#[inline(always)]
fn half_up(v: f64) -> u8 { (v + 0.5).floor() as u8 }

/// One band: `bh` rows of `w` pixels, the band read `pw` pixels wide, `nt` taps; into `conv_out` row after row.
#[no_mangle]
pub extern "C" fn conv_direct(w: u32, bh: u32, pw: u32, nt: u32, f_inv: f64, off: f64) -> u32 {
    let (buf, tw, ta, out) = unsafe { (&*core::ptr::addr_of!(BUF), &*core::ptr::addr_of!(TW), &*core::ptr::addr_of!(TA), &mut *core::ptr::addr_of_mut!(OUT)) };
    let (w, bh, pw, nt) = (w as usize, bh as usize, pw as usize, nt as usize);
    if out.len() < w * bh * 4 || tw.len() < nt || ta.len() < nt { return 0; }
    // (every tap inside the band read, or nothing is done)
    let span = ((bh - 1) * pw + (w - 1)) * 4 + 3;
    for &a in &ta[..nt] { if a < 0 || a as usize + span >= buf.len() { return 0; } }
    let (tw, ta) = (&tw[..nt], &ta[..nt]);
    for y in 0..bh {
        for x in 0..w {
            let b = (y * pw + x) * 4;
            let (mut sr, mut sg, mut sb, mut sa) = (0.0f64, 0.0f64, 0.0f64, 0.0f64);
            for t in 0..nt {
                let o = b + ta[t] as usize;
                let v = tw[t];
                unsafe {
                    sr += v * *buf.get_unchecked(o);
                    sg += v * *buf.get_unchecked(o + 1);
                    sb += v * *buf.get_unchecked(o + 2);
                    sa += v * *buf.get_unchecked(o + 3);
                }
            }
            let d = (y * w + x) * 4;
            let al = limit(sa * f_inv + off);
            if al != 0.0 {
                let inv = 1.0 / al;
                out[d] = half_up(limit(sr * f_inv * inv + off));
                out[d + 1] = half_up(limit(sg * f_inv * inv + off));
                out[d + 2] = half_up(limit(sb * f_inv * inv + off));
            } else {
                out[d] = 0;
                out[d + 1] = 0;
                out[d + 2] = 0;
            }
            out[d + 3] = half_up(al);
        }
    }
    1
}
