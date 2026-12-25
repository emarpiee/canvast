//! The selection's edits (`src/painting/select-filters.ts`): Grow and Shrink (`roundFilter`), Border (`edges` and its band) and Feather,
//! a byte a pixel, as the page's, step for step. Feather's bell curve is the page's (it needs `exp`); its sums keep their order.

static mut A: Vec<u8> = Vec::new();
static mut OUT: Vec<u8> = Vec::new();
static mut K: Vec<f64> = Vec::new();

/// Room for a part of `n` pixels and a curve of `k` numbers; the part's address (the result: `sel_out`, the curve: `sel_k`).
#[no_mangle]
pub extern "C" fn sel_room(n: u32, k: u32) -> *mut u8 {
    let (a, o, kk) = unsafe { (&mut *core::ptr::addr_of_mut!(A), &mut *core::ptr::addr_of_mut!(OUT), &mut *core::ptr::addr_of_mut!(K)) };
    if a.len() < n as usize { a.resize(n as usize, 0); }
    if o.len() < n as usize { o.resize(n as usize, 0); }
    if kk.len() < k as usize { kk.resize(k as usize, 0.0); }
    a.as_mut_ptr()
}
#[no_mangle]
pub extern "C" fn sel_out() -> *mut u8 { unsafe { (*core::ptr::addr_of_mut!(OUT)).as_mut_ptr() } }
#[no_mangle]
pub extern "C" fn sel_k() -> *mut f64 { unsafe { (*core::ptr::addr_of_mut!(K)).as_mut_ptr() } }

fn parts(n: usize) -> Option<(&'static [u8], &'static mut [u8])> {
    let (a, o) = unsafe { (&*core::ptr::addr_of!(A), &mut *core::ptr::addr_of_mut!(OUT)) };
    if a.len() < n || o.len() < n { return None; }
    Some((&a[..n], &mut o[..n]))
}

/// The round brush's column height `i` from its middle, as `circ`.
fn circ(r: i64, i: i64) -> i64 {
    let t = if i == 0 { 0.0 } else { i.abs() as f64 - 0.5 };
    ((r as f64 * r as f64 - t * t).sqrt() + 0.5).floor() as i64
}

/// Grow (`grow` 1) or Shrink (0) over the part `w` × `h` with radius `r`, the edge going on outward with `edge`: `roundFilter`.
#[no_mangle]
pub extern "C" fn sel_round(w: u32, h: u32, r: u32, grow: u32, edge: u32) -> u32 {
    let Some((a, out)) = parts(w as usize * h as usize) else { return 0 };
    if w == 0 || h == 0 { return 1; }
    // (one loop compiled for each of the four kinds)
    match (grow != 0, edge != 0) {
        (true, true) => round::<true, true>(a, out, w, h, r as i64),
        (true, false) => round::<true, false>(a, out, w, h, r as i64),
        (false, true) => round::<false, true>(a, out, w, h, r as i64),
        (false, false) => round::<false, false>(a, out, w, h, r as i64),
    }
    1
}

