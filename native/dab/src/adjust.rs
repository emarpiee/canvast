//! HSV Adjustment and Color Balance (`hsvAdjust` and `colorBalance` of `src/painting/filter-adjust.ts`): each pixel's colour models
//! and sums expression for expression in 64-bit numbers, rounded to 32 bits where the page rounds, with the page's shared result `T3`
//! carried in and out (a case the page's tables do not cover leaves it as it was, as there).

static mut PX: Vec<u8> = Vec::new();
static mut PAR: [f64; 24] = [0.0; 24];
/// Colour Balance's colours already worked out in one run: a colour (RGB, plus one: 0 is none) and its result, by a hash of it.
static mut BAL_KEYS: [u32; 65536] = [0; 65536];
static mut BAL_VALS: [u32; 65536] = [0; 65536];

/// Room for `n` pixels (changed in place); their address. The settings and `T3` go in `adjust_params`.
#[no_mangle]
pub extern "C" fn adjust_room(n: u32) -> *mut u8 {
    let p = unsafe { &mut *core::ptr::addr_of_mut!(PX) };
    if p.len() < n as usize * 4 { p.resize(n as usize * 4, 0); }
    p.as_mut_ptr()
}
#[no_mangle]
pub extern "C" fn adjust_params() -> *mut f64 { core::ptr::addr_of_mut!(PAR) as *mut f64 }

#[inline(always)]
fn f(x: f64) -> f64 { x as f32 as f64 }
#[inline(always)]
fn u8f(i: u8) -> f64 { f(i as f64 / 255.0) }
#[inline(always)]
fn jmax(a: f64, b: f64) -> f64 { if a.is_nan() || b.is_nan() { f64::NAN } else if a > b { a } else if b > a { b } else if a == 0.0 && a.is_sign_negative() { b } else { a } }
#[inline(always)]
fn jmin(a: f64, b: f64) -> f64 { if a.is_nan() || b.is_nan() { f64::NAN } else if a < b { a } else if b < a { b } else if a == 0.0 && a.is_sign_negative() { a } else { b } }
#[inline(always)]
fn clamp01(v: f64) -> f64 { if v < 0.0 { 0.0 } else if v > 1.0 { 1.0 } else { v } }
/// The page's `f2u8` stored in a byte array (NaN goes to 0).
#[inline(always)]
fn f2u8(x: f64) -> u8 {
    let v = f(x * 255.0);
    let r = f((if v < 0.0 { 0.0 } else if v > 255.0 { 255.0 } else { v }) + 0.5).floor();
    if r.is_nan() || r <= 0.0 { 0 } else if r >= 255.0 { 255 } else { r as u8 }
}
/// `a % m` (m > 0) as JavaScript and `fmod` give it, exactly: within one m either side a subtraction is exact (Sterbenz), so the slow
/// library call (WebAssembly has no remainder instruction) is left for the rest.
#[inline(always)]
fn rem(a: f64, m: f64) -> f64 {
    if a >= 0.0 { if a < m { a } else if a < m + m { a - m } else { a % m } }
    else if a > -m { a } else if a > -(m + m) { a + m } else { a % m }
}
#[inline(always)]
fn norm_deg(mut a: f64) -> f64 { if a < 0.0 { a = 360.0 + rem(a, 360.0); } if a >= 360.0 { rem(a, 360.0) } else { a } }
/// A table's place as the page's array index: -0 is 0, anything else not 0 to 5 is no entry.
#[inline(always)]
fn slot(i: f64) -> Option<usize> { if i == 0.0 { Some(0) } else if i >= 1.0 && i <= 5.0 && i.fract() == 0.0 { Some(i as usize) } else { None } }

const EPS6: f64 = 1e-6;
const UNDEF: f64 = -1.0;
const E9: f64 = 1e-9;

