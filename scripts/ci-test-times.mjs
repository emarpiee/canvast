// How long each end-to-end test took on GitHub, read from a Tests run's job logs (the line reporter's `[n/N]` lines and their times),
// into scripts/lib/ci-test-times.json ("spec|project|title" → seconds), which scripts/ci-plan.mjs packs the jobs by. Run it now and then on
// a recent green run of the quick suite and commit the file: times only balance the jobs, they never decide what runs.
//   node scripts/ci-test-times.mjs <run id>        (needs `gh`, signed in)
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const run = process.argv[2];
if (!/^\d+$/.test(run ?? "")) {
  console.error("Usage: node scripts/ci-test-times.mjs <run id of a Tests run>");
  process.exit(1);
}
const remote = execFileSync("git", ["remote", "get-url", "origin"], { cwd: root, encoding: "utf8" }).trim();
const repo = /github\.com[/:](.+?)(?:\.git)?$/.exec(remote)?.[1];
const gh = (path) => execFileSync("gh", ["api", path], { cwd: root, encoding: "utf8", maxBuffer: 256 << 20 });
const jobs = [];
for (let page = 1; ; page++) {
  const got = JSON.parse(gh(`repos/${repo}/actions/runs/${run}/jobs?per_page=100&page=${page}`)).jobs;
  jobs.push(...got);
  if (got.length < 100) break;
}
const file = resolve(root, "scripts/lib/ci-test-times.json");
const times = JSON.parse(readFileSync(file, "utf8"));
const LINE = /^(\S+Z) \[\d+\/\d+\] \[([\w-]+)\] › tests\/e2e\/([\w.-]+)\.spec\.ts:\d+:\d+ › (.+?)(?: \(retry #\d+\))?$/;
const END = /^(\S+Z)\s+\d+ (?:passed|failed|flaky)/;
let n = 0;
for (const job of jobs.filter((j) => j.conclusion === "success")) {
  const lines = gh(`repos/${repo}/actions/jobs/${job.id}/logs`).split("\n");
  const marks = [];
  let end;
  for (const l of lines) {
    const m = LINE.exec(l.trimEnd());
    if (m) marks.push(m);
    const e = END.exec(l);
    if (e && marks.length) end ??= e[1];
  }
  marks.forEach((m, i) => {
    const next = marks[i + 1]?.[1] ?? end;
    if (!next) return;
    times[`${m[3]}|${m[2]}|${m[4]}`] = Math.round((Date.parse(next) - Date.parse(m[1])) / 100) / 10;
    n++;
  });
}
writeFileSync(file, `${JSON.stringify(Object.fromEntries(Object.entries(times).sort(([a], [b]) => a.localeCompare(b))), null, 0).replace(/,"/g, ',\n"')}\n`);
console.log(`${n} test times from ${jobs.length} jobs of run ${run} → scripts/lib/ci-test-times.json`);
