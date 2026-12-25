# ADR 0213 — Rust, built to WebAssembly, for the hottest loops

- Status: accepted (1.4.408)
- Related: ADR 0211 (the painting tool)
- Code: `native/dab/` (Rust: the dab loops in `lib.rs`, the filters' FFT in `fft.rs`, the gaussians' two passes in `separable.rs`, brush textures in `texture.rs`, separable blend modes in `comp.rs`, the hue, saturation and lightness ones in `hsl.rs`, layer styles' dilate in `morph.rs`, HSV Adjustment and Color Balance in `adjust.rs`, the filters' per-pixel random value in `random.rs` (its shuffle table sent to each instance), Index Colors' palette search in `palette.rs` (the Lab, with its cube roots, from the page), Oilpaint in `oil.rs` (its byte counts wrapping as the original's), the timelapse GIF's frames in `gif.rs` (each pixel's palette colour and the LZW packing, its dictionary in 16,384 places found by a hash so it stays in the processor's cache), the selection's Grow, Shrink, Border and Feather in `select.rs` (Feather's bell curve made in JavaScript; a tap off the part adds nothing, so each sum keeps its order with the windows worked a row at a time), filling in `fill.rs` (the shares, the gap map and the scanline and gap-closing fills; its Lab with `jsmath.rs`'s cube root: the engines' fdlibm routine written out, as Rust's own `cbrt` is rounded exactly and differs in the last bit for one value in twelve, checked equal to V8's over all 50,331,648 Lab inputs of 8-bit colours and ten million random numbers), the filters' direct 2D convolution in `conv.rs` (the band read straight into its memory; Phong Bumpmap, Raindrops and Normalize stay in the page: their `Math.pow`, `atan2`, `exp`, `sin`, `cos` and `hypot` are the engine's own), its remainders exact without the library call within one period), `src/painting/native/dab.wasm` (built from it), `src/painting/native-dab.ts`, `scripts/build-native.mjs`

## Context

The brush-size benchmark (`Bench brushes`, 1.4.405) showed canvast 7 to 30 times slower than the original with brushes of 1000 px: each pixel of each dab asked its tip for its coverage through calls the browser cannot shorten once several kinds of tip are in use. The owner asked to try Rust where it brings speed, the painting tool first.

## Decision

- **Rust only for loops over pixels**, each a part of its own under `native/` (a crate), built to WebAssembly (`wasm32-unknown-unknown`, SIMD on) by `npm run build:native`.
- **Its built file is kept in the repository** beside the code that loads it, and packed into the single file as bytes by the build (as pdf.js's): the app's build needs no Rust. `npm run check:native` (CI) builds it again with the pinned toolchain (`rust-toolchain.toml`) and fails when the kept file is not what the source makes.
- **The same values to the last bit**: the Rust loop does the JavaScript's arithmetic step for step, with only operations that are exact in both (`+ − × ÷`, `sqrt`, `floor`, a half-up `round`); what needs `exp`, `atan2` or such (the gaussian square tip, spikes) stays in JavaScript. A unit test compares every kind with its JavaScript.
- **JavaScript stays the fallback**: the module is made at start without waiting; until it is ready, if it cannot be made, or for a tip with no loop, the JavaScript reads the tip as before, with the same pixels.
- **What is ported**: each dab's coverage and its laying down (1.4.408, 1.4.409), and the FFT of the large convolutions (blurs and the like in filters, filter masks, adjustment layers; 1.4.412), and the gaussians' two-pass convolution whole (reading, both passes, the rounding; 1.4.413), used by blurs and layer styles' shadows and glows, its tables still made in JavaScript (`Math.cos`, `Math.sin`). `native.on` turns it off, for tests comparing the two.
- **No threads** for now: WebAssembly threads need `SharedArrayBuffer`, which a page opened from `file://` does not have.

## Given up

- Hand-written JavaScript loops, one per tip kind: the same speed-up for some kinds, but a copy of each tip's loop to keep in step.