struct M { t: [f64; 3] }
impl M {
    fn rgb_to_hsv(&mut self, r: f64, g: f64, b: f64) {
        let (max, min) = (jmax(jmax(r, g), b), jmin(jmin(r, g), b));
        let s = if max > EPS6 { (max - min) / max } else { 0.0 };
        let mut h = UNDEF;
        if s >= EPS6 {
            let d = max - min;
            h = (if r == max { (g - b) / d } else if g == max { 2.0 + (b - r) / d } else { 4.0 + (r - g) / d }) * 60.0;
            if h < 0.0 { h += 360.0; }
        }
        self.t = [h, s, max];
    }
    fn hsv_to_rgb(&mut self, mut h: f64, s: f64, v: f64) {
        if s < EPS6 || h == UNDEF { self.t = [v, v, v]; return; }
        if h > 360.0 - EPS6 { h -= 360.0; }
        h /= 60.0;
        let i = h.floor();
        let fr = h - i;
        let (p, q, t) = (v * (1.0 - s), v * (1.0 - s * fr), v * (1.0 - s * (1.0 - fr)));
        let tab = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]];
        if let Some(k) = slot(i) { self.t = tab[k]; }
    }
    fn rgb_to_hsl(&mut self, r: f64, g: f64, b: f64) {
        let (v, m) = (jmax(jmax(r, g), b), jmin(jmin(r, g), b));
        let l = (m + v) / 2.0;
        self.t[2] = l;
        if l <= 0.0 { self.t[0] = UNDEF; self.t[1] = 0.0; return; }
        let vm = v - m;
        if !(vm > 0.0) { self.t[0] = UNDEF; self.t[1] = vm; return; }
        self.t[1] = vm / (if l <= 0.5 { v + m } else { 2.0 - v - m });
        let (r2, g2, b2) = ((v - r) / vm, (v - g) / vm, (v - b) / vm);
        let h = if r == v { if g == m { 5.0 + b2 } else { 1.0 - g2 } } else if g == v { if b == m { 1.0 + r2 } else { 3.0 - b2 } } else if r == m { 3.0 + g2 } else { 5.0 - r2 };
        self.t[0] = rem(h * 60.0, 360.0);
    }
    fn hsl_to_rgb(&mut self, mut h: f64, sl: f64, l: f64) {
        let v = if l <= 0.5 { l * (1.0 + sl) } else { l + sl - l * sl };
        if v <= 0.0 { self.t = [0.0; 3]; return; }
        let m = l + l - v;
        let sv = (v - m) / v;
        h = rem(h, 360.0) / 60.0;
        let sextant = h.trunc();
        let vsf = v * sv * (h - sextant);
        let (mid1, mid2) = (m + vsf, v - vsf);
        let tab = [[v, mid1, m], [mid2, v, m], [m, v, mid1], [m, mid2, v], [mid1, m, v], [v, m, mid2]];
        if let Some(k) = slot(sextant) { self.t = tab[k]; }
    }
    fn sextant_rgb(&mut self, hue: f64, c: f64) {
        let x = (1.0 - ((rem(hue * 6.0, 2.0)) - 1.0).abs()) * c;
        let tab = [[c, x, 0.0], [x, c, 0.0], [0.0, c, x], [0.0, x, c], [x, 0.0, c], [c, 0.0, x]];
        self.t = match slot((hue * 6.0).trunc()) { Some(k) => tab[k], None => [0.0; 3] };
    }
    fn hci_to_rgb(&mut self, h: f64, c: f64, i: f64) {
        let intensity = if i < 0.0 { 0.0 } else { i };
        let hue = if h > 1.0 || h < 0.0 { rem(h, 1.0) } else { h };
        self.sextant_rgb(hue, if c < 0.0 { 0.0 } else { c });
        let m = intensity - (self.t[0] + self.t[1] + self.t[2]) / 3.0;
        for k in 0..3 { self.t[k] += m; }
    }
    fn hcy_to_rgb(&mut self, h: f64, c: f64, y: f64, rr: f64, gg: f64, bb: f64) {
        self.sextant_rgb(if h > 1.0 || h < 0.0 { rem(h * 2.0, 2.0) / 2.0 } else { h }, c);
        let m = y - (rr * self.t[0] + bb * self.t[2] + gg * self.t[1]);
        for k in 0..3 { self.t[k] += m; }
    }
    fn write_simple(&mut self, s: f64, x: f64, m: f64, mm: f64) {
        let tab = [[mm, x + m, m], [x + m, mm, m], [m, mm, x + m], [m, x + m, mm], [x + m, m, mm], [mm, m, x + m]];
        if let Some(k) = slot(s) { self.t = tab[k]; }
    }
    /// `hsvTransform` with policy `p` (0 HSV, 1 HSL, 2 HCI, else HCY with luma `l`).
    fn hsv_transform(&mut self, r: f64, g: f64, b: f64, dh: f64, ds: f64, dv: f64, p: i32, l: [f64; 3]) {
        let (mx, mn) = (jmax(jmax(r, g), b), jmin(jmin(r, g), b));
        let mut chroma = mx - mn;
        let mut v = match p { 0 => mx, 1 => 0.5 * (mx + mn), 2 => (r + g + b) / 3.0, _ => l[0] * r + l[1] * g + l[2] * b };
        let mut h = 0.0;
        let has = if p == 0 { v > E9 } else { v > E9 && v < 1.0 - E9 };
        if !has {
            chroma = 0.0;
            v = if dv < 0.0 { v * (dv + 1.0) } else { v + dv * (1.0 - v) };
        } else {
            if chroma > E9 {
                h = norm_deg((if r == mx { (g - b) / chroma } else if g == mx { 2.0 + (b - r) / chroma } else { 4.0 + (r - g) / chroma }) * 60.0 + dh * 180.0);
                chroma = if ds > 0.0 { jmin(1.0, chroma * (1.0 + ds + 2.0 * ds * ds)) } else { chroma * (ds + 1.0) };
            }
            let mv = dv.abs();
            v += mv * ((if dv > 0.0 { 1.0 } else { 0.0 }) - v);
            chroma += mv * -chroma;
            v = clamp01(v);
            chroma = match p {
                0 => jmin(v, chroma),
                1 => if v >= 0.5 { jmin(chroma, 2.0 - 2.0 * v) } else { jmin(chroma, 2.0 * v) },
                2 => if v >= 1.0 / 3.0 { jmin(chroma, 1.5 * (1.0 - v)) } else { jmin(chroma, 3.0 * v) },
                _ => chroma,
            };
        }
        if v <= E9 { self.t = [0.0; 3]; return; }
        h /= 60.0;
        let s = h.trunc();
        let fr = h - s;
        let odd = (s as i64) & 1 == 1;
        let x = if odd { chroma - chroma * fr } else { chroma * fr };
        match p {
            0 => self.write_simple(s, x, v - chroma, v),
            1 => self.write_simple(s, x, v - 0.5 * chroma, v + 0.5 * chroma),
            2 => { let m = v - (chroma + x) / 3.0; self.write_simple(s, x, m, chroma + m); }
            _ => {
                let c = chroma;
                let tab = [[c, x, 0.0], [x, c, 0.0], [0.0, c, x], [0.0, x, c], [x, 0.0, c], [c, 0.0, x]];
                let rgb = match slot(s) { Some(k) => tab[k], None => [0.0; 3] };
                let m = v - rgb[0] * l[0] - rgb[1] * l[1] - rgb[2] * l[2];
                self.t = [rgb[0] + m, rgb[1] + m, rgb[2] + m];
            }
        }
    }
}
fn hue_of(r: f64, g: f64, b: f64, min: f64, max: f64, chroma: f64) -> f64 {
    if chroma == 0.0 { return 0.0; }
    let h = if max == r { (g - b) / chroma + (if min == b { 0.0 } else { 6.0 }) } else if max == g { (b - r) / chroma + 2.0 } else { (r - g) / chroma + 4.0 };
    h / 6.0
}

