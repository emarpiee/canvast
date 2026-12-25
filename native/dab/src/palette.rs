//! Index Colors' nearest palette colour (`indexColors` of `src/painting/filter-art.ts`): its `similarity` in 32-bit steps, the most
//! similar first in the palette's order. The page works out each colour's 16-bit Lab (cube roots) and sends it.

static mut BUF: Vec<f64> = Vec::new();
static mut PICK: Vec<u32> = Vec::new();

/// Room for the three factors, `np` palette colours and `nl` colours to match (16-bit Lab, three numbers each), in that order; its
/// address (the picks: `index_picks`).
#[no_mangle]
pub extern "C" fn index_room(np: u32, nl: u32) -> *mut f64 {
    let (b, p) = unsafe { (&mut *core::ptr::addr_of_mut!(BUF), &mut *core::ptr::addr_of_mut!(PICK)) };
    let n = 3 + 3 * (np as usize + nl as usize);
    if b.len() < n { b.resize(n, 0.0); }
    if p.len() < nl as usize { p.resize(nl as usize, 0); }
    b.as_mut_ptr()
}
#[no_mangle]
pub extern "C" fn index_picks() -> *mut u32 { unsafe { (*core::ptr::addr_of_mut!(PICK)).as_mut_ptr() } }

#[inline(always)]
fn f(x: f64) -> f64 { x as f32 as f64 }

/// Each of the `nl` colours' most similar palette colour (of `np`), its place in the palette.
#[no_mangle]
pub extern "C" fn index_pick(np: u32, nl: u32) -> u32 {
    let (b, p) = unsafe { (&*core::ptr::addr_of!(BUF), &mut *core::ptr::addr_of_mut!(PICK)) };
    let (np, nl) = (np as usize, nl as usize);
    if b.len() < 3 + 3 * (np + nl) || p.len() < nl { return 0; }
    let (f0, f1, f2) = (b[0], b[1], b[2]);
    let pal = &b[3..3 + 3 * np];
    let labs = &b[3 + 3 * np..3 + 3 * (np + nl)];
    for j in 0..nl {
        let (l0, l1, l2) = (labs[3 * j], labs[3 * j + 1], labs[3 * j + 2]);
        let mut best = 1.1754943508222875e-38f64;
        let mut pick = 0u32;
        for i in 0..np {
            let vl = f(((pal[3 * i] - l0).abs() / 65535.0) * f0);
            let va = f(((pal[3 * i + 1] - l1).abs() / 65535.0) * f1);
            let vb = f(((pal[3 * i + 2] - l2).abs() / 65535.0) * f2);
            let d = f(1.0 - f(f(f(f(vl * vl) + f(va * va)) + f(vb * vb)).sqrt()));
            if d > best { best = d; pick = i as u32; }
        }
        p[j] = pick;
    }
    1
}
