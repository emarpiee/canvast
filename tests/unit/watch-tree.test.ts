import { mkdirSync, mkdtempSync, rmSync, writeFileSync, type watch } from "node:fs";
import { stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { watchTree } from "../../desktop/watch-tree";

// Past Linux's limit on watched folders (B90) the folders left out are looked at instead. At rest that look must stay small: it read every
// file of every such folder each time, which kept the app's main process busy in a large workspace (B125).
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
const limitReached = (() => {
  throw Object.assign(new Error("no more watches"), { code: "ENOSPC" });
}) as unknown as typeof watch;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

function workspace(folders: number, files: number): string {
  const root = mkdtempSync(join(tmpdir(), "canvast-watch-"));
  dirs.push(root);
  for (let f = 0; f < folders; f++) {
    mkdirSync(join(root, `f${f}`));
    for (let i = 0; i < files; i++) writeFileSync(join(root, `f${f}`, `p${i}.png`), `picture ${i}`);
  }
  return root;
}

test("folders past the watch limit: at rest only each folder is looked at, not its files; a new file is still seen", async () => {
  const root = workspace(3, 200);
  let stats = 0;
  const counted = ((p: string) => (stats++, stat(p))) as typeof stat;
  const changed: string[] = [];
  const close = watchTree(root, () => false, { pollMs: 40, fullLookMs: 60_000, watch: limitReached, stat: counted }, () => undefined, (rel) => changed.push(rel));
  try {
    await pause(400); // (the first look at every file is made)
    stats = 0;
    await pause(400); // (about ten looks at rest)
    expect(stats, "stats at rest: each folder's own, never each file's").toBeLessThan(4 * 12);
    writeFileSync(join(root, "f1", "new.png"), "new");
    await expect.poll(() => changed, { timeout: 2000 }).toContain("f1/new.png");
  } finally {
    close();
  }
});

test("folders past the watch limit: a file changed in place is still seen, at the full look", async () => {
  const root = workspace(1, 20);
  const changed: string[] = [];
  const close = watchTree(root, () => false, { pollMs: 30, fullLookMs: 200, watch: limitReached }, () => undefined, (rel) => changed.push(rel));
  try {
    await pause(150);
    writeFileSync(join(root, "f0", "p3.png"), "the same picture, painted over");
    await expect.poll(() => changed, { timeout: 3000 }).toContain("f0/p3.png");
  } finally {
    close();
  }
});
