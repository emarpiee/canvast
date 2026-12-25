//! The timelapse GIF's frames (`encodeGif` of `src/painting/gif.ts`): each pixel's nearest palette colour (by its 15-bit cell, kept once
//! found) and the LZW-packed sub-blocks, as the page's, byte for byte.

static mut PX: Vec<u8> = Vec::new();
static mut PAL: [u32; 256] = [0; 256];
/// Each 15-bit cell's nearest colour plus one (0: not found yet).
static mut MEMO: [u16; 32768] = [0; 32768];
static mut OUT: Vec<u8> = Vec::new();
/// The LZW dictionary: at most 4096 entries in 16384 places (a key's place found by its hash, then the next free one), so it stays
/// in the processor's cache; a place counts only when it was filled in this round, so a clear is one number more.
const SLOTS: usize = 1 << 14;
static mut KEYS: Vec<u32> = Vec::new();
static mut CODES: Vec<u16> = Vec::new();
static mut MADE: Vec<u32> = Vec::new();
static mut ROUND: u32 = 0;

/// Room for a frame of `n` bytes (RGBA); the frame's address (the palette: `gif_pal`).
#[no_mangle]
pub extern "C" fn gif_room(n: u32) -> *mut u8 {
    let p = unsafe { &mut *core::ptr::addr_of_mut!(PX) };
    if p.len() < n as usize { p.resize(n as usize, 0); }
    p.as_mut_ptr()
}
#[no_mangle]
pub extern "C" fn gif_pal() -> *mut u32 { core::ptr::addr_of_mut!(PAL) as *mut u32 }

/// A new GIF's palette of `n` colours was written: what was found for the old one is forgotten, and the dictionary starts afresh.
#[no_mangle]
pub extern "C" fn gif_begin() {
    unsafe {
        (*core::ptr::addr_of_mut!(MEMO)).fill(0);
        let (k, c, m) = (&mut *core::ptr::addr_of_mut!(KEYS), &mut *core::ptr::addr_of_mut!(CODES), &mut *core::ptr::addr_of_mut!(MADE));
        if c.len() < SLOTS { k.resize(SLOTS, 0); c.resize(SLOTS, 0); m.resize(SLOTS, 0); }
        m.fill(0);
        ROUND = 0;
    }
}

#[inline(always)]
fn near(c: u32, r: i32, g: i32, b: i32) -> i32 {
    let (dr, dg, db) = (((c >> 16) & 255) as i32 - r, ((c >> 8) & 255) as i32 - g, (c & 255) as i32 - b);
    dr * dr * 2 + dg * dg * 4 + db * db * 3
}

/// The frame (`n` pixels) packed with the palette's `colours` colours, as a GIF frame holds it from its code size on; its length (the
/// bytes: `gif_out`).
#[no_mangle]
pub extern "C" fn gif_frame(n: u32, colours: u32) -> u32 {
    let (px, pal, memo, out, keys, codes, made) = unsafe {
        (&*core::ptr::addr_of!(PX), &*core::ptr::addr_of!(PAL), &mut *core::ptr::addr_of_mut!(MEMO), &mut *core::ptr::addr_of_mut!(OUT), &mut *core::ptr::addr_of_mut!(KEYS), &mut *core::ptr::addr_of_mut!(CODES), &mut *core::ptr::addr_of_mut!(MADE))
    };
    let n = n as usize;
    if px.len() < n * 4 || codes.len() < SLOTS || colours == 0 || colours > 256 { return 0; }
    let pal = &pal[..colours as usize];
    let mut index = |j: usize| -> u32 {
        let (r, g, b) = (px[j] as i32, px[j + 1] as i32, px[j + 2] as i32);
        let k = (((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)) as usize;
        let m = memo[k];
        if m > 0 { return m as u32 - 1; }
        let (mut best, mut bd) = (0usize, i32::MAX);
        for (i, &c) in pal.iter().enumerate() { let dd = near(c, r, g, b); if dd < bd { bd = dd; best = i; } }
        memo[k] = best as u16 + 1;
        best as u32
    };
    out.clear();
    let min_bits = 8u32;
    out.push(min_bits as u8);
    let clear = 1u32 << min_bits;
    let end = clear + 1;
    let mut size = min_bits + 1;
    let mut next = end + 1;
    let mut round = unsafe { ROUND += 1; ROUND };
    let mut block = [0u8; 255];
    let mut bl = 0usize;
    let (mut acc, mut bits) = (0u32, 0u32);
    let mut put = |code: u32, size: u32, out: &mut Vec<u8>| {
        acc |= code << bits;
        bits += size;
        while bits >= 8 {
            block[bl] = (acc & 255) as u8;
            bl += 1;
            acc >>= 8;
            bits -= 8;
            if bl == 255 { out.push(255); out.extend_from_slice(&block); bl = 0; }
        }
    };
    put(clear, size, out);
    let mut prefix = if n > 0 { index(0) } else { 0 };
    for i in 1..n {
        let c = index(i * 4);
        let key = (prefix << 8) | c;
        let mut at = (key.wrapping_mul(2654435761) >> 18) as usize;
        while made[at] == round && keys[at] != key { at = (at + 1) & (SLOTS - 1); }
        if made[at] == round { prefix = codes[at] as u32; continue; }
        put(prefix, size, out);
        if next < 4096 {
            keys[at] = key;
            codes[at] = next as u16;
            next += 1;
            made[at] = round;
            if next > 1 << size && size < 12 { size += 1; }
        } else {
            put(clear, size, out);
            round = unsafe { ROUND += 1; ROUND };
            size = min_bits + 1;
            next = end + 1;
        }
        prefix = c;
    }
    put(prefix, size, out);
    put(end, size, out);
    // (the last block: what is left, and the byte begun)
    let mut last: Vec<u8> = block[..bl].to_vec();
    if bits > 0 { last.push((acc & 255) as u8); }
    if !last.is_empty() { out.push(last.len() as u8); out.extend_from_slice(&last); }
    out.push(0);
    out.len() as u32
}
#[no_mangle]
pub extern "C" fn gif_out() -> *const u8 { unsafe { (*core::ptr::addr_of!(OUT)).as_ptr() } }
