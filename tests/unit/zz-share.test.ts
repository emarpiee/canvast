// @ts-nocheck
// Measures the folder for file managers (made-up files only, in a temporary folder).
import { describe, it } from "vitest";
import { Agent, request } from "node:https";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { shareFolder } from "../../scripts/tools/tools-source.mjs";

describe("ZZ share speed", () => {
  it("lists, reads and reads again", async () => {
    const dir = mkdtempSync(join(tmpdir(), "zz-share-"));
    for (let f = 0; f < 40; f++) {
      mkdirSync(join(dir, `folder-${f}`), { recursive: true });
      for (let i = 0; i < 150; i++) writeFileSync(join(dir, `folder-${f}`, `picture-${i}.png`), Buffer.alloc(20_000 + i, i));
    }
    writeFileSync(join(dir, "big.bin"), Buffer.alloc(300 * 2 ** 20, 7));
    const s = await shareFolder(dir, { port: 0, password: "pw-zz-bench", log: () => {} });
    const agent = new Agent({ keepAlive: true, rejectUnauthorized: false, maxSockets: 6 });
    const auth = Buffer.from("canvast:pw-zz-bench").toString("base64");
    const root = s.roots[0];
    const go = (path: string, method = "GET", headers: Record<string, string> = {}): Promise<{ status: number; bytes: number; ms: number; etag?: string }> =>
      new Promise((ok, fail) => {
        const t0 = performance.now();
        const r = request({ host: "127.0.0.1", port: s.port, path, method, agent, headers: { authorization: `Basic ${auth}`, "accept-encoding": "gzip", ...headers } }, (res) => {
          let n = 0;
          const parts: Buffer[] = [];
          res.on("data", (b: Buffer) => { n += b.length; if (method === "PROPFIND") parts.push(b); });
          res.on("end", () => {
            if (method === "PROPFIND" && res.headers["content-encoding"] === "gzip") gunzipSync(Buffer.concat(parts));
            ok({ status: res.statusCode ?? 0, bytes: n, ms: performance.now() - t0, etag: res.headers.etag as string | undefined });
          });
        });
        r.on("error", fail);
        r.end();
      });
    const med = (xs: number[]): number => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
    const times = async (label: string, n: number, f: () => Promise<{ ms: number; bytes: number; status: number }>): Promise<void> => {
      const ms: number[] = [];
      let last = { bytes: 0, status: 0 };
      for (let i = 0; i < n; i++) { const r = await f(); ms.push(r.ms); last = r; }
      console.log(`ZZ ${label}: median ${med(ms).toFixed(1)} ms, worst ${Math.max(...ms).toFixed(1)} ms, ${last.bytes} bytes, status ${last.status}`);
    };
    await go(`/dav/${root}/`, "PROPFIND", { depth: "1" });
    await times("open the top folder (40 folders)", 20, () => go(`/dav/${root}/`, "PROPFIND", { depth: "1" }));
    await times("open a folder of 150 pictures", 40, () => go(`/dav/${root}/folder-7/`, "PROPFIND", { depth: "1" }));
    await new Promise((r) => setTimeout(r, 3500));
    await times("open a folder, list older than 3 s", 5, async () => { const r = await go(`/dav/${root}/folder-9/`, "PROPFIND", { depth: "1" }); await new Promise((q) => setTimeout(q, 3200)); return r; });
    await times("150 pictures read", 1, async () => { const t0 = performance.now(); let b = 0; await Promise.all(Array.from({ length: 150 }, async (_, i) => { b += (await go(`/dav/${root}/folder-3/picture-${i}.png`)).bytes; })); return { ms: performance.now() - t0, bytes: b, status: 200 }; });
    const first = await go(`/dav/${root}/folder-3/picture-5.png`);
    await times("a picture read again (its tag given)", 40, () => go(`/dav/${root}/folder-3/picture-5.png`, "GET", first.etag ? { "if-none-match": first.etag } : {}));
    await times("300 MB file", 2, () => go(`/dav/${root}/big.bin`));
    await times("1 MB from the middle of it", 20, () => go(`/dav/${root}/big.bin`, "GET", { range: "bytes=150000000-151048575" }));
    console.log(`ZZ memory ${(process.memoryUsage().rss / 2 ** 20).toFixed(0)} MB`);
    await s.close();
  }, 300_000);
});
