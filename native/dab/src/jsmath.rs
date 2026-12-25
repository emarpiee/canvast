//! The engines' own maths where it differs from Rust's: results made from it are the page's, bit for bit (checked against V8 over
//! every Lab input of an 8-bit colour and ten million random numbers).

/// The engines' cube root (`Math.cbrt`: the classic fdlibm routine, error under 0.667 of a last bit), step for step, so a result made
/// from it is the page's (Rust's own `cbrt` is rounded exactly, and differs in the last bit for about one value in twelve).
pub(crate) fn js_cbrt(x: f64) -> f64 {
    const B1: u32 = 715094163;
    const B2: u32 = 696219795;
    const P0: f64 = 1.87595182427177009643;
    const P1: f64 = -1.88497979543377169875;
    const P2: f64 = 1.621429720105354466140;
    const P3: f64 = -0.758397934778766047437;
    const P4: f64 = 0.145996192886612446982;
    let mut ui = x.to_bits();
    let mut hx = (ui >> 32) as u32 & 0x7fffffff;
    if hx >= 0x7ff00000 { return x + x; }
    if hx < 0x00100000 {
        ui = (x * f64::from_bits(0x4350000000000000)).to_bits();
        hx = (ui >> 32) as u32 & 0x7fffffff;
        if hx == 0 { return x; }
        hx = hx / 3 + B2;
    } else {
        hx = hx / 3 + B1;
    }
    ui &= 1u64 << 63;
    ui |= (hx as u64) << 32;
    let mut t = f64::from_bits(ui);
    let r = (t * t) * (t / x);
    t = t * ((P0 + r * (P1 + r * P2)) + ((r * r) * r) * (P3 + r * P4));
    let u = (t.to_bits().wrapping_add(0x80000000)) & 0xffffffffc0000000;
    t = f64::from_bits(u);
    let s = t * t;
    let mut r = x / s;
    let w = t + t;
    r = (r - t) / (w + r);
    t + t * r
}