/// HSV Adjustment over `n` pixels. Settings: type, colorize, compatibility, dh, ds, dv, the three lumas; `T3` at 21 to 23.
#[no_mangle]
pub extern "C" fn hsv_adjust(n: u32) -> u32 {
    let (px, p) = unsafe { (&mut *core::ptr::addr_of_mut!(PX), &mut *core::ptr::addr_of_mut!(PAR)) };
    let n = n as usize;
    if px.len() < n * 4 { return 0; }
    let (ty, colorize, compat) = (p[0] as i32, p[1] != 0.0, p[2] != 0.0);
    let (dh, ds, dv) = (p[3], p[4], p[5]);
    let (lr, lg, lb) = (p[6], p[7], p[8]);
    let mut m = M { t: [p[21], p[22], p[23]] };
    for i in (0..n * 4).step_by(4) {
        let (r, g, b) = (u8f(px[i]), u8f(px[i + 1]), u8f(px[i + 2]));
        if colorize {
            let mut h = dh * 360.0;
            if h >= 360.0 { h = 0.0; }
            let mut lum = r * lr + g * lg + b * lb;
            if dv > 0.0 { lum = lum * (1.0 - dv) + (1.0 - (1.0 - dv)); } else if dv < 0.0 { lum *= dv + 1.0; }
            m.hsl_to_rgb(h, ds, f(lum));
        } else if ty == 4 {
            let y = lr * r + lg * g + lb * b;
            let cb = (0.5 * ((b - y) / (1.0 - lb)) + 0.5) * (dh + 1.0);
            let cr = (0.5 * ((r - y) / (1.0 - lr)) + 0.5) * (ds + 1.0);
            let yy = y + dv;
            let (c_b, c_r) = (cb - 0.5, cr - 0.5);
            m.t[0] = yy + c_r * ((1.0 - lr) / 0.5);
            m.t[1] = yy - c_b * ((lb * (1.0 - lb)) / (0.5 * lg)) - c_r * ((lr * (1.0 - lr)) / (0.5 * lg));
            m.t[2] = yy + c_b * ((1.0 - lb) / 0.5);
        } else if !compat {
            m.hsv_transform(r, g, b, dh, ds, dv, if ty == 0 { 0 } else if ty == 1 { 1 } else if ty == 2 { 2 } else { 3 }, [lr, lg, lb]);
        } else if ty == 0 {
            m.rgb_to_hsv(r, g, b);
            let (h0, s0, v0) = (m.t[0], m.t[1], m.t[2]);
            m.hsv_to_rgb(norm_deg(h0 + dh * 180.0), s0 + ds, v0 + dv);
        } else if ty == 1 {
            m.rgb_to_hsl(r, g, b);
            let (h0, s0, l) = (m.t[0], m.t[1], m.t[2]);
            m.hsl_to_rgb(norm_deg(h0 + dh * 180.0), s0 * (ds + 1.0), if dv < 0.0 { l * (dv + 1.0) } else { l + dv * (1.0 - l) });
        } else if ty == 2 {
            let (min, max) = (jmin(jmin(r, g), b), jmax(jmax(r, g), b));
            let (it, chroma) = ((r + g + b) / 3.0, max - min);
            let (h0, c0) = (hue_of(r, g, b, min, max, chroma), if chroma == 0.0 { 0.0 } else { 1.0 - min / it });
            m.hci_to_rgb(norm_deg(h0 * 360.0 + dh * 180.0) / 360.0, c0 * (ds + 1.0), it + dv);
        } else {
            let (min, max) = (jmin(jmin(r, g), b), jmax(jmax(r, g), b));
            let (chroma, luma) = (max - min, lr * r + lg * g + lb * b);
            let h = hue_of(r, g, b, min, max, chroma);
            let (h0, c0, y0) = (if h < 0.0 { 0.0 } else if h > 1.0 { 1.0 } else { h }, if chroma < 0.0 { 0.0 } else { chroma }, if luma < 0.0 { 0.0 } else { luma });
            m.hcy_to_rgb(norm_deg(h0 * 360.0 + dh * 180.0) / 360.0, c0 * (ds + 1.0), y0 + dv, lr, lg, lb);
        }
        px[i] = f2u8(clamp01(m.t[0]));
        px[i + 1] = f2u8(clamp01(m.t[1]));
        px[i + 2] = f2u8(clamp01(m.t[2]));
    }
    p[21] = m.t[0];
    p[22] = m.t[1];
    p[23] = m.t[2];
    1
}

