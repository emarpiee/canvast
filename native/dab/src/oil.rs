//! Oilpaint (`oilpaint` of `src/painting/filter-art.ts`): each pixel the average of the commonest brightness band round it, its counts
//! bytes that wrap past 255 and its sums 32-bit floats added in the page's order. The bands come from the page.

static mut SRC: Vec<u8> = Vec::new();
static mut BAND: Vec<i16> = Vec::new();
static mut OUT: Vec<u8> = Vec::new();

/// Room for a layer of `n` pixels (RGBA) and a box of `m`; the layer's address (its bands: `oil_band`, the box's result: `oil_out`).
#[no_mangle]
pub extern "C" fn oil_room(n: u32, m: u32) -> *mut u8 {
    let (s, b, o) = unsafe { (&mut *core::ptr::addr_of_mut!(SRC), &mut *core::ptr::addr_of_mut!(BAND), &mut *core::ptr::addr_of_mut!(OUT)) };
    if s.len() < n as usize * 4 { s.resize(n as usize * 4, 0); }
    if b.len() < n as usize { b.resize(n as usize, 0); }
    if o.len() < m as usize * 4 { o.resize(m as usize * 4, 0); }
    s.as_mut_ptr()
}
#[no_mangle]
pub extern "C" fn oil_band() -> *mut i16 { unsafe { (*core::ptr::addr_of_mut!(BAND)).as_mut_ptr() } }
#[no_mangle]
pub extern "C" fn oil_out() -> *mut u8 { unsafe { (*core::ptr::addr_of_mut!(OUT)).as_mut_ptr() } }

#[no_mangle]
pub extern "C" fn oilpaint(sw: u32, sh: u32, ox: u32, oy: u32, w: u32, h: u32, r: u32, smooth: u32) -> u32 {
    let (src, band, out) = unsafe { (&*core::ptr::addr_of!(SRC), &*core::ptr::addr_of!(BAND), &mut *core::ptr::addr_of_mut!(OUT)) };
    let (sw, sh, ox, oy, w, h, r, smooth) = (sw as i64, sh as i64, ox as i64, oy as i64, w as usize, h as usize, r as i64, smooth as usize);
    if src.len() < (sw * sh * 4) as usize || band.len() < (sw * sh) as usize || out.len() < w * h * 4 { return 0; }
    let mut n8 = [0f32; 256];
    for i in 0..256 { n8[i] = (i as f64 / 255.0) as f32; }
    let mut count = vec![0u8; smooth + 1];
    let mut sums = vec![0f32; (smooth + 1) * 4];
    let mut touched = vec![0usize; ((2 * r + 1) * (2 * r + 1)) as usize];
    for by in 0..h {
        let cy = oy + by as i64;
        let (y0, y1) = (core::cmp::max(0, cy - r), core::cmp::min(sh - 1, cy + r));
        for bx in 0..w {
            let cx = ox + bx as i64;
            let o = (by * w + bx) * 4;
            let ca = src[((cy * sw + cx) * 4 + 3) as usize];
            if ca == 0 { out[o..o + 4].fill(0); continue; }
            let mut nt = 0usize;
            let (x0, x1) = (core::cmp::max(0, cx - r), core::cmp::min(sw - 1, cx + r));
            for y in y0..=y1 {
                let row = y * sw;
                for x in x0..=x1 {
                    let p = (row + x) as usize;
                    let b = band[p];
                    if b < 0 { continue; }
                    let (b, i) = (b as usize, p * 4);
                    let s = b * 4;
                    let c = count[b].wrapping_add(1);
                    count[b] = c;
                    if c == 1 {
                        touched[nt] = b;
                        nt += 1;
                        for k in 0..4 { sums[s + k] = n8[src[i + k] as usize]; }
                    } else {
                        for k in 0..4 { sums[s + k] += n8[src[i + k] as usize]; }
                    }
                }
            }
            let (mut best, mut most) = (0usize, 0u8);
            for t in 0..nt {
                let b = touched[t];
                let c = count[b];
                if c > most || (c == most && b < best) { best = b; most = c; }
            }
            if most == 0 { out[o..o + 4].fill(0); }
            else {
                for k in 0..4 {
                    let v = (255.0 * ((sums[best * 4 + k] as f64 / most as f64) as f32 as f64)) as f32 as f64;
                    let t = v.trunc();
                    out[o + k] = if t <= 0.0 { 0 } else if t >= 255.0 { 255 } else { t as u8 };
                }
            }
            if ca == 255 { out[o + 3] = 255; }
            for t in 0..nt { count[touched[t]] = 0; }
        }
    }
    1
}
