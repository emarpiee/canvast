//! The filters' per-pixel random value (`Random2D.at` of `src/painting/filter-random.ts`): its two 64-bit hashes of the place and the
//! seed, wrapping as the page's pairs of 32-bit halves do, combined byte by byte through the original's table of shuffles (sent once).

static mut SALT: [u8; 65536] = [0; 65536];

/// The table's address (65536 bytes: 256 shuffles of 0..255), filled by the page before `rand2d` is used.
#[no_mangle]
pub extern "C" fn rand_salt() -> *mut u8 { core::ptr::addr_of_mut!(SALT) as *mut u8 }

#[inline(always)]
const fn k(h: u64, l: u64) -> u64 { (h << 32) | l }

/// The value at pixel (`x`, `y`) for `seed`, 0 to 1 (the 64-bit value over 2^64, rounded to a double as the page's sum is).
#[no_mangle]
pub extern "C" fn rand2d(seed: i32, x: i32, y: i32) -> f64 {
    let t = unsafe { &*core::ptr::addr_of!(SALT) };
    let s = seed as i64 as u64;
    let w = |v: i32| -> u64 { v as i64 as u64 };
    let (xi, yi) = (x as i64, y as i64);
    let a = ((xi + 5) as u64).wrapping_mul(k(99451415, 3842195151)).wrapping_mul(s).wrapping_mul(k(2039, 2386005815)).wrapping_add(13);
    let mut n1 = a.rotate_left(32);
    let b = ((yi + 7) as u64).wrapping_mul(k(38778502, 1769446645)).wrapping_add(s.wrapping_mul(k(242, 715308101))).wrapping_mul(k(46, 2991994515)).wrapping_add(2707);
    let mut n2 = b.rotate_left(32);
    n1 ^= w(x) ^ (w(y) ^ s).wrapping_mul(k(2143538899, 110147365));
    n2 ^= w(y) ^ ((xi + 13) as u64).wrapping_mul(k(11189565, 1481647561));
    let mut v = 0u64;
    for b in (0..64).step_by(8) {
        v |= (t[((((n1 >> b) & 255) << 8) | ((n2 >> b) & 255)) as usize] as u64) << b;
    }
    v as f64 / 18446744073709551616.0
}
