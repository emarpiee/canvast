//! A brush dab's coverage, worked out for a box of pixels at once (`src/painting/native-dab.ts` calls it; ADR 0213).
//!
//! Each tip kind is the same arithmetic as its function in `src/painting/tip.ts` (`autoShape`, `pictureShape`), step for step and in
//! the same order, so every value is the same to the last bit; only arithmetic, `sqrt`, `floor` and `round` are used (exact in both),
//! never `exp`, `atan2` or the like, which a tip needing them keeps in JavaScript. One loop is compiled per kind, with no call a pixel.

/// The parts the page writes into (a tip's numbers and its table) and the box's coverage, one f64 a pixel.
mod fft;
mod separable;
mod texture;
mod comp;
mod hsl;
mod morph;
mod adjust;
mod random;
mod palette;
mod oil;
mod conv;
mod jsmath;
mod fill;
mod gif;
mod select;

const PARAMS: usize = 32;
const TABLE: usize = 1 << 20;
const OUT: usize = 256 * 256;
static mut P: [f64; PARAMS] = [0.0; PARAMS];
static mut T: [f32; TABLE] = [0.0; TABLE];
static mut O: [f64; OUT] = [0.0; OUT];
/// A part of a stroke's coverage, copied in and out around `stamp`.
const PIECE_LEN: usize = 256 * 256;
static mut PIECE: [f32; PIECE_LEN] = [0.0; PIECE_LEN];
/// The stroke's colour over the box (three numbers a pixel, as `Coverage`'s colour squares), when the dab has one.
static mut TINT: [f32; PIECE_LEN * 3] = [0.0; PIECE_LEN * 3];
/// A colour picture tip's colours (three numbers a pixel of its picture).
static mut RGB: Vec<f32> = Vec::new();
#[no_mangle]
pub extern "C" fn tint() -> *mut f32 { core::ptr::addr_of_mut!(TINT) as *mut f32 }
/// Room for a colour picture of `len` numbers; its address.
#[no_mangle]
pub extern "C" fn rgb_room(len: u32) -> *mut f32 {
    let t = unsafe { &mut *core::ptr::addr_of_mut!(RGB) };
    if t.len() < len as usize { t.resize(len as usize, 0.0); }
    t.as_mut_ptr()
}

#[no_mangle]
pub extern "C" fn params() -> *mut f64 { core::ptr::addr_of_mut!(P) as *mut f64 }
#[no_mangle]
pub extern "C" fn table() -> *mut f32 { core::ptr::addr_of_mut!(T) as *mut f32 }
#[no_mangle]
pub extern "C" fn table_len() -> u32 { TABLE as u32 }
#[no_mangle]
pub extern "C" fn out() -> *mut f64 { core::ptr::addr_of_mut!(O) as *mut f64 }
#[no_mangle]
pub extern "C" fn out_len() -> u32 { OUT as u32 }
#[no_mangle]
pub extern "C" fn piece() -> *mut f32 { core::ptr::addr_of_mut!(PIECE) as *mut f32 }
#[no_mangle]
pub extern "C" fn piece_len() -> u32 { PIECE_LEN as u32 }

#[inline(always)]
fn sq(v: f64) -> f64 { v * v }
#[inline(always)]
fn clamp01(v: f64) -> f64 { if v < 0.0 { 0.0 } else if v > 1.0 { 1.0 } else { v } }
#[inline(always)]
fn abs(v: f64) -> f64 { f64::from_bits(v.to_bits() & !(1u64 << 63)) }
/// JavaScript's `v | 0` for 0 ≤ v < 2^31.
#[inline(always)]
fn trunc_i(v: f64) -> usize { v as i32 as usize }
#[inline(always)]
fn floor(v: f64) -> f64 { v.floor() }
/// JavaScript's `Math.trunc`.
#[inline(always)]
fn trunc(v: f64) -> f64 { v.trunc() }
#[inline(always)]
fn sqrt(v: f64) -> f64 { v.sqrt() }
/// JavaScript's `Math.round` for v ≥ 0: the nearer whole number, a half up (exact, unlike `floor(v + 0.5)`).
#[inline(always)]
fn round(v: f64) -> f64 { let r = floor(v); if v - r >= 0.5 { r + 1.0 } else { r } }

