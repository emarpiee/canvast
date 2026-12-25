//! A layer composited onto what is under it by a separable blend mode (`sepLayer` and `blendLayer` of
//! `src/painting/composite-ops.ts`): the original's 8-bit integer maths step for step, the mode itself a 256 × 256 table the page
//! fills from its own function (so every mode gives the very bytes it gives).

pub(crate) static mut BUF: Vec<u8> = Vec::new();

/// Room for `n` pixels under (first), `n` of the layer (next) and the mode's table (last, 65536 bytes); its address.
#[no_mangle]
pub extern "C" fn blend_room(n: u32) -> *mut u8 {
    let b = unsafe { &mut *core::ptr::addr_of_mut!(BUF) };
    let len = n as usize * 8 + 65536;
    if b.len() < len { b.resize(len, 0); }
    b.as_mut_ptr()
}

/// a × b / 255 rounded (UINT8_MULT).
#[inline(always)]
fn mul(a: i32, b: i32) -> i32 { let c = a * b + 0x80; ((c >> 8) + c) >> 8 }
/// a × b × c / 65025 rounded (UINT8_MULT3), in unsigned 32 bits as the page's `>>>`.
#[inline(always)]
pub(crate) fn mul3(a: i32, b: i32, c: i32) -> i32 { let t = (a * b * c + 0x7f5b) as u32; (((t >> 7) + t) >> 16) as i32 }
/// a × 255 / b rounded (UINT8_DIVIDE), a and b not negative, b not 0.
#[inline(always)]
fn div(a: i32, b: i32) -> i32 { (a * 255 + (b >> 1)) / b }
#[inline(always)]
pub(crate) fn div_c(a: i32, b: i32) -> i32 { let v = div(a, b); if v < 255 { v } else { 255 } }
#[inline(always)]
fn lerp(a: i32, b: i32, t: i32) -> i32 { let c = (b - a) * t + 0x80; let c = ((c >> 8) + c) >> 8; (c + a) & 255 }
#[inline(always)]
pub(crate) fn union(a: i32, b: i32) -> i32 { a + b - mul(a, b) }
#[inline(always)]
pub(crate) fn blend3(s: i32, sa: i32, d: i32, da: i32, cf: i32) -> i32 { mul3(255 - sa, da, d) + mul3(255 - da, sa, s) + mul3(sa, da, cf) }

/// The `n` pixels under composited with the layer's by the table's mode at opacity `op8` (0 to 255), in place.
#[no_mangle]
pub extern "C" fn sep_layer(n: u32, op8: u32) -> u32 {
    let b = unsafe { &mut *core::ptr::addr_of_mut!(BUF) };
    let n = n as usize;
    if b.len() < n * 8 + 65536 { return 0; }
    let (d, rest) = b.split_at_mut(n * 4);
    let (s, lut) = rest.split_at_mut(n * 4);
    let lut = &lut[..65536];
    let op8 = op8 as i32;
    for i in (0..n * 4).step_by(4) {
        let s3 = s[i + 3] as i32;
        // (only where the layer has paint, as the page skips the rest)
        if s3 == 0 { continue; }
        let sa = mul3(s3, 255, op8);
        if sa == 0 { continue; }
        let da = d[i + 3] as i32;
        if da == 0 {
            d[i] = s[i];
            d[i + 1] = s[i + 1];
            d[i + 2] = s[i + 2];
            d[i + 3] = sa as u8;
            continue;
        }
        for c in 0..3 {
            let (sc, dc) = (s[i + c] as i32, d[i + c] as i32);
            let cf = lut[(sc as usize) * 256 + dc as usize] as i32;
            d[i + c] = (if da == 255 { lerp(dc, cf, sa) } else if sa == 255 { lerp(sc, cf, da) } else { div_c(blend3(sc, sa, dc, da, cf), union(sa, da)) }) as u8;
        }
        d[i + 3] = if da == 255 || sa == 255 { 255 } else { union(sa, da) as u8 };
    }
    1
}
