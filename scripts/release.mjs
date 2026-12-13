// Publishes the built single file as the latest GitHub release (ADR 0175). Run after the version is bumped, CHANGELOG.md has its section and everything is pushed:
//   npm run release              build, check, tag vX.Y.Z, upload the single file, mark it Latest, verify; publishing it starts the
//                                Release packages workflow, which builds, checks and adds the desktop packages on GitHub's machines
//   npm run release -- --dry-run do everything but publish, and print the notes
//   npm run release -- --force   publish even if a newer version is already the latest (the new one then becomes Latest)
// It never pushes, and never marks an older version Latest on its own.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync, statSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FIXED_LABEL, changelogSection, changelogSince, issuesIn, notesProblems, olderThan, releaseNotes } from "./lib/release-notes.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dry = process.argv.includes("--dry-run"), force = process.argv.includes("--force");
const run = (cmd, args, opts = {}) => (execFileSync(cmd, args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], ...opts }) ?? "").trim();
const say = (m) => console.log(m);
const stop = (m) => { console.error(`release: ${m}`); process.exit(1); };
const sha256 = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const version = pkg.version, tag = `v${version}`;
const repo = run("git", ["remote", "get-url", "origin"]).replace(/^.*[:/]([^/:]+\/[^/]+?)(?:\.git)?$/, "$1");

// 1. What is released is what is pushed, on main, with nothing else changed
if (run("git", ["branch", "--show-current"]) !== "main") stop("not on main.");
if (run("git", ["status", "--porcelain"])) stop("the working tree is not clean: commit or stash first.");
run("git", ["fetch", "origin", "main", "--tags", "--quiet"]); // (tags too: a release made earlier has its tag on the remote only)
const head = run("git", ["rev-parse", "HEAD"]);
if (head !== run("git", ["rev-parse", "origin/main"])) stop("HEAD is not what origin/main has: push first (a release points at a pushed commit).");
if (!changelogSection(readFileSync(join(root, "CHANGELOG.md"), "utf8"), version)) stop(`CHANGELOG.md has no section "## ${version} — Title (date)".`);
// Every check on GitHub must have passed on this commit: CI (typecheck, unit tests, every check:*), Tests (the whole end-to-end suite) and
// the pan and zoom standard (a release never makes the canvas view slower). A run still going, failed or cancelled stops the release.
for (const [workflow, what] of [["CI", "typecheck, unit tests and checks"], ["Tests", "the end-to-end suite"], ["Pan and zoom", "the pan and zoom standard"]]) {
  const runs = JSON.parse(run("gh", ["run", "list", "--repo", repo, "--workflow", workflow, "--commit", head, "--json", "status,conclusion,url"]) || "[]");
  if (!runs.some((r) => r.conclusion === "success")) stop(runs.length ? `${workflow} (${what}) has not passed on this commit (${runs[0].status} ${runs[0].conclusion || ""} ${runs[0].url}): fix it, or wait for it.` : `${workflow} (${what}) has not run on this commit: it runs on each push to main.`);
}

// 2. Build the file and check it
say(`Building canvast ${version} (${head.slice(0, 7)})…`);
for (const script of ["typecheck", "check:commands", "check:spacing", "check:titles", "build", "check:offline", "check:names", "check:tokens"]) run("npm", ["run", script, "--silent", ...(script === "check:names" ? ["--", "dist/canvast.html"] : [])], { stdio: ["ignore", "ignore", "inherit"] });
const file = join(root, "dist/canvast.html");
const built = JSON.parse(readFileSync(join(root, "dist/build.json"), "utf8"));
const sum = sha256(file);
if (built.version !== version || built.dirty || !head.startsWith(built.gitHead) || built.htmlSha256 !== sum) stop(`dist/ was not made from this commit and version (build.json: ${built.version} ${built.gitHead}${built.dirty ? " dirty" : ""}).`);
writeFileSync(join(root, "dist/canvast.html.sha256"), `${sum}  canvast.html\n`);
say(`dist/canvast.html  ${(statSync(file).size / 1048576).toFixed(2)} MB  sha256 ${sum}`);
// The lite edition (scripts/lib/editions.mjs: no integration), from the same commit, checked as the full one is.
run("npm", ["run", "build:lite", "--silent"], { stdio: ["ignore", "ignore", "inherit"] });
const lite = join(root, "dist/canvast-lite.html");
for (const check of ["scripts/check-offline.mjs", "scripts/check-names.mjs"]) run("node", [check, lite], { stdio: ["ignore", "ignore", "inherit"] });
const liteSum = sha256(lite);
writeFileSync(join(root, "dist/canvast-lite.html.sha256"), `${liteSum}  canvast-lite.html\n`);
say(`dist/canvast-lite.html  ${(statSync(lite).size / 1048576).toFixed(2)} MB  sha256 ${liteSum}`);

