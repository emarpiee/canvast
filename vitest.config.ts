import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // The build reads .md and .svg files as text (scripts/build.mjs); a unit test that imports a module using them gets the same.
  plugins: [
    {
      // (the build's workers, bundled into it as their text (scripts/build.mjs): none in a unit test, which runs the page's side alone)
      name: "virtual-workers",
      enforce: "pre",
      resolveId: (id) => (id.startsWith("virtual:") ? `\0${id}` : null),
      load: (id) => (id.startsWith("\0virtual:") ? 'export default "";' : null),
    },
    {
      name: "text-files",
      enforce: "pre",
      transform(code, id) {
        if (/\.(md|svg)$/.test(id)) return { code: `export default ${JSON.stringify(code)};`, map: null };
        return null;
      },
    },
    {
      // (and .wasm files as their bytes, as the build does)
      name: "wasm-bytes",
      enforce: "pre",
      // (the module cache on disk reads a file as text, where two builds of a binary can read the same: its key takes the bytes' hash)
      configureVitest({ defineCacheKeyGenerator }) {
        defineCacheKeyGenerator(({ id }) => (id.endsWith(".wasm") ? createHash("sha256").update(readFileSync(id)).digest("hex") : undefined));
      },
      load(id) {
        if (!id.endsWith(".wasm")) return null;
        return `export default Uint8Array.from(atob(${JSON.stringify(readFileSync(id).toString("base64"))}), (c) => c.charCodeAt(0));`;
      },
    },
  ],
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
    // Heavy exact-arithmetic tests share the machine with ~25 parallel workers; 5 s timed out under that load.
    testTimeout: 30_000,
  },
});