/// The box `w` × `h` from pixel (x0, y0), its coverage at `n` × `n` points a pixel, as `Coverage.stamp` reads `shape.at`, each pixel's
/// given to `sink` (its column, its row, its coverage). With `reach` ≥ 0 (a round dab) each row is read only across the circle.
#[inline(always)]
fn fill<F: Fn(f64, f64) -> f64, S: FnMut(usize, usize, f64)>(f: F, a: &Box, sink: &mut S) {
    let (n, step, w8) = (a.n, 1.0 / a.n as f64, 1.0 / (a.n * a.n) as f64);
    for j in 0..a.h {
        let y = a.y0 + j as f64;
        let (mut i0, mut i1) = (0usize, a.w);
        if a.reach >= 0.0 {
            // (as Coverage.stamp: the row's pixels whose box comes within the reach)
            let ey = abs(y + 0.5 - a.cy) - 0.5;
            let ey = if ey > 0.0 { ey } else { 0.0 };
            let r2 = a.reach * a.reach - ey * ey;
            if r2 < 0.0 { continue; }
            let across = sqrt(r2) + 1.0;
            let xs = floor(a.cx - across) - a.x0;
            let xe = -floor(-(a.cx + across)) - a.x0;
            if xs > 0.0 { i0 = if xs as usize > a.w { a.w } else { xs as usize }; }
            if xe < a.w as f64 { i1 = if xe > 0.0 { xe as usize } else { 0 }; }
        } else if a.zx < f64::INFINITY || a.zy < f64::INFINITY {
            (i0, i1) = span(a, y - a.cy, y + 1.0 - a.cy);
            if i0 >= i1 { continue; }
        }
        // (pixels the dab can change nothing in left out, `Box.lim`)
        let (skip, row) = (a.lim < f64::INFINITY, j * a.w);
        let done = unsafe { &*core::ptr::addr_of!(PIECE) };
        if n == 1 {
            // (one point a pixel, at its middle: the same sums as below with n = 1)
            let dy = y + 0.5 - a.cy;
            for i in i0..i1 {
                if skip && done[row + i] as f64 >= a.lim { continue; }
                let dx = a.x0 + i as f64 + 0.5 - a.cx;
                sink(i, j, f((dx * a.cos + dy * a.sin) * a.fx, (-dx * a.sin + dy * a.cos) * a.fy));
            }
            continue;
        }
        for i in i0..i1 {
            if skip && done[row + i] as f64 >= a.lim { continue; }
            let x = a.x0 + i as f64;
            let mut v = 0.0;
            for sy in 0..n {
                let dy = y + (sy as f64 + 0.5) * step - a.cy;
                for sx in 0..n {
                    let dx = x + (sx as f64 + 0.5) * step - a.cx;
                    v += f((dx * a.cos + dy * a.sin) * a.fx, (-dx * a.sin + dy * a.cos) * a.fy);
                }
            }
            sink(i, j, v * w8);
        }
    }
}

#[derive(Clone, Copy)]
struct Box { x0: f64, y0: f64, w: usize, h: usize, n: usize, cx: f64, cy: f64, cos: f64, sin: f64, fx: f64, fy: f64, reach: f64, zx: f64, zy: f64,
    /// A pixel whose coverage in `PIECE` (`w` a row) is at least this already is left as it is, its shape not worked out: a dab can
    /// change nothing there (`stamp`). Infinity: every pixel.
    lim: f64 }

