import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { cleanLog } from "../../desktop/share-log";

it("the sharing log: what is older than the days it is kept for goes; kept until the app closes, all of it; a file with nothing left is deleted", () => {
  const dir = mkdtempSync(join(tmpdir(), "cv-log-"));
  try {
    const now = Date.parse("2026-12-11T12:00:00Z"), [log, old] = [join(dir, "share-log.txt"), join(dir, "share-log.txt.1")];
    const line = (at: string, what: string): string => `${at}\t${what}\tA phone\t\n`;
    writeFileSync(old, line("2026-11-01T00:00:00Z", "Connected"));
    writeFileSync(log, line("2026-12-01T00:00:00Z", "Connected") + line("2026-12-11T11:00:00Z", "Left"));
    cleanLog([log, old], 30, now);
    expect(existsSync(old)).toBe(false);
    expect(readFileSync(log, "utf8").split("\n")).toHaveLength(3);
    cleanLog([log, old], 7, now);
    expect(readFileSync(log, "utf8")).toBe(line("2026-12-11T11:00:00Z", "Left"));
    cleanLog([log, old], 0, now);
    expect(existsSync(log)).toBe(false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
