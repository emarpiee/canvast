//! Filling (`floodRegion` and `similarRegion` of `src/painting/fill.ts`): each pixel's share by its colour's difference from the
//! reference (Lab, with the engines' cube root) and the threshold and spread, then the scanline fill and the gap-closing fill step for
//! step. The page sends its Lab constants.

use crate::jsmath::js_cbrt;

static mut PX: Vec<u8> = Vec::new();
static mut WITHIN: Vec<u8> = Vec::new();
static mut DIST: Vec<u16> = Vec::new();
static mut SHARE: Vec<u8> = Vec::new();
static mut OUT: Vec<u8> = Vec::new();
/// LIN (256), then the RGB to XYZ matrix (9), WX, WZ, and fLab's bound, slope and offset.
static mut K: [f64; 270] = [0.0; 270];

/// Room for `n` pixels; the pixels' address (also `fill_within`, `fill_share`, `fill_out`, `fill_k`; the gaps' distances are its own).
#[no_mangle]
pub extern "C" fn fill_room(n: u32) -> *mut u8 {
    let n = n as usize;
    unsafe {
        let p = &mut *core::ptr::addr_of_mut!(PX);
        if p.len() < n * 4 { p.resize(n * 4, 0); }
        for v in [&mut *core::ptr::addr_of_mut!(WITHIN), &mut *core::ptr::addr_of_mut!(SHARE), &mut *core::ptr::addr_of_mut!(OUT)] { if v.len() < n { v.resize(n, 0); } }
        let d = &mut *core::ptr::addr_of_mut!(DIST);
        if d.len() < n { d.resize(n, 0); }
        p.as_mut_ptr()
    }
}
#[no_mangle]
pub extern "C" fn fill_within() -> *mut u8 { unsafe { (*core::ptr::addr_of_mut!(WITHIN)).as_mut_ptr() } }
#[no_mangle]
pub extern "C" fn fill_share() -> *mut u8 { unsafe { (*core::ptr::addr_of_mut!(SHARE)).as_mut_ptr() } }
#[no_mangle]
pub extern "C" fn fill_out() -> *mut u8 { unsafe { (*core::ptr::addr_of_mut!(OUT)).as_mut_ptr() } }
#[no_mangle]
pub extern "C" fn fill_k() -> *mut f64 { core::ptr::addr_of_mut!(K) as *mut f64 }

/// JavaScript's `Math.round` for v ≥ 0.
#[inline(always)]
fn round(v: f64) -> f64 { let r = v.floor(); if v - r >= 0.5 { r + 1.0 } else { r } }

fn lab(k: &[f64; 270], r: u8, g: u8, b: u8) -> [f64; 3] {
    let (rr, gg, bb) = (k[r as usize], k[g as usize], k[b as usize]);
    let m = &k[256..265];
    let (wx, wz, bound, slope, offset) = (k[265], k[266], k[267], k[268], k[269]);
    let fl = |t: f64| if t <= bound { slope * t + offset } else { js_cbrt(t) };
    let fx = fl((m[0] * rr + m[1] * gg + m[2] * bb) / wx);
    let fy = fl(m[3] * rr + m[4] * gg + m[5] * bb);
    let fz = fl((m[6] * rr + m[7] * gg + m[8] * bb) / wz);
    [116.0 * fy - 16.0, 500.0 * (fx - fy), 200.0 * (fy - fz)]
}