/// The columns of a row (`dy0` to `dy1` from the middle, its sample rows) where a tip that is nothing past `zx` across and `zy` down its
/// own axes can be anything; generously (2 pixels more each way), so no pixel left out is one with paint.
#[inline(always)]
fn span(a: &Box, dy0: f64, dy1: f64) -> (usize, usize) {
    let (mut lo, mut hi) = (f64::NEG_INFINITY, f64::INFINITY);
    let (c, s) = (a.cos, a.sin);
    // (|dx·cos + dy·sin| ≤ zx, then |−dx·sin + dy·cos| ≤ zy, at both ends of the row: each bound is linear in dy)
    for (k, m, z) in [(c, s, a.zx + 2.0), (-s, c, a.zy + 2.0)] {
        if !(z < f64::INFINITY) || abs(k) < 1e-9 { continue; }
        let (mut l, mut h) = (f64::INFINITY, f64::NEG_INFINITY);
        for dy in [dy0, dy1] {
            let (e0, e1) = ((-z - dy * m) / k, (z - dy * m) / k);
            let (e0, e1) = if e0 < e1 { (e0, e1) } else { (e1, e0) };
            if e0 < l { l = e0; }
            if e1 > h { h = e1; }
        }
        if l > lo { lo = l; }
        if h < hi { hi = h; }
    }
    if !(lo < hi) { return (0, 0); }
    // (a pixel's samples are from 0 to 1 past its left edge)
    let (xs, xe) = (floor(lo + a.cx - 1.0) - 2.0 - a.x0, floor(hi + a.cx) + 3.0 - a.x0);
    let i0 = if xs > 0.0 { if xs > a.w as f64 { a.w } else { xs as usize } } else { 0 };
    let i1 = if xe < a.w as f64 { if xe > 0.0 { xe as usize } else { 0 } } else { a.w };
    (i0, i1)
}

/// A rectangle's last pixel on each side fading to nothing (`edge2d`).
#[inline(always)]
fn edge2d<B: Fn(f64, f64) -> f64>(x: f64, y: f64, hw: f64, hh: f64, aa: bool, base: B) -> f64 {
    let (x, y) = (abs(x), abs(y));
    if x > hw || y > hh { return 0.0; }
    if !aa { return base(x, y); }
    let (xs, ys) = (hw - 1.0, hh - 1.0);
    if x > xs || y > ys {
        let mut v = 1.0 - base(x, y);
        if x > xs { v += (1.0 - v) * (x - xs); }
        if y > ys && v < 1.0 { v += (1.0 - v) * (y - ys); }
        return 1.0 - clamp01(v);
    }
    base(x, y)
}

