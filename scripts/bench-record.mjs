#!/usr/bin/env node
// The benchmark record: what every benchmark run on GitHub measured, kept by kind, so a version once timed is never timed again.
//
//   node scripts/bench-record.mjs add <run id…>     record these runs (a run already recorded is left as it is)
//   node scripts/bench-record.mjs add --all         record every finished benchmark run GitHub still has (logs live 90 days)
//   node scripts/bench-record.mjs show <kind> [word…] [--field a,b,…]
//                                                    the recorded results of one kind, newest last; rows with every word only
//   node scripts/bench-record.mjs kinds             the kinds and how many runs each holds
//
// A kind is a benchmark workflow (`.github/workflows/bench-<kind>.yml`). Each kind is one file, docs/testing/bench/<kind>.jsonl,
// one line per run: the run, its branch, commit, version, date, and what its log printed as results (each JSON object, and each
// Markdown table row). A run that times several versions labels each result with its version (`v`). docs/testing/bench/README.md
// lists the runs of each kind; it is written again on every add.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const REPO = "emarpiee/canvast";
const DIR = "docs/testing/bench";
const MAX_ROWS = 1500;
const gh = (...a) => execFileSync("gh", a, { encoding: "utf8", maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "ignore"] });

const fileOf = (kind) => join(DIR, `${kind}.jsonl`);
function load(kind) {
  if (!existsSync(fileOf(kind))) return [];
  return readFileSync(fileOf(kind), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
}
function save(kind, runs) {
  runs.sort((a, b) => a.date.localeCompare(b.date));
  writeFileSync(fileOf(kind), runs.map((r) => JSON.stringify(r)).join("\n") + "\n");
}
const kinds = () => (existsSync(DIR) ? readdirSync(DIR).filter((f) => f.endsWith(".jsonl")).map((f) => f.slice(0, -6)).sort() : []);

const versions = new Map();
function versionAt(sha) {
  if (versions.has(sha)) return versions.get(sha);
  let v = null;
  try { v = JSON.parse(execFileSync("git", ["show", `${sha}:package.json`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })).version; } catch {
    try { v = JSON.parse(Buffer.from(JSON.parse(gh("api", `repos/${REPO}/contents/package.json?ref=${sha}`)).content, "base64").toString()).version; } catch {}
  }
  versions.set(sha, v);
  return v;
}

/** What a run's log printed as results: JSON objects (also after `RESULT `) and Markdown table rows, outside the workflow's own lines. */
function resultsOf(log) {
  const rows = [], tables = [];
  const seen = new Set();
  for (const raw of log.split("\n")) {
    const line = raw.split("\t").slice(2).join("\t").replace(/^\uFEFF?\d{4}-\d\d-\d\dT[\d:.]+Z ?/, "").trim();
    if (!line || line.startsWith("\u001b") || seen.has(line)) continue;
    const j = line.replace(/^RESULT\s+/, "");
    if (j.startsWith("{") && j.endsWith("}")) {
      try { rows.push(JSON.parse(j)); seen.add(line); continue; } catch {}
    }
    if (/^\|.*\|$/.test(line) && !/^\|[\s:|-]+\|$/.test(line)) (tables.push(line), seen.add(line));
  }
  return { rows: rows.slice(0, MAX_ROWS), tables: tables.slice(0, MAX_ROWS), cut: rows.length > MAX_ROWS || tables.length > MAX_ROWS };
}

function add(ids) {
  const byKind = new Map();
  let added = 0;
  for (const id of ids) {
    const a = JSON.parse(gh("api", `repos/${REPO}/actions/runs/${id}`));
    const m = { databaseId: a.id, workflowName: a.name, path: a.path, headBranch: a.head_branch, headSha: a.head_sha, createdAt: a.created_at, conclusion: a.conclusion, status: a.status };
    const kind = (m.path ?? "").match(/bench-([\w-]+)\.ya?ml$/)?.[1];
    if (!kind) { console.log(`${id}: not a benchmark (${m.workflowName})`); continue; }
    if (m.status !== "completed") { console.log(`${id}: still running`); continue; }
    if (!byKind.has(kind)) byKind.set(kind, load(kind));
    const runs = byKind.get(kind);
    if (runs.some((r) => r.run === m.databaseId)) continue;
    let log = "";
    try { log = gh("run", "view", String(id), "-R", REPO, "--log"); } catch { console.log(`${id}: no log left`); continue; }
    const { rows, tables, cut } = resultsOf(log);
    if (!rows.length && !tables.length) { console.log(`${id}: no results in its log`); continue; }
    runs.push({ run: m.databaseId, kind, workflow: m.workflowName, branch: m.headBranch, sha: m.headSha.slice(0, 8), version: versionAt(m.headSha), date: m.createdAt, conclusion: m.conclusion, ...(cut ? { cut: true } : {}), rows, tables });
    added++;
    console.log(`${id}: ${kind} ${m.headBranch} — ${rows.length} results, ${tables.length} table rows`);
  }
  for (const [kind, runs] of byKind) save(kind, runs);
  writeIndex();
  console.log(`${added} run${added === 1 ? "" : "s"} added`);
}

function allIds() {
  const flows = JSON.parse(gh("api", `repos/${REPO}/actions/workflows?per_page=100`)).workflows.filter((w) => /bench-[\w-]+\.ya?ml$/.test(w.path));
  const ids = [];
  for (const w of flows) {
    const runs = JSON.parse(gh("run", "list", "-R", REPO, "-w", w.path.split("/").pop(), "-L", "500", "--json", "databaseId,status,conclusion"));
    for (const r of runs) if (r.status === "completed" && r.conclusion !== "cancelled" && r.conclusion !== "skipped") ids.push(r.databaseId);
  }
  return ids;
}

function writeIndex() {
  const out = ["# Benchmark record", "", "What every benchmark run on GitHub measured, by kind. Written by `node scripts/bench-record.mjs`; never edited by hand.", "Before timing a version, look here: a version already timed by the same benchmark is read from the record (`show <kind>`), not timed again.", ""];
  out.push("| Kind | Runs | First | Last |", "| --- | --- | --- | --- |");
  const all = kinds().map((k) => [k, load(k)]);
  for (const [k, runs] of all) out.push(`| [${k}](#${k}) | ${runs.length} | ${runs[0]?.date.slice(0, 10) ?? ""} | ${runs.at(-1)?.date.slice(0, 10) ?? ""} |`);
  for (const [k, runs] of all) {
    out.push("", `## ${k}`, "", "| Date | Version | Versions timed | Branch | Run | Result | Rows |", "| --- | --- | --- | --- | --- | --- | --- |");
    for (const r of runs) {
      const vs = [...new Set(r.rows.map((x) => x.v ?? x.label).filter(Boolean))].join(" ");
      out.push(`| ${r.date.slice(0, 16).replace("T", " ")} | ${r.version ?? ""} | ${vs} | ${r.branch} | [${r.run}](https://github.com/${REPO}/actions/runs/${r.run}) | ${r.conclusion === "success" ? "✅" : "❌"} | ${r.rows.length + r.tables.length} |`);
    }
  }
  writeFileSync(join(DIR, "README.md"), out.join("\n") + "\n");
}

function show(kind, args) {
  let fields = null;
  const words = [];
  for (let i = 0; i < args.length; i++) if (args[i] === "--field") fields = args[++i].split(","); else words.push(args[i].toLowerCase());
  const rows = [];
  for (const r of load(kind)) {
    for (const x of r.rows) rows.push([r, JSON.stringify(x)]);
    for (const t of r.tables) rows.push([r, t]);
  }
  for (const [r, text] of rows) {
    if (!words.every((w) => text.toLowerCase().includes(w))) continue;
    let shown = text;
    if (fields && text.startsWith("{")) { const o = JSON.parse(text); shown = fields.map((f) => `${f}=${JSON.stringify(o[f])}`).join(" "); }
    console.log(`${r.date.slice(0, 10)} ${r.version ?? "?"} ${r.run} ${r.branch}  ${shown}`);
  }
}

mkdirSync(DIR, { recursive: true });
const [cmd, ...rest] = process.argv.slice(2);
if (cmd === "add") add(rest[0] === "--all" ? allIds() : rest);
else if (cmd === "show" && rest[0]) show(rest[0], rest.slice(1));
else if (cmd === "kinds") for (const k of kinds()) console.log(k, load(k).length);
else { console.log(readFileSync(new URL(import.meta.url), "utf8").split("\n").slice(1, 9).map((l) => l.replace(/^\/\/ ?/, "")).join("\n")); process.exit(cmd ? 1 : 0); }
