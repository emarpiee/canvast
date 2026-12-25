//! A brush texture's part in a dab (`textureFn` and `textureMode` of `src/painting/resources.ts`), mode for mode with the same formulas:
//! the pattern's grey `s` at a painting pixel changes the dab's coverage `d`.

static mut TEX: Vec<f32> = Vec::new();

/// Room for a pattern of `len` greys; its address.
#[no_mangle]
pub extern "C" fn tex_room(len: u32) -> *mut f32 {
    let t = unsafe { &mut *core::ptr::addr_of_mut!(TEX) };
    if t.len() < len as usize { t.resize(len as usize, 0.0); }
    t.as_mut_ptr()
}

/// The texture of a stroke: its pattern (`w` × `h`, repeated, its corner at (ox, oy)), its mode (its place in `TEXTURE_MODES`), soft
/// or not, and its strength.
pub struct Texture { pub w: f64, pub h: f64, pub ox: f64, pub oy: f64, pub mode: i32, pub soft: bool, pub k: f64, at: (i64, i64, usize, i64) }

impl Texture {
    pub fn new(w: f64, h: f64, ox: f64, oy: f64, mode: i32, soft: bool, k: f64) -> Texture { Texture { w, h, ox, oy, mode, soft, k, at: (i64::MIN, i64::MIN, 0, 0) } }
    /// The pattern's grey at painting pixel (x, y), whole numbers; the place of the last one is kept, so the next pixel of a row is
    /// one step on (`((v % w) + w) % w` of the page, worked out only when a row starts).
    #[inline(always)]
    fn grey(&mut self, x: i64, y: i64) -> f64 {
        let t = unsafe { &*core::ptr::addr_of!(TEX) };
        let (w, h) = (self.w as i64, self.h as i64);
        let (lx, ly, mut row, mut ix) = self.at;
        if y != ly { row = ((y - self.oy as i64).rem_euclid(h) * w) as usize; }
        if y == ly && x == lx + 1 {
            ix += 1;
            if ix == w { ix = 0; }
        } else {
            ix = (x - self.ox as i64).rem_euclid(w);
        }
        self.at = (x, y, row, ix);
        t[row + ix as usize] as f64
    }
}

#[inline(always)]
fn clamp01(v: f64) -> f64 { if v < 0.0 { 0.0 } else if v > 1.0 { 1.0 } else { v } }
#[inline(always)]
fn union(a: f64, b: f64) -> f64 { a + b - a * b }
#[inline(always)]
fn dodge(s: f64, d: f64) -> f64 { if s >= 1.0 { if d <= 0.0 { 0.0 } else { 1.0 } } else { clamp01(d / (1.0 - s)) } }
#[inline(always)]
fn burn(s: f64, d: f64) -> f64 { if d >= 1.0 { 1.0 } else if s <= 0.0 { 0.0 } else { 1.0 - f64::min(1.0, (1.0 - d) / s) } }
#[inline(always)]
fn overlay(s: f64, d: f64) -> f64 { if d > 0.5 { union(2.0 * d - 1.0, s) } else { 2.0 * d * s } }
#[inline(always)]
fn hard_mix_softer(s: f64, d: f64) -> f64 { clamp01(3.0 * d - 2.0 * (1.0 - s)) }
/// JavaScript's `Math.max` and `Math.min` of two numbers that are not NaN.
#[inline(always)]
fn max(a: f64, b: f64) -> f64 { if a > b { a } else { b } }
#[inline(always)]
fn min(a: f64, b: f64) -> f64 { if a < b { a } else { b } }

impl Texture {
    /// The coverage `d` at painting pixel (x, y) through the texture.
    #[inline(always)]
    pub fn at(&mut self, x: i64, y: i64, d: f64) -> f64 {
        let s = self.grey(x, y);
        let k = self.k;
        let (ik, hh) = (1.0 - k, 0.99 * k);
        let ih = 1.0 - hh;
        let soft = self.soft;
        // (the order of TEXTURE_MODES; lightness and gradient leave the coverage as multiply does)
        match self.mode {
            1 => if soft { max(0.0, d - s * k) } else { max(0.0, d - (s + ik)) },
            4 => if soft { min(union(s, ik), d) } else { min(s, d * k) },
            5 => if soft { overlay(union(s, ik), d) } else { overlay(s, d * k) },
            6 => if soft { dodge(s * k, d) } else { dodge(s, d * k) },
            7 => if soft { burn(union(s, ik), d) } else { burn(s, d * k) },
            8 => if soft { if d <= 0.0 { 0.0 } else { min(1.0, s * k + d) } } else if d <= 0.0 { 0.0 } else { min(1.0, s + d * k) },
            9 => if soft { max(0.0, union(s, ik) + d - 1.0) } else { max(0.0, s + d * k - 1.0) },
            10 => if soft { (if union(s, ik) + d > 1.0 { 1.0 } else { 0.0 }) * union(d, k) } else if s + d * k > 1.0 { 1.0 } else { 0.0 },
            11 => if soft { hard_mix_softer(s * k, d) } else { hard_mix_softer(s, d * k) },
            12 => if soft { clamp01(d / ih - s * hh) } else { clamp01(d / ih - (s + ih)) },
            13 => if soft {
                let (md, st) = (d / ih, s * hh);
                clamp01(max(md * (1.0 - st), md - st))
            } else {
                let md = d / ih - ih;
                clamp01(max(md * (1.0 - s), md - s))
            },
            14 => if soft { clamp01(d + d * 9.0 * k - s * k) } else { clamp01(d * 10.0 * k - s) },
            15 => if soft {
                let (md, st) = (d + d * 9.0 * k, s * k);
                clamp01(max(md * (1.0 - st), md - st))
            } else {
                let md = d * 10.0 * k;
                clamp01(max((1.0 - s) * md, md - s))
            },
            _ => if soft { union(s, ik) * d } else { s * d * k },
        }
    }
}
