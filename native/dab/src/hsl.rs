//! The hue, saturation and lightness blend modes of a layer (`HSL_MODES` and `hslLayer` of `src/painting/composite-ops.ts`): the page's
//! sums expression for expression, in 64-bit numbers rounded to 32 bits exactly where it rounds (`F`), so every byte is the same.

use crate::comp::{blend3, div_c, mul3, union, BUF};

/// The page's `Math.fround`.
#[inline(always)]
fn f(x: f64) -> f64 { x as f32 as f64 }
const FEPS: f64 = 1.1920928955078125e-7;
/// JavaScript's `Math.max` and `Math.min` (NaN if either is; −0 below 0).
#[inline(always)]
fn jmax(a: f64, b: f64) -> f64 { if a.is_nan() || b.is_nan() { f64::NAN } else if a > b { a } else if b > a { b } else if a == 0.0 && a.is_sign_negative() { b } else { a } }
#[inline(always)]
fn jmin(a: f64, b: f64) -> f64 { if a.is_nan() || b.is_nan() { f64::NAN } else if a < b { a } else if b < a { b } else if a == 0.0 && a.is_sign_negative() { a } else { b } }
#[inline(always)]
fn max3(a: f64, b: f64, c: f64) -> f64 { jmax(jmax(a, b), c) }
#[inline(always)]
fn min3(a: f64, b: f64, c: f64) -> f64 { jmin(jmin(a, b), c) }

const HSY: u32 = 0;
const HSI: u32 = 1;
const HSL: u32 = 2;
const HSV: u32 = 3;

fn light_of(t: u32, r: f64, g: f64, b: f64) -> f64 {
    if t == HSY { return f(f(f(f(0.299) * r) + f(f(0.587) * g)) + f(f(0.114) * b)); }
    if t == HSI { return f(f(f(r + g) + b) * f(0.33333333333333333333)); }
    if t == HSL { return f(f(max3(r, g, b) + min3(r, g, b)) * 0.5); }
    max3(r, g, b)
}
fn sat_of(t: u32, r: f64, g: f64, b: f64) -> f64 {
    let (mx, mn) = (max3(r, g, b), min3(r, g, b));
    let chroma = f(mx - mn);
    if t == HSY { return chroma; }
    if t == HSI { return if chroma > FEPS { f(1.0 - f(mn / light_of(HSI, r, g, b))) } else { 0.0 }; }
    if t == HSL {
        let dv = f(1.0 - (f(f(2.0 * f(f(mx + mn) * 0.5)) - 1.0)).abs());
        return if dv > FEPS { f(chroma / dv) } else { 0.0 };
    }
    if mx > FEPS { f(chroma / mx) } else { 0.0 }
}
fn tone_map(t: u32, d: &mut [f64; 3]) {
    let (mut r, mut g, mut b) = (d[0], d[1], d[2]);
    let (l, n, x) = (light_of(t, r, g, b), min3(r, g, b), max3(r, g, b));
    if n < 0.0 {
        let stretch = f(l - n);
        if l <= f(0.00001) || stretch < FEPS { r = 0.0; g = 0.0; b = 0.0; } else {
            let iln = f(1.0 / stretch);
            r = f(l + f(f(f(r - l) * l) * iln));
            g = f(l + f(f(f(g - l) * l) * iln));
            b = f(l + f(f(f(b - l) * l) * iln));
        }
    }
    if x > 1.0 {
        let stretch = f(x - l);
        if l > 1.0 || stretch < FEPS {
            if t != HSV { r = 1.0; g = 1.0; b = 1.0; } else { r = jmin(r, 1.0); g = jmin(g, 1.0); b = jmin(b, 1.0); }
        } else {
            let (il, ixl) = (f(1.0 - l), f(1.0 / stretch));
            r = f(l + f(f(f(r - l) * il) * ixl));
            g = f(l + f(f(f(g - l) * il) * ixl));
            b = f(l + f(f(f(b - l) * il) * ixl));
        }
    }
    *d = [r, g, b];
}
fn add_light(t: u32, d: &mut [f64; 3], light: f64) {
    d[0] = f(d[0] + light);
    d[1] = f(d[1] + light);
    d[2] = f(d[2] + light);
    tone_map(t, d);
}
fn set_light(t: u32, d: &mut [f64; 3], light: f64) { let l = light_of(t, d[0], d[1], d[2]); add_light(t, d, f(light - l)); }
fn set_sat(d: &mut [f64; 3], sat: f64) {
    let (mut mn, mut md, mut mx) = (0usize, 1usize, 2usize);
    if d[md] < d[mn] { core::mem::swap(&mut mn, &mut md); }
    if d[mx] < d[md] { core::mem::swap(&mut md, &mut mx); }
    if d[md] < d[mn] { core::mem::swap(&mut mn, &mut md); }
    if f(d[mx] - d[mn]) > FEPS {
        d[md] = f(f(f(d[md] - d[mn]) * sat) / f(d[mx] - d[mn]));
        d[mx] = sat;
        d[mn] = 0.0;
    } else { *d = [0.0, 0.0, 0.0]; }
}
#[inline(always)]
fn light3(t: u32, d: &[f64; 3]) -> f64 { light_of(t, d[0], d[1], d[2]) }
#[inline(always)]
fn sat3(t: u32, d: &[f64; 3]) -> f64 { sat_of(t, d[0], d[1], d[2]) }

