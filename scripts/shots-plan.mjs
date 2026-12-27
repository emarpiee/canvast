// Which README pictures a Screenshots run takes again (.github/workflows/screenshots.yml): only those whose inputs changed since they were
// last taken, so a small fix retakes a few pictures, not all of them. A picture's inputs are its own test in tests/shots (and what its file
// shares between its tests), its manifest entries, what every picture shares (the scene helpers, the harness, the sample art and fonts, the
// build), and the parts of the app its file shows (AREAS below). docs/screenshots/shots.json keeps, for each test, the fingerprint of those
// inputs when its pictures were last taken and committed. A file that no rule names counts for every picture: a gap here costs time,
// never a stale picture. It decides only which pictures are taken: the end-to-end tests are not touched by it.
//   node scripts/shots-plan.mjs [--all] [--github]     the tests to take (file:line), and why
//   node scripts/shots-plan.mjs --record <report.json>   after a run: the passed tests' fingerprints into docs/screenshots/shots.json
//   node scripts/shots-plan.mjs --record all              every test's, when the committed pictures are known to be current
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const RECORD = resolve(root, "docs/screenshots/shots.json");
const ALL = "*";

/**
 * Changed path → the shot files (tests/shots/<name>.shot.ts) that show it. The first rule that matches decides; ALL for what every picture
 * may show; [] for what no picture shows. Specific rules before the folder they are in.
 */
