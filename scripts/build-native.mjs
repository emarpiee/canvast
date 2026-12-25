#!/usr/bin/env node
/**
 * Builds the Rust parts of the app (`native/*`, ADR 0213) into the WebAssembly files kept beside the code that loads them
 * (`src/painting/native/dab.wasm`), so the app's own build needs no Rust. `--check` builds them again and fails when a kept file is not
 * what its source makes now (CI: a source changed without its file, or a file changed by hand). Needs Rust (`rustup`): the toolchain
 * of each crate's `rust-toolchain.toml` is used, so the same source makes the same bytes.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const CRATES = [{ dir: "native/dab", wasm: "dab.wasm", to: "src/painting/native/dab.wasm" }];
const check = process.argv.includes("--check");
let bad = 0;
for (const c of CRATES) {
  const dir = join(root, c.dir);
  execFileSync("cargo", ["build", "--release", "--locked", "--target", "wasm32-unknown-unknown"], { cwd: dir, stdio: "inherit", env: { ...process.env, RUSTFLAGS: "-C target-feature=+simd128" } });
  const made = readFileSync(join(dir, "target/wasm32-unknown-unknown/release", c.wasm)), to = join(root, c.to);
  if (check) {
    if (!existsSync(to) || !made.equals(readFileSync(to))) {
      console.error(`✗ ${c.to} is not what ${c.dir} makes: run npm run build:native and commit it`);
      bad++;
    } else console.log(`✓ ${c.to} matches ${c.dir}`);
  } else {
    writeFileSync(to, made);
    console.log(`${c.to}: ${made.length} bytes`);
  }
}
process.exit(bad ? 1 : 0);