/// The dab's coverage over the box, for tip `kind` (its numbers in `params`, its table in `table`). Returns 0 for a kind it does not know.
#[inline(always)]
fn read<S: FnMut(usize, usize, f64)>(kind: u32, b: &Box, mut sink: S) -> u32 {
    let sink = &mut sink;
    let p = unsafe { &*core::ptr::addr_of!(P) };
    let t = unsafe { &*core::ptr::addr_of!(T) };
    // (how far a square tip or a picture reaches along its own axes: nothing past it)
    let (zx, zy) = match kind {
        2 => (1.0 / p[0], 1.0 / p[1]),
        5 => (p[0], p[1]),
        6 => {
            let (wh, hh, k, ky, pw, ph) = (p[0], p[1], p[2], p[3], p[4], p[5]);
            let (ax, bx) = (abs(-0.5 / k - wh), abs((pw + 0.5) / k - wh));
            let (ay, by) = (abs(-0.5 / ky - hh), abs((ph + 0.5) / ky - hh));
            (if ax > bx { ax } else { bx }, if ay > by { ay } else { by })
        }
        _ => (f64::INFINITY, f64::INFINITY),
    };
    let b = &Box { zx, zy, ..*b };
    match kind {
        // the default edge, round
        1 => {
            let (xc, yc, sfx, sfy, aa) = (p[0], p[1], p[2], p[3], p[4]);
            fill(#[inline(always)] |xr, yr| {
                let nn = sq(xr * xc) + sq(yr * yc);
                if nn > 1.0 { return 0.0; }
                let (ax, ay) = (abs(xr) + aa, abs(yr) + aa);
                let nf = sq(ax * sfx) + sq(ay * sfy);
                if nf < 1.0 { return 1.0; }
                1.0 - (nn * (nf - 1.0)) / (nf - nn)
            }, b, sink);
        }
        // the default edge, square
        2 => {
            let (xc, yc, sfx, sfy, aa) = (p[0], p[1], p[2], p[3], p[4]);
            fill(#[inline(always)] |xr, yr| {
                let (mut ax, mut ay) = (abs(xr), abs(yr));
                let (nx, ny) = (ax * xc, ay * yc);
                if nx > 1.0 || ny > 1.0 { return 0.0; }
                ax += aa;
                ay += aa;
                let (fxr, fyr) = (ax * sfx, ay * sfy);
                let (fxn, fyn) = ((nx * (fxr - 1.0)) / (fxr - nx), (ny * (fyr - 1.0)) / (fyr - ny));
                let mut r = 0.0;
                if fxr > 1.0 { r = fxn; }
                if fxn < fyn && fyr > 1.0 { r = fyn; }
                1.0 - clamp01(r)
            }, b, sink);
        }
        // the gaussian edge, round: its bell from the table by distance
        3 => {
            let (hw, yc, steps, ln, start, start_value, coeff, aa) = (p[0], p[1], p[2], p[3] as usize, p[4], p[5], p[6], p[7] != 0.0);
            fill(#[inline(always)] |xr, yr| {
                let d = sqrt(xr * xr + sq(yr * yc));
                if d > hw { return 0.0; }
                if aa && d > start { return 1.0 - clamp01(start_value + (d - start) * coeff); }
                let f = d * steps;
                let i = trunc_i(f);
                if i + 1 < ln { t[i] as f64 + (t[i + 1] as f64 - t[i] as f64) * (f - i as f64) } else { 0.0 }
            }, b, sink);
        }
        // the soft edge (a curve), round: read by the square of the distance
        4 => {
            let (xc, yc, res, start, start_value, coeff, aa) = (p[0], p[1], p[2], p[3], p[4], p[5], p[6] != 0.0);
            let resi = res as usize;
            fill(#[inline(always)] |xr, yr| {
                let d = sq(xr * xc) + sq(yr * yc);
                if d > 1.0 { return 0.0; }
                if aa && d > start { return clamp01(start_value - (d - start) * coeff); }
                let f = d * res;
                let i = core::cmp::min(resi, trunc_i(f));
                clamp01((1.0 - (f - i as f64)) * t[i] as f64 + (f - i as f64) * t[i + 1] as f64)
            }, b, sink);
        }
        // the soft edge (a curve), square
        5 => {
            let (hw, hh, xc, yc, res, aa) = (p[0], p[1], p[2], p[3], p[4], p[5] != 0.0);
            let resi = res as usize;
            let base = |x: f64, y: f64| -> f64 {
                let s = round(abs(x) * xc * res) as usize;
                let u = round(abs(y) * yc * res) as usize;
                if s > resi || u > resi { return 0.0; }
                clamp01(t[s] as f64 * (1.0 - t[resi - s] as f64) * t[u] as f64 * (1.0 - t[resi - u] as f64))
            };
            fill(#[inline(always)] |xr, yr| edge2d(xr, yr, hw, hh, aa, &base), b, sink);
        }
        // a picture, read smoothly between its pixels
        6 => {
            let (wh, hh, k, ky, pw, ph) = (p[0], p[1], p[2], p[3], p[4], p[5]);
            let (pwi, phi) = (pw as i64, ph as i64);
            let px = |ix: i64, iy: i64| -> f64 { if ix < 0 || iy < 0 || ix >= pwi || iy >= phi { 0.0 } else { t[(iy * pwi + ix) as usize] as f64 } };
            fill(#[inline(always)] |x, y| {
                let u = (x + wh) * k - 0.5;
                let v = (y + hh) * ky - 0.5;
                if u < -1.0 || v < -1.0 || u > pw || v > ph { return 0.0; }
                let (fi, fj) = (floor(u), floor(v));
                let (i, j, fu, fv) = (fi as i64, fj as i64, u - fi, v - fj);
                // (well inside the picture its four pixels are read with no check at its edges)
                let (a00, a10, a01, a11) = if i >= 0 && j >= 0 && i + 1 < pwi && j + 1 < phi {
                    let o = (j * pwi + i) as usize;
                    let q = &t[o..o + pwi as usize + 2];
                    (q[0] as f64, q[1] as f64, q[pwi as usize] as f64, q[pwi as usize + 1] as f64)
                } else {
                    (px(i, j), px(i + 1, j), px(i, j + 1), px(i + 1, j + 1))
                };
                (a00 * (1.0 - fu) + a10 * fu) * (1.0 - fv) + (a01 * (1.0 - fu) + a11 * fu) * fv
            }, b, sink);
        }
        _ => return 0,
    }
    1
}