// 3. The latest release now, and the one before this tag (for the changelog link)
// (a withdrawn release, turned back into a draft, is not one: the notes start from the last release people could download)
const releases = (JSON.parse(run("gh", ["release", "list", "--repo", repo, "--limit", "100", "--json", "tagName,isLatest,isDraft"]) || "[]")).filter((r) => !r.isDraft || r.tagName === tag);
const latest = releases.find((r) => r.isLatest)?.tagName;
if (latest && olderThan(version, latest.slice(1)) && !force) stop(`${latest} is already the latest and is newer than ${tag}: use --force only if this is meant.`);
const previous = releases.map((r) => r.tagName).filter((t) => t !== tag && olderThan(t.slice(1), version)).sort((a, b) => (olderThan(a.slice(1), b.slice(1)) ? 1 : -1))[0] ?? null;
// The desktop app (ADR 0177): its packages are not made or uploaded here. Publishing the release starts the Release packages workflow
// (.github/workflows/release-packages.yml), which builds them on GitHub's machines from this tag, checks them and adds them.
const section = changelogSince(readFileSync(join(root, "CHANGELOG.md"), "utf8"), version, previous?.slice(1));
// The notes start with what a person reads first: a release's section has its summary and highlights (CLAUDE.md, Releases).
const problems = notesProblems(section, version);
for (const w of problems.warn) say(`note: ${w}`);
if (problems.stop.length) stop(`${tag}: ${problems.stop.join("; ")}.`);
const notes = releaseNotes({ version, section, sha256: sum, size: statSync(file).size, previousTag: previous, repo, desktop: true, lite: { sha256: liteSum, size: statSync(lite).size } });
const dir = mkdtempSync(join(tmpdir(), "canvast-release-"));
const notesFile = join(dir, "notes.md");
writeFileSync(notesFile, notes);
const title = `canvast ${version}`; // (the page title is the version; the notes start with what it is called)
// The GitHub issues this release fixes ("issue #N" in its bullets): closed once it is published, with where the fix is (close on release).
const fixedIssues = issuesIn([...section.bullets, ...section.dev]);
if (dry) { say(`\n--dry-run: would publish ${tag} “${title}” as the latest release of ${repo}${fixedIssues.length ? `, then close issue${fixedIssues.length === 1 ? "" : "s"} ${fixedIssues.map((n) => `#${n}`).join(", ")}` : ""}.\n\n${notes}`); rmSync(dir, { recursive: true }); process.exit(0); }

// 4. Create it (or, if the tag already has a release, replace its file and notes), always as the latest
// The standalone tools (one file for Node.js, built from this commit): beside the app, for anyone without it.
run("npm", ["run", "build:tools", "--silent"], { stdio: ["ignore", "ignore", "inherit"] });
const assets = [file, join(root, "dist/canvast.html.sha256"), lite, join(root, "dist/canvast-lite.html.sha256"), join(root, "dist-tools/canvast-tools.mjs")];
const exists = releases.some((r) => r.tagName === tag);
if (exists) {
  const at = run("git", ["rev-list", "-n", "1", tag]);
  if (at !== head) stop(`${tag} already points at ${at.slice(0, 7)}, not ${head.slice(0, 7)}: bump the version instead.`);
  run("gh", ["release", "upload", tag, ...assets, "--clobber", "--repo", repo]);
  run("gh", ["release", "edit", tag, "--title", title, "--notes-file", notesFile, "--latest", "--repo", repo]);
} else {
  run("gh", ["release", "create", tag, ...assets, "--repo", repo, "--target", head, "--title", title, "--notes-file", notesFile, "--latest"]);
}

// 5. Verify: it is the latest, and the file it serves is the one built here
const shown = JSON.parse(run("gh", ["release", "view", tag, "--repo", repo, "--json", "url,assets,isDraft,isPrerelease"]));
const isLatest = JSON.parse(run("gh", ["release", "list", "--repo", repo, "--limit", "100", "--json", "tagName,isLatest"])).some((r) => r.tagName === tag && r.isLatest);
if (!isLatest || shown.isDraft || shown.isPrerelease) stop(`${tag} was published but is not the latest release (${shown.url}).`);
if (!assets.map((a) => basename(a)).every((n) => shown.assets.some((a) => a.name === n))) stop(`${tag} is missing its files (${shown.url}).`);
run("gh", ["release", "download", tag, "--repo", repo, "--pattern", "canvast.html", "--dir", dir, "--clobber"]);
const served = sha256(join(dir, "canvast.html"));
rmSync(dir, { recursive: true });
if (served !== sum) stop(`the file on the release (${served}) is not the one built here (${sum}).`);
say(`\n✅ ${tag} is the latest release and serves canvast.html (${sum.slice(0, 12)}…)\n   ${shown.url}\n   https://github.com/${repo}/releases/latest/download/canvast.html`);

// 6. Close the issues it fixes: a comment saying where the fix is, the waiting label taken off. One that is already closed is left as it is;
// one that cannot be reached is named, and the release stands.
for (const n of fixedIssues) {
  try {
    const issue = JSON.parse(run("gh", ["issue", "view", String(n), "--repo", repo, "--json", "state"]));
    if (issue.state !== "OPEN") continue;
    run("gh", ["issue", "comment", String(n), "--repo", repo, "--body", `Fixed in [${tag}](${shown.url}), out now: the app is at https://github.com/${repo}/releases/latest/download/canvast.html, and the desktop packages follow on the release page.`]);
    run("gh", ["issue", "edit", String(n), "--repo", repo, "--remove-label", FIXED_LABEL], { stdio: ["ignore", "pipe", "ignore"] });
    run("gh", ["issue", "close", String(n), "--repo", repo, "--reason", "completed"]);
    say(`   closed issue #${n}`);
  } catch {
    say(`⚠️ issue #${n} could not be closed: close it by hand.`);
  }
}