/// Mode `m` (its place in the page's `HSL_ORDER`) on the source colour `s` and the colour under `d` (0 to 1), `d` changed in place.
fn mode(m: u32, s: &[f64; 3], d: &mut [f64; 3]) {
    if m < 32 {
        let t = m / 8;
        match m % 8 {
            0 => { let lum = light3(t, d); *d = *s; set_light(t, d, lum); }
            1 => { let (sv, lum) = (sat3(t, d), light3(t, d)); *d = *s; set_sat(d, sv); set_light(t, d, lum); }
            2 => { let (sv, lum) = (sat3(t, s), light3(t, d)); set_sat(d, sv); set_light(t, d, lum); }
            3 => { let l = light3(t, s); set_light(t, d, l); }
            4 => { let sd = sat3(t, d); let sv = f(sd + f(f(1.0 - sd) * sat3(t, s))); let lum = light3(t, d); set_sat(d, sv); set_light(t, d, lum); }
            5 => { let sv = f(sat3(t, d) * sat3(t, s)); let lum = light3(t, d); set_sat(d, sv); set_light(t, d, lum); }
            6 => { let l = light3(t, s); add_light(t, d, l); }
            _ => { let l = f(light3(t, s) - 1.0); add_light(t, d, l); }
        }
        return;
    }
    match m {
        32 => { let l = light3(HSY, d); let dark = f(1.0 - l); for c in 0..3 { d[c] = f(l + f(s[c] * dark)); } }
        33 => { if light3(HSY, d) > light3(HSY, s) { *d = *s; } }
        34 => { if light3(HSY, d) < light3(HSY, s) { *d = *s; } }
        35 | 36 => {
            let (k, knee) = if m == 35 { (1.0 / 0.215686, 0.01925) } else { (2.0, 0.4) };
            for c in 0..3 {
                let t = f(f(s[c] * d[c]) * k);
                d[c] = if t > 1.0 { f(1.0 + (t - 1.0) * (t - 1.0) * knee) } else { t };
            }
            tone_map(HSI, d);
        }
        37 => { d[0] = f(s[0] + f(d[0] - 0.5)); d[1] = f(s[1] + f(d[1] - 0.5)); d[2] = f(s[2] + f(d[2] - 1.0)); }
        _ => {
            if s[2].abs() <= 1e-5 { return; }
            let (tx, ty, tz) = (f(f(2.0 * s[0]) - 1.0), f(f(2.0 * s[1]) - 1.0), f(2.0 * s[2]));
            let (ux, uy, uz) = (f(f(-2.0 * d[0]) + 1.0), f(f(-2.0 * d[1]) + 1.0), f(f(2.0 * d[2]) - 1.0));
            let mut k = f(f(f(f(tx * ux) + f(ty * uy)) + f(tz * uz)) / tz);
            let (mut rx, mut ry, mut rz) = (f(f(tx * k) - ux), f(f(ty * k) - uy), f(f(tz * k) - uz));
            let len = f(f(f(rx * rx) + f(ry * ry)) + f(rz * rz));
            if len == 0.0 { return; }
            k = f(1.0 / f(len.sqrt()));
            rx = f(rx * k);
            ry = f(ry * k);
            rz = f(rz * k);
            d[0] = f(rx * 0.5 + 0.5);
            d[1] = f(ry * 0.5 + 0.5);
            d[2] = f(rz * 0.5 + 0.5);
        }
    }
}

/// The page's `u8f`: a 0 to 1 float to a byte, in float; NaN goes to 0.
#[inline(always)]
fn u8f(v: f64) -> i32 { let x = f(f(v) * 255.0); if x > 0.0 { if x >= 255.0 { 255 } else { f(x + 0.5) as i32 } } else { 0 } }
#[inline(always)]
fn to_f(v: u8) -> f64 { f(v as f64 / 255.0) }

/// The `n` pixels under (in `blend_room`) composited with the layer's by mode `m` at opacity `op8`, in place, as `hslLayer`.
#[no_mangle]
pub extern "C" fn hsl_layer(n: u32, m: u32, op8: u32) -> u32 {
    let b = unsafe { &mut *core::ptr::addr_of_mut!(BUF) };
    let n = n as usize;
    if b.len() < n * 8 || m > 38 { return 0; }
    let (dd, ss) = b.split_at_mut(n * 4);
    let op8 = op8 as i32;
    for i in (0..n * 4).step_by(4) {
        if ss[i + 3] == 0 { continue; }
        let (sa, da) = (mul3(ss[i + 3] as i32, 255, op8), dd[i + 3] as i32);
        let na = union(sa, da);
        if na == 0 { continue; }
        let s3 = [to_f(ss[i]), to_f(ss[i + 1]), to_f(ss[i + 2])];
        let mut d3 = [to_f(dd[i]), to_f(dd[i + 1]), to_f(dd[i + 2])];
        mode(m, &s3, &mut d3);
        for c in 0..3 { dd[i + c] = div_c(blend3(ss[i + c] as i32, sa, dd[i + c] as i32, da, u8f(d3[c])), na) as u8; }
        dd[i + 3] = na as u8;
    }
    1
}