fn round<const GROW: bool, const EDGE: bool>(a: &[u8], out: &mut [u8], w: u32, h: u32, r: i64) {
    let (wu, hu) = (w as usize, h as usize);
    let (grow, edge) = (GROW, EDGE);
    #[inline(always)]
    fn pick<const G: bool>(p: u8, q: u8) -> u8 { if G { if q > p { q } else { p } } else if q < p { q } else { p } }
    let pick = pick::<GROW>;
    let jj = r.min(h as i64) as usize;
    let ii = r.min(w as i64);
    let mut col = vec![0u8; (jj + 1) * wu];
    let at = |x: usize, y: i64| -> u8 {
        if y < 0 { return if edge { a[x] } else { 0 }; }
        if y >= h as i64 { return if edge { a[(hu - 1) * wu + x] } else { 0 }; }
        a[y as usize * wu + x]
    };
    for x in 0..wu {
        let mut v = at(x, -1);
        col[x] = v;
        for j in 1..=jj {
            v = pick(v, at(x, j as i64 - 1));
            col[j * wu + x] = v;
        }
    }
    let c: Vec<usize> = (-ii..=ii).map(|i| circ(r, i).min(jj as i64) as usize).collect();
    let full: u8 = if grow { 255 } else { 0 };
    for y in 0..hu {
        let yi = y as i64;
        // (a row at a time, the widest window first: each still reads the narrower one as it was, as the page's does a column at a time)
        let row_of = |y: i64| -> Option<&[u8]> {
            if y < 0 { if edge { Some(&a[..wu]) } else { None } } else if y >= h as i64 { if edge { Some(&a[(hu - 1) * wu..hu * wu]) } else { None } } else { Some(&a[y as usize * wu..(y as usize + 1) * wu]) }
        };
        for j in (1..=jj).rev() {
            let (lo, hi) = col.split_at_mut(j * wu);
            let (prev, cur) = (&lo[(j - 1) * wu..], &mut hi[..wu]);
            match (row_of(yi + j as i64 - 1), row_of(yi + j as i64)) {
                (Some(p), Some(q)) => for x in 0..wu { cur[x] = pick(pick(prev[x], p[x]), q[x]); },
                (Some(p), None) => for x in 0..wu { cur[x] = pick(pick(prev[x], p[x]), 0); },
                (None, Some(q)) => for x in 0..wu { cur[x] = pick(pick(prev[x], 0), q[x]); },
                (None, None) => for x in 0..wu { cur[x] = pick(pick(prev[x], 0), 0); },
            }
        }
        match row_of(yi) { Some(p) => col[..wu].copy_from_slice(p), None => col[..wu].fill(0) }
        let get = |x: i64, i: i64| -> u8 {
            let ci = c[(i + ii) as usize] * wu;
            if x < 0 || x >= w as i64 { return if edge { col[ci + if x < 0 { 0 } else { wu - 1 }] } else { 0 }; }
            col[ci + x as usize]
        };
        let row = y * wu;
        let mut best = get(0, if -1 < -ii { 0 } else { -1 });
        let mut idx: i64 = if grow { 1 } else { 0 };
        for x in 0..wu {
            let xi = x as i64;
            idx -= 1;
            if idx >= 0 {
                if best == full { out[row + x] = full; } else {
                    best = if grow { 0 } else { 255 };
                    for i in (0..=ii).rev() {
                        let v = get(xi + i, i);
                        if if grow { v > best } else { v < best } { best = v; idx = i; }
                    }
                    out[row + x] = best;
                }
            } else {
                idx = ii;
                best = get(xi + ii, ii);
                for i in (-ii..ii).rev() {
                    let v = get(xi + i, i);
                    if if grow { v > best } else { v < best } { best = v; idx = i; }
                }
                out[row + x] = best;
            }
        }
    }
}

/// Border over the part `w` × `h` with radius `r` (`smooth`: softened at its outer side): `edges` and the band, as `borderMask`.
#[no_mangle]
pub extern "C" fn sel_border(w: u32, h: u32, r: u32, smooth: u32) -> u32 {
    let (wu, hu) = (w as usize, h as usize);
    let Some((a, out)) = parts(wu * hu) else { return 0 };
    // (an edge pixel: selected half or more, with one of the eight round it not; off the part: not selected)
    let v = |x: i64, y: i64| -> u8 { if x < 0 || y < 0 || x >= w as i64 || y >= h as i64 { 0 } else { a[y as usize * wu + x as usize] } };
    let mut t = vec![0u8; wu * hu];
    for y in 0..hu {
        let inner = y > 0 && y + 1 < hu;
        for x in 0..wu {
            let i = y * wu + x;
            if a[i] < 128 { continue; }
            let off = if inner && x > 0 && x + 1 < wu {
                a[i - wu - 1] < 128 || a[i - wu] < 128 || a[i - wu + 1] < 128 || a[i - 1] < 128 || a[i + 1] < 128 || a[i + wu - 1] < 128 || a[i + wu] < 128 || a[i + wu + 1] < 128
            } else {
                let (x, y) = (x as i64, y as i64);
                v(x - 1, y - 1) < 128 || v(x, y - 1) < 128 || v(x + 1, y - 1) < 128 || v(x - 1, y) < 128 || v(x + 1, y) < 128 || v(x - 1, y + 1) < 128 || v(x, y + 1) < 128 || v(x + 1, y + 1) < 128
            };
            if off { t[i] = 1; }
        }
    }
    if r == 1 {
        for i in 0..t.len() { out[i] = if t[i] != 0 { 255 } else { 0 }; }
        return 1;
    }
    let ru = r as usize;
    let rf = r as f64;
    let mut dens = vec![0u8; (ru + 1) * (ru + 1)];
    for i in 0..=ru {
        for j in 0..=ru {
            let (fi, fj) = (i as f64, j as f64);
            dens[i * (ru + 1) + j] = if smooth != 0 {
                let d = (fi * fi + fj * fj).sqrt();
                if d > rf { 0 } else if d > rf - 1.0 { (((1.0 - d + rf - 1.0) * 255.0 + 0.5).floor()) as u8 } else { 255 }
            } else {
                let tx = if i > 0 { fi - 0.5 } else { 0.0 };
                let ty = if j > 0 { fj - 0.5 } else { 0.0 };
                if (ty * ty) / (rf * rf) + (tx * tx) / (rf * rf) <= 1.0 { 255 } else { 0 }
            };
        }
    }
    if r >= 65535 { return 0; }
    let cap = r as u16 + 1;
    // (each column's nearest edge pixel up, then down, worked a row at a time; `NONE`: none yet)
    const NONE: i32 = i32::MIN;
    let gap = |d: i32| -> u16 { if d < cap as i32 { d as u16 } else { cap } };
    let mut near = vec![cap; wu * hu];
    let mut last = vec![NONE; wu];
    for y in 0..hu {
        for x in 0..wu {
            if t[y * wu + x] != 0 { last[x] = y as i32; }
            near[y * wu + x] = if last[x] == NONE { cap } else { gap(y as i32 - last[x]) };
        }
    }
    last.fill(NONE);
    for y in (0..hu).rev() {
        for x in 0..wu {
            if t[y * wu + x] != 0 { last[x] = y as i32; }
            let up = if last[x] == NONE { cap } else { gap(last[x] - y as i32) };
            near[y * wu + x] = near[y * wu + x].min(up);
        }
    }
    let ri = r as i64;
    for y in 0..hu {
        for x in 0..wu {
            let xi = x as i64;
            let mut best: u8 = 0;
            let (lo, hi) = ((-ri).max(-xi), ri.min(w as i64 - 1 - xi));
            let mut i = lo;
            while i <= hi && best < 255 {
                let d = near[y * wu + (xi + i) as usize] as i64;
                if d <= ri { let q = dens[i.unsigned_abs() as usize * (ru + 1) + d as usize]; if q > best { best = q; } }
                i += 1;
            }
            out[y * wu + x] = best;
        }
    }
    1
}

