//! A colour smudge dab mixed and laid in (`smudgeDab` of `src/painting/colour-smudge.ts`): the paint under the dab, or a base of its
//! own, mixed by up to two steps as `mixAll` mixes (copied part way, copied all, put over), then copied into the layer by the dab's shape.
//! The same arithmetic in the same order: each step in 64 bits, each value kept in 32 as the page's Float32Array keeps it.

static mut BUF: Vec<f32> = Vec::new();

/// Room for four slots of `n` pixels (four numbers each), then the shape (`n` numbers), then two colours (eight numbers); its address.
#[no_mangle]
pub extern "C" fn smudge_room(n: u32) -> *mut f32 {
    let b = unsafe { &mut *core::ptr::addr_of_mut!(BUF) };
    let len = n as usize * 17 + 8;
    if b.len() < len { b.resize(len, 0.0); }
    b.as_mut_ptr()
}

/// One step: its kind (1 copied part way, 2 copied all, 3 put over), where its paint is (a slot, or −1: its colour, the same for every
/// pixel) and its rate.
#[derive(Clone, Copy)]
struct Step { kind: u32, slot: i32, rate: f64 }

/// Pixels `j0` to `j1` of the `n` of slot 2 (the layer under the dab) mixed and laid in, in place: from slot `base` (−1: the layer's own
/// pixel), each of the `ns` steps, then copied in by the shape times `fo`, where it is above nothing.
#[no_mangle]
pub extern "C" fn smudge_lay(n: u32, j0: u32, j1: u32, base: i32, ns: u32, k1: u32, s1: i32, r1: f64, k2: u32, s2: i32, r2: f64, fo: f64) -> u32 {
    let b = unsafe { &mut *core::ptr::addr_of_mut!(BUF) };
    let n = n as usize;
    if b.len() < n * 17 + 8 { return 0; }
    let steps = [Step { kind: k1, slot: s1, rate: r1 }, Step { kind: k2, slot: s2, rate: r2 }];
    let ns = (ns as usize).min(2);
    let (slots, rest) = b.split_at_mut(n * 16);
    let (mask, cols) = rest.split_at_mut(n);
    let cols: [f32; 8] = [cols[0], cols[1], cols[2], cols[3], cols[4], cols[5], cols[6], cols[7]];
    let (j0, j1) = (j0 as usize, (j1 as usize).min(n));
    for j in j0..j1 {
        let m = mask[j] as f64 * fo;
        if m <= 0.0 { continue; }
        let i = j * 4;
        let d = 2 * n * 4 + i;
        let (p0, p1, p2, p3) = (slots[d] as f64, slots[d + 1] as f64, slots[d + 2] as f64, slots[d + 3] as f64);
        let (mut v0, mut v1, mut v2, mut v3) = if base >= 0 {
            let o = base as usize * n * 4 + i;
            (slots[o] as f64, slots[o + 1] as f64, slots[o + 2] as f64, slots[o + 3] as f64)
        } else { (p0, p1, p2, p3) };
        for (q, st) in steps.iter().enumerate().take(ns) {
            let (s0, s1, s2, s3) = if st.slot >= 0 {
                let o = st.slot as usize * n * 4 + i;
                (slots[o] as f64, slots[o + 1] as f64, slots[o + 2] as f64, slots[o + 3] as f64)
            } else { (cols[q * 4] as f64, cols[q * 4 + 1] as f64, cols[q * 4 + 2] as f64, cols[q * 4 + 3] as f64) };
            let r = st.rate;
            match st.kind {
                1 => {
                    v0 = (v0 + (s0 - v0) * r) as f32 as f64;
                    v1 = (v1 + (s1 - v1) * r) as f32 as f64;
                    v2 = (v2 + (s2 - v2) * r) as f32 as f64;
                    v3 = (v3 + (s3 - v3) * r) as f32 as f64;
                }
                2 => { v0 = s0; v1 = s1; v2 = s2; v3 = s3; }
                3 => {
                    let sa = s3 * r;
                    if !(sa <= 0.0) {
                        let k = 1.0 - sa;
                        v0 = (s0 * r + v0 * k) as f32 as f64;
                        v1 = (s1 * r + v1 * k) as f32 as f64;
                        v2 = (s2 * r + v2 * k) as f32 as f64;
                        v3 = (sa + v3 * k) as f32 as f64;
                    }
                }
                _ => {}
            }
        }
        if m >= 1.0 {
            slots[d] = v0 as f32; slots[d + 1] = v1 as f32; slots[d + 2] = v2 as f32; slots[d + 3] = v3 as f32;
        } else {
            slots[d] = (p0 + (v0 - p0) * m) as f32;
            slots[d + 1] = (p1 + (v1 - p1) * m) as f32;
            slots[d + 2] = (p2 + (v2 - p2) * m) as f32;
            slots[d + 3] = (p3 + (v3 - p3) * m) as f32;
        }
    }
    1
}