/// The dab's coverage over the box into `out`, `w` a row.
#[no_mangle]
pub extern "C" fn dab(kind: u32, x0: f64, y0: f64, w: u32, h: u32, n: u32, cx: f64, cy: f64, cos: f64, sin: f64, fx: f64, fy: f64) -> u32 {
    let b = Box { x0, y0, w: w as usize, h: h as usize, n: n as usize, cx, cy, cos, sin, fx, fy, reach: -1.0, zx: f64::INFINITY, zy: f64::INFINITY, lim: f64::INFINITY };
    if b.w * b.h > OUT { return 0; }
    let o = unsafe { &mut *core::ptr::addr_of_mut!(O) };
    let w = b.w;
    // (pixels a row's reach leaves out are nothing)
    o[..b.w * b.h].fill(0.0);
    read(kind, &b, #[inline(always)] |i, j, v| o[j * w + i] = v)
}

/// The stroke's coverage of the box (`piece`, f32, `w` a row) after one dab, laid down as `Coverage.stamp` lays it (washing toward
/// `cap` and `avg`, or building up; Hard flow; Sharpness when `threshold` ≥ 0; a texture), step for step. `reach` ≥ 0 for a round dab.
#[no_mangle]
pub extern "C" fn stamp(kind: u32, x0: f64, y0: f64, w: u32, h: u32, n: u32, cx: f64, cy: f64, cos: f64, sin: f64, fx: f64, fy: f64, reach: f64, wash: u32, hard: u32, cap: f64, avg: f64, flow: f64, threshold: f64, soften: f64, tex_mode: i32, tex_soft: u32, tex_k: f64, tex_w: f64, tex_h: f64, tex_ox: f64, tex_oy: f64, tint_kind: u32, tr: f64, tg: f64, tb: f64) -> u32 {
    // (the dab's colour, mixed into `tint`: tint_kind 1 one colour (tr, tg, tb), 2 a colour picture tip's own (in `rgb_room`, at the tip's
    // place of each pixel's middle, as its `colourAt`))
    let (p, rgb, ct) = unsafe { (&*core::ptr::addr_of!(P), &*core::ptr::addr_of!(RGB), &mut *core::ptr::addr_of_mut!(TINT)) };
    let (pwh, phh, pk, pky, pw, ph) = (p[0], p[1], p[2], p[3], p[4], p[5]);
    // (a texture, when tex_mode ≥ 0: its pattern in `tex_room`)
    let mut tex = if tex_mode >= 0 { Some(texture::Texture::new(tex_w, tex_h, tex_ox, tex_oy, tex_mode, tex_soft != 0, tex_k)) } else { None };
    let (tx0, ty0) = (x0 as i64, y0 as i64);
    let (wash, hard, sharp) = (wash != 0, hard != 0, threshold >= 0.0);
    // (where the coverage is already as much as this dab can make it, the dab leaves it as it was to the last bit: washing with no Hard
    // flow, at `cap` or `avg` (the larger), `full` and `zero` below are both `dst`; building up, at 1, `1 - dst` is 0. A dab's own colour
    // still changes the pixel's colour there, so not with one. Most of a big brush's dabs fall on what the ones before it filled)
    let lim = if tint_kind != 0 || hard { f64::INFINITY } else if wash { if avg > cap { avg } else { cap } } else { 1.0 };
    let b = Box { x0, y0, w: w as usize, h: h as usize, n: n as usize, cx, cy, cos, sin, fx, fy, reach, zx: f64::INFINITY, zy: f64::INFINITY, lim };
    if b.w * b.h > PIECE_LEN { return 0; }
    let t = unsafe { &mut *core::ptr::addr_of_mut!(PIECE) };
    // (Sharpness in the original's 0 to 255 steps, as `sharpen`)
    let tol = trunc(255.0 - threshold * 255.0);
    let low = trunc(((100.0 - soften) * tol) / 100.0);
    let w = b.w;
    read(kind, &b, #[inline(always)] |i, j, a0| {
        let mut a = a0;
        if a <= 0.0 { return; }
        if sharp {
            let a8 = a * 255.0;
            a = if a8 > tol { 1.0 } else if a8 <= low { 0.0 } else { a };
        }
        if let Some(t) = &mut tex { a = t.at(tx0 + i as i64, ty0 + j as i64, a); }
        if a <= 0.0 { return; }
        let k = j * w + i;
        let dst = t[k] as f64;
        if tint_kind != 0 {
            let (r, g, bl) = if tint_kind == 1 { (tr, tg, tb) } else {
                let dx = x0 + i as f64 + 0.5 - cx;
                let dy = y0 + j as f64 + 0.5 - cy;
                let (xr, yr) = ((dx * cos + dy * sin) * fx, (-dx * sin + dy * cos) * fy);
                let pi = floor((xr + pwh) * pk);
                let pj = floor((yr + phh) * pky);
                let pi = if pi > pw - 1.0 { pw - 1.0 } else { pi };
                let pj = if pj > ph - 1.0 { ph - 1.0 } else { pj };
                let pi = if pi > 0.0 { pi } else { 0.0 };
                let pj = if pj > 0.0 { pj } else { 0.0 };
                let o = ((pj * pw + pi) * 3.0) as usize;
                (rgb[o] as f64, rgb[o + 1] as f64, rgb[o + 2] as f64)
            };
            let f = if dst <= 0.0 { 1.0 } else if wash { a * cap } else { (a * cap * flow) / (dst + (1.0 - dst) * a * cap * flow) };
            let c = k * 3;
            let (c0, c1, c2) = (ct[c] as f64, ct[c + 1] as f64, ct[c + 2] as f64);
            ct[c] = (c0 + (r - c0) * f) as f32;
            ct[c + 1] = (c1 + (g - c1) * f) as f32;
            ct[c + 2] = (c2 + (bl - c2) * f) as f32;
        }
        if !wash { t[k] = (dst + (1.0 - dst) * a * cap * flow) as f32; return; }
        let full = if avg > cap { if avg > dst { a * cap + (avg - a * cap) * (dst / avg) } else { dst } } else if cap > dst { dst + (cap - dst) * a } else { dst };
        let zero = if hard { a * cap + dst - a * cap * dst } else { dst };
        t[k] = (zero + (full - zero) * flow) as f32;
    })
}