/// Each of the `n` pixels' share into `fill_share`: `mode` 0 `differencer`, 1 `orTransparentDiff`; the reference colour; the
/// threshold, the spread, `until` (a boundary fill); `within` 1: only where `fill_within` is set.
#[no_mangle]
pub extern "C" fn fill_shares(n: u32, mode: u32, r0: u32, g0: u32, b0: u32, a0: u32, threshold: f64, spread: f64, until: u32, within: u32) -> u32 {
    let (px, wi, share, k) = unsafe { (&*core::ptr::addr_of!(PX), &*core::ptr::addr_of!(WITHIN), &mut *core::ptr::addr_of_mut!(SHARE), &*core::ptr::addr_of!(K)) };
    let n = n as usize;
    if px.len() < n * 4 || share.len() < n || wi.len() < n { return 0; }
    let (r0, g0, b0, a0) = (r0 as u8, g0 as u8, b0 as u8, a0 as u8);
    let lab0 = lab(k, r0, g0, b0);
    let diff = |r: u8, g: u8, b: u8, a: u8| -> f64 {
        if mode == 0 {
            if threshold == 1.0 { return if (a0 == 0 && a == 0) || (r == r0 && g == g0 && b == b0 && a == a0) { 0.0 } else { 255.0 }; }
            if a0 == 0 || a == 0 { return round((100.0 / 255.0) * (a0 as f64 - a as f64).abs()); }
            let l = lab(k, r, g, b);
            let da = (a0 as f64 - a as f64).abs() * (100.0 / 255.0);
            let (d0, d1, d2) = (l[0] - lab0[0], l[1] - lab0[1], l[2] - lab0[2]);
            let d = (d0 * d0 + d1 * d1 + d2 * d2 + da * da).sqrt();
            if d > 255.0 { 255.0 } else { d.floor() }
        } else {
            if threshold == 1.0 { return if a == 0 || (r == r0 && g == g0 && b == b0 && a == a0) { 0.0 } else { 255.0 }; }
            let l = lab(k, r, g, b);
            let (d0, d1, d2) = (l[0] - lab0[0], l[1] - lab0[1], l[2] - lab0[2]);
            let c = (d0 * d0 + d1 * d1 + d2 * d2).sqrt().floor();
            let c = if c < 255.0 { c } else { 255.0 };
            let t = ((a as f64 * 100.0) / 255.0).trunc();
            if c < t { c } else { t }
        }
    };
    let soft = 100.0 - spread;
    let until = until != 0;
    let take = |d: f64| -> f64 {
        if soft == 0.0 { return if until { if d > threshold { 255.0 } else { 0.0 } } else if d <= threshold { 255.0 } else { 0.0 }; }
        if until {
            if threshold == 0.0 || d >= threshold { return 255.0; }
            let v = 255.0 - ((((threshold - d) * 255.0) * 100.0) / (threshold * soft)).trunc();
            if v < 0.0 { 0.0 } else { v }
        } else {
            if threshold == 0.0 || d >= threshold { return 0.0; }
            let v: f64 = ((((threshold - d) * 255.0) * 100.0) / (threshold * soft)).trunc();
            if v > 255.0 { 255.0 } else { v }
        }
    };
    // (each colour worked out once: the last one, then a table by colour)
    let mut keys = vec![0u32; 65536];
    let mut vals = vec![-1i16; 65536];
    let (mut last, mut last_v) = (u64::MAX, 0u8);
    for i in 0..n {
        if within != 0 && wi[i] == 0 { share[i] = 0; continue; }
        let (r, g, b, a) = (px[4 * i], px[4 * i + 1], px[4 * i + 2], px[4 * i + 3]);
        let key = ((r as u32) << 24) | ((g as u32) << 16) | ((b as u32) << 8) | a as u32;
        if key as u64 == last { share[i] = last_v; continue; }
        let at = ((key ^ (key >> 15) ^ (key >> 26)) & 0xffff) as usize;
        let v = if vals[at] >= 0 && keys[at] == key { vals[at] as u8 } else {
            let t = take(diff(r, g, b, a));
            let v = if t <= 0.0 { 0u8 } else if t >= 255.0 { 255 } else { t as u8 };
            keys[at] = key;
            vals[at] = v as i16;
            v
        };
        last = key as u64;
        last_v = v;
        share[i] = v;
    }
    1
}

const INF: u16 = 65535;

#[derive(Clone, Copy)]
struct Seed { x: i64, y: i64, d: u32, expand: bool }
#[inline(always)]
fn before(a: &Seed, b: &Seed) -> bool {
    if a.expand != b.expand { a.expand } else if a.d != b.d { a.d < b.d } else if a.y != b.y { a.y < b.y } else { a.x < b.x }
}
struct Heap { q: Vec<Seed> }
impl Heap {
    fn push(&mut self, s: Seed) {
        self.q.push(s);
        let mut i = self.q.len() - 1;
        while i > 0 {
            let p = (i - 1) >> 1;
            if !before(&self.q[i], &self.q[p]) { break; }
            self.q.swap(i, p);
            i = p;
        }
    }
    fn pop(&mut self) -> Seed {
        let top = self.q[0];
        let last = self.q.pop().unwrap();
        if !self.q.is_empty() {
            self.q[0] = last;
            let mut i = 0;
            loop {
                let (l, r) = (2 * i + 1, 2 * i + 2);
                let mut m = i;
                if l < self.q.len() && before(&self.q[l], &self.q[m]) { m = l; }
                if r < self.q.len() && before(&self.q[r], &self.q[m]) { m = r; }
                if m == i { break; }
                self.q.swap(i, m);
                i = m;
            }
        }
        top
    }
}