#[inline(always)]
fn balance_one(value: f64, l: f64, sh: f64, mid: f64, hi: f64) -> f64 {
    let (a, b, scale) = (0.25, 0.333, 0.7);
    let sh = f(sh * clamp01((l - b) / -a + 0.5) * scale);
    let mid = f(mid * clamp01((l - b) / a + 0.5) * clamp01((l + b - 1.0) / -a + 0.5) * scale);
    let hi = f(hi * clamp01((l + b - 1.0) / a + 0.5) * scale);
    clamp01(f(f(f(value + sh) + mid) + hi))
}

/// Color Balance over `n` pixels. Settings: the nine shifts (cyan–red, magenta–green, yellow–blue, each shadows, midtones, highlights),
/// preserve luminosity; `T3` at 21 to 23.
#[no_mangle]
pub extern "C" fn color_balance(n: u32) -> u32 {
    let (px, p) = unsafe { (&mut *core::ptr::addr_of_mut!(PX), &mut *core::ptr::addr_of_mut!(PAR)) };
    let n = n as usize;
    if px.len() < n * 4 { return 0; }
    let keep = p[9] != 0.0;
    let mut m = M { t: [p[21], p[22], p[23]] };
    // (a colour worked out once: a painting repeats its colours a lot, and each pixel's result is its colour's alone, as every pixel sets
    // the colour result in full first; the last pixel is always worked out, so the result carried out is the same)
    let keys = unsafe { &mut *core::ptr::addr_of_mut!(BAL_KEYS) };
    let vals = unsafe { &mut *core::ptr::addr_of_mut!(BAL_VALS) };
    keys.fill(0);
    for i in (0..n * 4).step_by(4) {
        let key = (((px[i] as u32) << 16) | ((px[i + 1] as u32) << 8) | px[i + 2] as u32) + 1;
        let slot = ((key ^ (key >> 11)) & 0xffff) as usize;
        let last = i + 4 == n * 4;
        if keys[slot] == key && !last {
            let c = vals[slot];
            px[i] = (c >> 16) as u8;
            px[i + 1] = (c >> 8) as u8;
            px[i + 2] = c as u8;
            continue;
        }
        let (r, g, b) = (u8f(px[i]), u8f(px[i + 1]), u8f(px[i + 2]));
        m.rgb_to_hsl(r, g, b);
        let l = f(m.t[2]);
        let (mut rr, mut gg, mut bb) = (balance_one(r, l, p[0], p[1], p[2]), balance_one(g, l, p[3], p[4], p[5]), balance_one(b, l, p[6], p[7], p[8]));
        if keep {
            m.rgb_to_hsl(rr, gg, bb);
            let (h0, s0) = (m.t[0], m.t[1]);
            m.hsl_to_rgb(h0, s0, l);
            rr = m.t[0];
            gg = m.t[1];
            bb = m.t[2];
        }
        px[i] = f2u8(rr);
        px[i + 1] = f2u8(gg);
        px[i + 2] = f2u8(bb);
        keys[slot] = key;
        vals[slot] = ((px[i] as u32) << 16) | ((px[i + 1] as u32) << 8) | px[i + 2] as u32;
    }
    p[21] = m.t[0];
    p[22] = m.t[1];
    p[23] = m.t[2];
    1
}
