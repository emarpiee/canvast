// The Tests workflow's plan (.github/workflows/tests.yml): every end-to-end test of every project, packed into a fixed number of jobs of
// about the same length, from the times the tests took on GitHub (scripts/lib/ci-test-times.json, refreshed by scripts/ci-test-times.mjs).
// The list of tests is Playwright's own (`playwright test --list`), so every test runs exactly once and a new test is in it by itself; a
// time decides only which job a test is in, never whether it runs. A spec runs whole in one job unless it alone is longer than a job,
// then its tests are cut in source order into pieces (desktop.spec.ts: its tests each make their own folders, ADR 0177).
//   node scripts/ci-plan.mjs [--full] [--jobs 19] [--github]     (--github: writes `jobs` to $GITHUB_OUTPUT and a table to the run's summary)
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const full = args.includes("--full");
const github = args.includes("--github");
// (a free account runs 20 jobs at once: 19 leaves a place for CI, so no job waits for a machine)
const JOBS = Number(args[args.indexOf("--jobs") + 1]) || 19;
// The specs that open both browsers themselves (release.spec's portability test).
const BOTH_BROWSERS = new Set(["release"]);
// A test with no time yet: this, or the middle time of its project's known tests. The full suite's loops are about twice as long.
const UNKNOWN = 20;
const FULL_FACTOR = full ? 2 : 1;

const listed = spawnSync("npx", ["playwright", "test", "--list", "--reporter=json", ...(full ? ["-c", "playwright.full.config.ts"] : [])], {
  cwd: root,
  encoding: "utf8",
  maxBuffer: 256 << 20,
  env: { ...process.env, CANVAST_BUILD_DIR: mkdtempSync(join(tmpdir(), "plan-")) }, // (no build is opened while listing)
});
if (listed.status !== 0) {
  process.stderr.write(listed.stderr);
  process.exit(listed.status ?? 1);
}
const report = JSON.parse(listed.stdout);
if (report.errors?.length) {
  console.error(report.errors.map((e) => e.message).join("\n"));
  process.exit(1);
}

const times = JSON.parse(readFileSync(resolve(root, "scripts/lib/ci-test-times.json"), "utf8"));
/** project → spec → [{ line, title, s }] in source order (one entry per test; tests on one line stay together, as `file:line` runs them all). */
const byProject = new Map();
const walk = (suite, path) => {
  for (const spec of suite.specs ?? []) {
    for (const t of spec.tests) {
      const name = spec.file.replace(/\.spec\.ts$/, "");
      const title = [...path, spec.title].join(" › ");
      const specs = byProject.get(t.projectName) ?? byProject.set(t.projectName, new Map()).get(t.projectName);
      const tests = specs.get(name) ?? specs.set(name, []).get(name);
      const known = times[`${name}|${t.projectName}|${title}`];
      const at = tests.find((x) => x.line === spec.line);
      if (at) at.s += known ?? NaN;
      else tests.push({ line: spec.line, s: known ?? NaN });
    }
  }
  for (const s of suite.suites ?? []) walk(s, [...path, s.title]);
};
for (const s of report.suites) walk(s, []);

// Unknown times: the middle known time of that project.
let count = 0;
for (const [project, specs] of byProject) {
  const known = [...specs.values()].flat().map((t) => t.s).filter((s) => !Number.isNaN(s)).sort((a, b) => a - b);
  const middle = known.length ? known[known.length >> 1] : UNKNOWN;
  for (const tests of specs.values()) for (const t of tests) {
    if (Number.isNaN(t.s)) t.s = middle;
    t.s *= FULL_FACTOR;
    count++;
  }
}
const load = (project) => [...byProject.get(project).values()].flat().reduce((a, t) => a + t.s, 0);
const projects = [...byProject.keys()];

// Jobs per project: one each, then one more at a time to the project whose jobs are longest, until there are JOBS.
const perProject = new Map(projects.map((p) => [p, 1]));
for (let n = projects.length; n < JOBS; n++) {
  const p = projects.reduce((a, b) => (load(b) / perProject.get(b) > load(a) / perProject.get(a) ? b : a));
  perProject.set(p, perProject.get(p) + 1);
}
/** A job's length: the longest project's share. A spec longer than it is cut into pieces. */
const len = Math.max(...projects.map((p) => load(p) / perProject.get(p)));

const jobs = [];
for (const project of projects) {
  // Units: a whole spec, or a piece of one longer than a job (its tests in order, each piece at most a job long).
  const units = [];
  for (const [spec, tests] of byProject.get(project)) {
    const total = tests.reduce((a, t) => a + t.s, 0);
    if (total <= len) {
      units.push({ s: total, args: [`tests/e2e/${spec}.spec.ts`], specs: [spec] });
      continue;
    }
    const pieces = Math.ceil(total / len);
    let piece = { s: 0, args: [], specs: [spec] };
    for (const t of tests) {
      if (piece.args.length && piece.s + t.s / 2 > total / pieces) {
        units.push(piece);
        piece = { s: 0, args: [], specs: [spec] };
      }
      piece.s += t.s;
      piece.args.push(`tests/e2e/${spec}.spec.ts:${t.line}`);
    }
    units.push(piece);
  }
  // Longest first, each into the job with the least so far.
  const bins = Array.from({ length: perProject.get(project) }, () => ({ s: 0, args: [], specs: new Set() }));
  for (const u of units.sort((a, b) => b.s - a.s)) {
    const bin = bins.reduce((a, b) => (b.s < a.s ? b : a));
    bin.s += u.s;
    bin.args.push(...u.args);
    for (const s of u.specs) bin.specs.add(s);
  }
  const used = bins.filter((b) => b.args.length);
  used.forEach((b, i) => {
    const both = [...b.specs].some((s) => BOTH_BROWSERS.has(s));
    jobs.push({
      name: `${project} · ${i + 1} of ${used.length}`,
      project,
      browsers: both ? "chromium firefox" : project === "firefox" ? "firefox" : "chromium",
      tests: b.args.join(" "),
      minutes: Math.round(b.s / 6) / 10,
    });
  });
}
// Longest first: when machines are short, the jobs that decide the run's end start first.
jobs.sort((a, b) => b.minutes - a.minutes);
// Every listed test is in exactly one job.
const placed = jobs.reduce((a, j) => a + j.tests.split(" ").length, 0);
const longest = Math.max(...jobs.map((j) => j.minutes));
const lines = [
  `${count} tests in ${jobs.length} jobs (${full ? "full" : "quick"} suite), each about ${Math.round(len / 6) / 10} min of tests; the longest ${longest} min`,
  "",
  "| Job | Minutes (estimate) | Specs |",
  "| --- | --- | --- |",
  ...jobs.map((j) => `| ${j.name} | ${j.minutes} | ${[...new Set(j.tests.split(" ").map((t) => t.replace(/^tests\/e2e\/|\.spec\.ts(:\d+)?$/g, "")))].join(", ")} |`),
];
console.log(lines.join("\n"));
if (!placed) process.exit(1);
if (github) {
  appendFileSync(process.env.GITHUB_OUTPUT, `jobs=${JSON.stringify(jobs)}\n`);
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join("\n")}\n`);
}