struct Flood<'a> { w: i64, h: i64, share: &'a [u8], dist: Option<&'a [u16]>, out: &'a mut [u8], seen: Vec<u8>, heap: Heap, stack: Vec<i64> }
impl<'a> Flood<'a> {
    fn near_gap(&mut self, x: i64, y: i64, expand: bool) -> bool {
        let Some(dist) = self.dist else { return false };
        let v = dist[(y * self.w + x) as usize];
        if v == INF { return false; }
        self.heap.push(Seed { x, y, d: v as u32, expand });
        true
    }
    fn open(&mut self, x: i64, y: i64) -> bool { !self.near_gap(x, y, false) && self.share[(y * self.w + x) as usize] > 0 }
    fn scan(&mut self, x0: i64, y0: i64) {
        let w = self.w;
        self.stack.push(y0 * w + x0);
        while let Some(i) = self.stack.pop() {
            let y = i / w;
            let x = i - y * w;
            if self.seen[i as usize] != 0 { continue; }
            self.seen[i as usize] = 1;
            if !self.open(x, y) { continue; }
            self.out[i as usize] = self.share[i as usize];
            let (mut l, mut r) = (x, x);
            while l > 0 && self.seen[(i - (x - l) - 1) as usize] == 0 {
                let j = (i - (x - l) - 1) as usize;
                self.seen[j] = 1;
                if !self.open(l - 1, y) { break; }
                self.out[j] = self.share[j];
                l -= 1;
            }
            while r < w - 1 && self.seen[(i + (r - x) + 1) as usize] == 0 {
                let j = (i + (r - x) + 1) as usize;
                self.seen[j] = 1;
                if !self.open(r + 1, y) { break; }
                self.out[j] = self.share[j];
                r += 1;
            }
            for ny in [y - 1, y + 1] {
                if ny < 0 || ny >= self.h { continue; }
                let mut k = l;
                while k <= r {
                    let at = (ny * w + k) as usize;
                    if self.seen[at] != 0 { k += 1; continue; }
                    self.stack.push(ny * w + k);
                    k += 1;
                    while k <= r && self.seen[(ny * w + k) as usize] == 0 && self.dist.is_none() && self.share[(ny * w + k) as usize] > 0 && self.share[(ny * w + k - 1) as usize] > 0 { k += 1; }
                }
            }
        }
    }
}

/// The region a click at (`sx`, `sy`) reaches, from the shares (`fill_shares`), into `fill_out`; `gaps` 1: with the gaps' distances
/// (`fill_gaps`).
#[no_mangle]
pub extern "C" fn fill_flood(w: u32, h: u32, sx: u32, sy: u32, gaps: u32) -> u32 {
    let (share, dist, out) = unsafe { (&*core::ptr::addr_of!(SHARE), &*core::ptr::addr_of!(DIST), &mut *core::ptr::addr_of_mut!(OUT)) };
    let n = w as usize * h as usize;
    if share.len() < n || out.len() < n || sx >= w || sy >= h { return 0; }
    let out = &mut out[..n];
    out.fill(0);
    let mut f = Flood { w: w as i64, h: h as i64, share: &share[..n], dist: if gaps != 0 { Some(&dist[..n]) } else { None }, out, seen: vec![0u8; n], heap: Heap { q: Vec::new() }, stack: Vec::new() };
    let (sx, sy) = (sx as i64, sy as i64);
    if !f.near_gap(sx, sy, true) { f.scan(sx, sy); }
    let lim = (1.3f64) as f32;
    while !f.heap.q.is_empty() {
        let mut resume: Option<(i64, i64)> = None;
        while !f.heap.q.is_empty() {
            let q = f.heap.pop();
            if q.x < 0 || q.y < 0 || q.x >= f.w || q.y >= f.h { continue; }
            let i = (q.y * f.w + q.x) as usize;
            let v = f.share[i];
            if v == 0 || f.out[i] == v { continue; }
            let dv = f.dist.unwrap()[i] as u32;
            let expand = q.expand && dv >= q.d;
            if !(((dv as f64 / q.d as f64) as f32) < lim || expand) { continue; }
            if dv == INF as u32 {
                if resume.is_none() { resume = Some((q.x, q.y)); }
                continue;
            }
            f.out[i] = v;
            f.seen[i] = 1;
            for (nx, ny) in [(q.x - 1, q.y), (q.x + 1, q.y), (q.x, q.y - 1), (q.x, q.y + 1)] { f.heap.push(Seed { x: nx, y: ny, d: dv, expand }); }
        }
        if let Some((rx, ry)) = resume {
            f.seen[(ry * f.w + rx) as usize] = 0;
            f.scan(rx, ry);
        }
    }
    1
}

