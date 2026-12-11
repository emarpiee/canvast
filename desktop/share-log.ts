/** How long the sharing log is kept (Settings > Sharing): its file and the older one, a line each event, its time first. */
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";

/** The days it may be kept for; 0: until the app closes; -1: none is kept (nothing is written, not even in memory). */
export const LOG_DAYS = [-1, 0, 1, 7, 30] as const;

/** Delete what is older than `days` of the log's files; 0 days, or a file with nothing left in it: the file. */
export function cleanLog(files: readonly string[], days: number, now = Date.now()): void {
  for (const f of files) {
    try {
      if (!existsSync(f)) continue;
      const lines = days > 0 ? readFileSync(f, "utf8").split("\n").filter(Boolean) : [];
      const kept = lines.filter((l) => Date.parse(l.split("\t")[0]!) >= now - days * 86_400_000);
      if (!kept.length) rmSync(f, { force: true });
      else if (kept.length < lines.length) writeFileSync(f, `${kept.join("\n")}\n`, { mode: 0o600 });
    } catch {
      /* tried again at the next start */
    }
  }
}