/// JavaScript's `Math.round` of a number that is not negative, kept to a byte as `Math.min(255, …)`.
#[inline(always)]
fn round_byte(s: f64) -> u8 {
    let f = s.floor();
    let r = if s - f >= 0.5 { f + 1.0 } else { f };
    if r >= 255.0 { 255 } else { r as u8 }
}

/// Feather over the part `w` × `h` with radius `r`, the curve's `2r + 1` numbers in `sel_k`: across, then down, as `featherMask`.
/// (A tap off the part is left out there; here it adds nothing, which is the same: each sum is never below zero, and adding 0 to it
/// changes nothing. So every pixel's sum is made in the same order with the same numbers, a row at a time.)
#[no_mangle]
pub extern "C" fn sel_feather(w: u32, h: u32, r: u32) -> u32 {
    let (wu, hu, ru) = (w as usize, h as usize, r as usize);
    let Some((a, out)) = parts(wu * hu) else { return 0 };
    let k = unsafe { &*core::ptr::addr_of!(K) };
    if k.len() < 2 * ru + 1 { return 0; }
    let k = &k[..2 * ru + 1];
    let mut mid = vec![0u8; wu * hu];
    let mut s = vec![0.0f64; wu.max(hu)];
    let mut line = vec![0.0f64; wu.max(hu)];
    for y in 0..hu {
        let row = &a[y * wu..(y + 1) * wu];
        for x in 0..wu { s[x] = 0.0; }
        for (n, &kn) in k.iter().enumerate() {
            let i = n as i64 - ru as i64;
            // (the pixels x for which x + i is on the row)
            let x0 = (-i).max(0) as usize;
            let x1 = (wu as i64 - i).min(wu as i64);
            if x1 <= x0 as i64 { continue; }
            for x in x0..x1 as usize { s[x] += row[(x as i64 + i) as usize] as f64 * kn; }
        }
        for x in 0..wu { mid[y * wu + x] = round_byte(s[x]); }
    }
    for x in 0..wu {
        for y in 0..hu { line[y] = mid[y * wu + x] as f64; s[y] = 0.0; }
        for (n, &kn) in k.iter().enumerate() {
            let j = n as i64 - ru as i64;
            let y0 = (-j).max(0) as usize;
            let y1 = (hu as i64 - j).min(hu as i64);
            if y1 <= y0 as i64 { continue; }
            for y in y0..y1 as usize { s[y] += line[(y as i64 + j) as usize] * kn; }
        }
        for y in 0..hu { out[y * wu + x] = round_byte(s[y]); }
    }
    1
}