/// The coverages in `out` (`w` × `h`, a row after another, from painting pixel (x0, y0)) passed through a texture (its pattern in
/// `tex_room`), as `textureFn` passes each: for a brush that works its dabs out in JavaScript (colour smudge), every pixel, the same values.
#[no_mangle]
pub extern "C" fn tex_box(x0: f64, y0: f64, w: u32, h: u32, tex_mode: i32, tex_soft: u32, tex_k: f64, tex_w: f64, tex_h: f64, tex_ox: f64, tex_oy: f64) -> u32 {
    let (w, h) = (w as usize, h as usize);
    if w * h > OUT || tex_mode < 0 { return 0; }
    let o = unsafe { &mut *core::ptr::addr_of_mut!(O) };
    let mut t = texture::Texture::new(tex_w, tex_h, tex_ox, tex_oy, tex_mode, tex_soft != 0, tex_k);
    let (x0, y0) = (x0 as i64, y0 as i64);
    for j in 0..h {
        for i in 0..w {
            let k = j * w + i;
            o[k] = t.at(x0 + i as i64, y0 + j as i64, o[k]);
        }
    }
    1
}

/// A stroke's coverage shown as pixels (`Coverage.pixels` with no mask and no selection), for a part of a square: its coverage in
/// `piece` (`w` × `h`, from painting pixel (x0, y0)), its own colours in `tint` when `own` (else r, g, b everywhere), written to `px_out`
/// as 8-bit RGBA, alpha the coverage rounded with ordered noise: the same bytes.
static mut PX: [u8; PIECE_LEN * 4] = [0; PIECE_LEN * 4];
#[no_mangle]
pub extern "C" fn px_out() -> *mut u8 { core::ptr::addr_of_mut!(PX) as *mut u8 }
const BAYER: [f64; 16] = [0.5 / 16.0, 8.5 / 16.0, 2.5 / 16.0, 10.5 / 16.0, 12.5 / 16.0, 4.5 / 16.0, 14.5 / 16.0, 6.5 / 16.0, 3.5 / 16.0, 11.5 / 16.0, 1.5 / 16.0, 9.5 / 16.0, 15.5 / 16.0, 7.5 / 16.0, 13.5 / 16.0, 5.5 / 16.0];
/// A number put in a `Uint8ClampedArray`: clamped, rounded half to even.
#[inline(always)]
fn clamped8(v: f64) -> u8 { if !(v > 0.0) { 0 } else if v >= 255.0 { 255 } else { v.round_ties_even() as u8 } }
#[no_mangle]
pub extern "C" fn cov_bytes(w: u32, h: u32, x0: u32, y0: u32, own: u32, r: f64, g: f64, b: f64) -> u32 {
    let (w, h) = (w as usize, h as usize);
    if w * h > PIECE_LEN { return 0; }
    let (t, ct, px) = unsafe { (&*core::ptr::addr_of!(PIECE), &*core::ptr::addr_of!(TINT), &mut *core::ptr::addr_of_mut!(PX)) };
    let (r8, g8, b8) = (clamped8(r), clamped8(g), clamped8(b));
    for j in 0..h {
        let brow = (((y0 as usize + j) & 3) << 2) as usize;
        for i in 0..w {
            let k = j * w + i;
            let o = k * 4;
            px[o] = 0; px[o + 1] = 0; px[o + 2] = 0; px[o + 3] = 0;
            let a = t[k] as f64;
            if a <= 0.0 { continue; }
            let v = (a * 255.0 + BAYER[brow + ((x0 as usize + i) & 3)]).floor();
            if v <= 0.0 { continue; }
            if own != 0 {
                let c = k * 3;
                px[o] = clamped8(ct[c] as f64); px[o + 1] = clamped8(ct[c + 1] as f64); px[o + 2] = clamped8(ct[c + 2] as f64);
            } else { px[o] = r8; px[o + 1] = g8; px[o + 2] = b8; }
            px[o + 3] = if v > 255.0 { 255 } else { v as u8 };
        }
    }
    1
}