const AREAS = [
  // the animation's own code: no picture shows it
  [/^scripts\/showcase\/motion\//, []],
  // the scripts that make what the pictures show: the build, the sample art, fonts and showcase, the tools, the desktop app
  [/^scripts\/(showcase\/|build(-picker|-patterns)?\.mjs$|lib\/(?!ci-test-times\.json$|test-groups\.mjs$|release-notes\.mjs$|pan-zoom-budget\.mjs$))/, [ALL]],
  [/^scripts\/tools\//, ["tools"]],
  [/^scripts\/(build-desktop|package-desktop)\.mjs$/, ["desktop"]],
  // nothing a picture shows: words about the app, its tests, its CI and its other scripts (the pictures and this record themselves included)
  [/^(docs\/|website\/|metrics\/|scripts\/|[A-Z_]+\.md$|LICENSE$|\.gitignore$|\.github\/|tests\/unit\/|tests\/e2e\/(?!harness\.ts$|build-dir\.ts$|png\.ts$)|vitest\.config\.ts$|playwright\.(config|full\.config|bench\.config)\.ts$|package-lock\.json$)/, []],
  // one area of the app, one file of pictures (the app's version alone changes no picture: package.json is read without it, below)
  [/^src\/integrations\//, ["interface-bars"]],
  [/^src\/planner\//, ["planner"]],
  [/^src\/pins\//, ["pins"]],
  [/^src\/(notes|markdown-editor)\//, ["notes", "planner", "pins"]],
  [/^src\/ui\/(note-editor|notes-[a-z-]+)\.ts$/, ["notes", "planner"]],
  [/^src\/ui\/(assets-view|library-[a-z-]+|batch-rename|file-views|file-panel|view-state)\.ts$/, ["library", "views", "pins", "privacy", "boards", "notes"]],
  [/^src\/ui\/(pdf-view|model-view|archive-view)\.ts$/, ["views"]],
  [/^src\/ui\/(hidden-access|reset-dialog|archive-ui)\.ts$/, ["privacy", "workspace", "views"]],
  [/^src\/ui\/export-dialog\.ts$|^src\/app\/(export-[a-z-]+|svg-export|pdf-vector|download)\.ts$/, ["workspace"]],
  [/^src\/colour-picker\//, ["craft", "drawing", "painting"]],
  [/^src\/painting\/|^src\/ui\/painting-[a-z-]+\.ts$/, ["painting"]],
  [/^desktop\/|^tsconfig\.desktop\.json$/, ["desktop"]],
  // everything else in the app is seen in every picture (the canvas, the bars, the styles, the settings, the build)
];

const read = (f) => readFileSync(resolve(root, f));
const sha = (...parts) => {
  const h = createHash("sha256");
  for (const p of parts) h.update(typeof p === "string" ? p : p).update("\0");
  return h.digest("hex").slice(0, 16);
};

/** The repository's files (as git sees them), each with the shot files it counts for. */
function areas() {
  const listed = spawnSync("git", ["ls-files"], { cwd: root, encoding: "utf8", maxBuffer: 64 << 20 });
  if (listed.status !== 0) throw new Error(listed.stderr);
  const files = listed.stdout.split("\n").filter(Boolean).filter((f) => existsSync(resolve(root, f)) && statSync(resolve(root, f)).isFile());
  /** shot file (or ALL) → [file, content] */
  const by = new Map();
  for (const f of files) {
    if (/^tests\/shots\//.test(f)) continue; // (the pictures' own code: by test, below)
    const rule = AREAS.find(([re]) => re.test(f));
    const to = rule ? rule[1] : [ALL];
    for (const t of to) {
      if (!by.has(t)) by.set(t, []);
      // package.json without its version: a version bump alone retakes nothing
      by.get(t).push([f, f === "package.json" ? JSON.stringify({ ...JSON.parse(read(f).toString()), version: undefined }) : read(f)]);
    }
  }
  const hashOf = (t) => sha(...(by.get(t) ?? []).flatMap(([f, c]) => [f, c]));
  return { hashOf };
}

/** Every shot test: its file, line, title and fingerprint. */
function shotTests() {
  const listed = spawnSync("npx", ["playwright", "test", "-c", "playwright.shots.config.ts", "--list", "--reporter=json"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 256 << 20,
    env: { ...process.env, CANVAST_BUILD_DIR: mkdtempSync(join(tmpdir(), "shots-plan-")) },
  });
  if (listed.status !== 0) {
    process.stderr.write(listed.stderr);
    process.exit(listed.status ?? 1);
  }
  const report = JSON.parse(listed.stdout);
  if (report.errors?.length) throw new Error(report.errors.map((e) => e.message).join("\n"));
  const tests = [];
  const walk = (s) => {
    for (const spec of s.specs ?? []) tests.push({ file: spec.file, line: spec.line, title: spec.title });
    for (const c of s.suites ?? []) walk(c);
  };
  for (const s of report.suites) walk(s);

  const { hashOf } = areas();
  const shared = sha(
    hashOf(ALL),
    ...readdirSync(resolve(root, "tests/shots")).filter((f) => !/\.shot\.ts$/.test(f) && f !== "manifest.ts").sort().flatMap((f) => [f, read(`tests/shots/${f}`)]),
  );
  const manifest = read("tests/shots/manifest.ts").toString().split("\n");
  const entry = (name) => manifest.filter((l) => l.includes(`"${name}":`)).join("\n");
  const byFile = new Map();
  for (const t of tests) byFile.set(t.file, [...(byFile.get(t.file) ?? []), t]);
  for (const [file, list] of byFile) {
    const lines = read(`tests/shots/${file}`).toString().split("\n");
    list.sort((a, b) => a.line - b.line);
    // a test's own lines: from its line to the next test's; the rest of the file is shared by its tests
    const own = list.map((t, i) => lines.slice(t.line - 1, (list[i + 1]?.line ?? lines.length + 1) - 1).join("\n"));
    const preamble = lines.slice(0, list[0].line - 1).join("\n");
    const name = file.replace(/\.shot\.ts$/, "");
    const area = hashOf(name);
    const serial = /describe\.configure\(\{\s*mode:\s*"serial"/.test(lines.join("\n"));
    list.forEach((t, i) => {
      const pictures = [...new Set([...own[i].matchAll(/\.shot\("([^"]+)"/g)].map((m) => m[1]).concat(t.title))];
      t.serial = serial;
      t.showcase = /showcase\.canvast|\bshowcase\(s\)/.test(own[i]); // (it opens the showcase, drawn by scripts/showcase/build.mjs first)
      t.key = `${name}|${t.title}`;
      t.print = sha(shared, area, preamble, own[i], ...pictures.map(entry));
    });
  }
  return tests;
}

const recorded = existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, "utf8")) : {};

if (args[0] === "--record") {
  // After a run: the tests that passed have their pictures taken now, so their fingerprints are kept.
  const report = args[1] === "all" ? { suites: [] } : JSON.parse(readFileSync(resolve(args[1]), "utf8"));
  const passed = new Set();
  const walk = (s) => {
    for (const spec of s.specs ?? []) if (spec.tests.every((t) => t.results.at(-1)?.status === "passed")) passed.add(`${spec.file.replace(/\.shot\.ts$/, "")}|${spec.title}`);
    for (const c of s.suites ?? []) walk(c);
  };
  for (const s of report.suites ?? []) walk(s);
  const now = Object.fromEntries(shotTests().map((t) => [t.key, t.print]));
  if (args[1] === "all") for (const k of Object.keys(now)) passed.add(k);
  for (const k of passed) if (now[k]) recorded[k] = now[k];
  // (a test that is gone leaves the record)
  for (const k of Object.keys(recorded)) if (!(k in now)) delete recorded[k];
  writeFileSync(RECORD, `${JSON.stringify(Object.fromEntries(Object.entries(recorded).sort(([a], [b]) => a.localeCompare(b))), null, 1)}\n`);
  console.log(`${passed.size} tests' pictures recorded as taken in ${relative(root, RECORD)}`);
  process.exit(0);
}

const all = args.includes("--all");
const tests = shotTests();
let take = tests.filter((t) => all || recorded[t.key] !== t.print);
// (a file whose tests run in order runs whole: a later test may need what an earlier one made)
const serialFiles = new Set(take.filter((t) => t.serial).map((t) => t.file));
take = tests.filter((t) => take.includes(t) || serialFiles.has(t.file));
const needsShowcase = take.some((t) => t.showcase);
const summary = [
  all
    ? `All ${tests.length} picture tests are taken (asked for all).`
    : `${take.length} of ${tests.length} picture tests are taken: those whose inputs changed since their pictures were last taken${take.length ? "" : " (none)"}.`,
  ...(take.length && !all ? ["", ...take.map((t) => `- ${t.file.replace(/\.shot\.ts$/, "")}: ${t.title}${recorded[t.key] ? "" : " (not in the record)"}`)] : []),
];
console.log(summary.join("\n"));
if (args.includes("--github")) {
  const tests_ = take.map((t) => `tests/shots/${t.file}:${t.line}`).join(" ");
  appendFileSync(process.env.GITHUB_OUTPUT, `tests=${tests_}\ncount=${take.length}\nshowcase=${needsShowcase}\n`);
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary.join("\n")}\n`);
}