/// The gaps' distances (`gapMap` of the page), the walls the pixels of no share: lines up to `gap` px long between
/// them, drawn through the pixels between, four ways round.
#[no_mangle]
pub extern "C" fn fill_gaps(w: u32, h: u32, gap: u32) -> u32 {
    let (share, dist) = unsafe { (&*core::ptr::addr_of!(SHARE), &mut *core::ptr::addr_of_mut!(DIST)) };
    let n = w as usize * h as usize;
    if share.len() < n || dist.len() < n { return 0; }
    let dist = &mut dist[..n];
    dist.fill(INF);
    let (w, h, gap) = (w as i64, h as i64, gap as i64);
    let wall = |x: i64, y: i64| x >= 0 && y >= 0 && x < w && y < h && share[(y * w + x) as usize] == 0;
    let op = |k: u8, x: i64, y: i64, ox: i64, oy: i64| -> (i64, i64) {
        match k { 0 => (x + ox, y + oy), 1 => (x - oy, y - ox), 2 => (x - oy, y + ox), _ => (x + ox, y - oy) }
    };
    let limit = 1 + gap * gap;
    for y in 0..h {
        for x in 0..w {
            if share[(y * w + x) as usize] != 0 { continue; }
            for k in 0..4u8 {
                let (a, b) = op(k, x, y, 0, -1);
                let (c, d) = op(k, x, y, 1, -1);
                if wall(a, b) || wall(c, d) { continue; }
                for yo in 2..gap + 2 {
                    let y_sq = (yo - 1) * (yo - 1);
                    for xo in 0..=yo {
                        let dd = y_sq + xo * xo;
                        if dd >= limit { break; }
                        let (a, b) = op(k, x, y, xo, -yo);
                        if !wall(a, b) { continue; }
                        let v = dd as u16;
                        let mut put = |p: (i64, i64)| {
                            if p.0 < 0 || p.1 < 0 || p.0 >= w || p.1 >= h { return; }
                            let i = (p.1 * w + p.0) as usize;
                            if dist[i] > v { dist[i] = v; }
                        };
                        let dx = (xo as f64 / (yo - 1) as f64) as f32;
                        let (mut tx, mut cx) = (0f32, 0i64);
                        for cy in 1..yo {
                            put(op(k, x, y, cx, -cy));
                            tx += dx;
                            if (tx.trunc() as i64) > cx {
                                cx += 1;
                                put(op(k, x, y, cx, -cy));
                            }
                            put(op(k, x, y, cx + 1, -cy));
                        }
                    }
                }
            }
        }
    }
    1
}

static mut LAB3: [f64; 3] = [0.0; 3];
/// One colour's Lab as the page's `labOf` gives it (the constants of `fill_k`); its address.
#[no_mangle]
pub extern "C" fn lab_of(r: u32, g: u32, b: u32) -> *const f64 {
    let (k, o) = unsafe { (&*core::ptr::addr_of!(K), &mut *core::ptr::addr_of_mut!(LAB3)) };
    *o = lab(k, r as u8, g as u8, b as u8);
    o.as_ptr()
}
