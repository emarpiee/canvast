// Reads what `bench-vectors.mjs` (PROF=, TRACE=) recorded, to find what takes a frame's time. The minified names are placed in the build
// that was measured (CANVAST_BUILD_DIR, else dist/), so measure and read the same build.
//   node scripts/bench-profile.mjs <x.cpuprofile> [rows]        the functions taking the most time: their own, and with what they call
//   node scripts/bench-profile.mjs <x.cpuprofile> --fn <name>   one function: its hottest lines, what it calls and who calls it
//   node scripts/bench-profile.mjs <x.trace.json>               time per thread and event (main, compositor, GPU, raster)
//   node scripts/bench-profile.mjs --at <line:col> …            the built code at a place a profile names
import { readFileSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const built = () => readFileSync(join(process.env.CANVAST_BUILD_DIR ?? "dist", "canvast.html"), "utf8").split("\n");
let lines = null;
const code = (l, c) => ((lines ??= built())[l] ?? "").slice(Math.max(0, c - 10), c + 60).replace(/\s+/g, " ");
const key = (n) => `${n.callFrame.functionName || "(anon)"}:${n.callFrame.lineNumber}:${n.callFrame.columnNumber}`;

if (args[0] === "--at") {
  for (const a of args.slice(1)) { const [l, c] = a.split(":").map(Number); console.log(a, "|", code(l, c)); }
} else if (!args[0]) {
  console.log("node scripts/bench-profile.mjs <x.cpuprofile | x.trace.json> [rows | --fn <name>] | --at <line:col> …");
  process.exit(1);
} else if (args[0].endsWith(".trace.json")) {
  const t = JSON.parse(readFileSync(args[0], "utf8"));
  const ev = t.traceEvents ?? t;
  const threads = new Map();
  for (const e of ev) if (e.name === "thread_name") threads.set(`${e.pid}:${e.tid}`, e.args.name);
  const by = new Map();
  for (const e of ev) if (e.ph === "X" && e.dur) {
    const th = threads.get(`${e.pid}:${e.tid}`) ?? "?";
    if (!/CrGpuMain|VizCompositor|CrRendererMain|Compositor|Raster/i.test(th)) continue;
    const k = `${th} | ${e.name}`;
    by.set(k, (by.get(k) ?? 0) + e.dur / 1000);
  }
  for (const [k, ms] of [...by].sort((a, b) => b[1] - a[1]).slice(0, Number(args[1] ?? 18))) console.log(Math.round(ms).toString().padStart(7), "ms ", k);
} else {
  const p = JSON.parse(readFileSync(args[0], "utf8"));
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  const dt = new Map();
  p.samples.forEach((s, i) => dt.set(s, (dt.get(s) ?? 0) + (p.timeDeltas[i] ?? 0)));
  const total = [...dt.values()].reduce((a, b) => a + b, 0);
  if (args[1] === "--fn") {
    const fn = args[2];
    const ticks = new Map(), kids = new Map(), callers = new Map(), parent = new Map();
    for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n);
    for (const n of p.nodes) if (n.callFrame.functionName === fn) {
      for (const t of n.positionTicks ?? []) ticks.set(t.line, (ticks.get(t.line) ?? 0) + t.ticks);
      for (const c of n.children ?? []) { const k = key(byId.get(c)); kids.set(k, (kids.get(k) ?? 0) + (dt.get(c) ?? 0)); }
      const q = parent.get(n.id);
      if (q) callers.set(key(q), (callers.get(key(q)) ?? 0) + (dt.get(n.id) ?? 0));
    }
    const ms = (m) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${(v / 1000).toFixed(1)} ms ${k}`);
    console.log("hottest lines (ticks):", [...ticks].sort((a, b) => b[1] - a[1]).slice(0, 5));
    console.log("what it calls (own time):\n  " + ms(kids).join("\n  "));
    console.log("who calls it (its own time):\n  " + ms(callers).join("\n  "));
  } else {
    const self = new Map(), incl = new Map();
    const sub = (n) => { let t = dt.get(n.id) ?? 0; for (const c of n.children ?? []) t += sub(byId.get(c)); n.t = t; return t; };
    sub(p.nodes[0]);
    const walk = (n, stack) => {
      const k = key(n);
      self.set(k, (self.get(k) ?? 0) + (dt.get(n.id) ?? 0));
      if (!stack.has(k)) incl.set(k, (incl.get(k) ?? 0) + n.t);
      const next = new Set(stack).add(k);
      for (const c of n.children ?? []) walk(byId.get(c), next);
    };
    walk(p.nodes[0], new Set());
    const rows = Number(args[1] ?? 18);
    const show = (m, label) => {
      console.log(`-- ${label} (of ${(total / 1000).toFixed(0)} ms)`);
      for (const [k, v] of [...m].sort((a, b) => b[1] - a[1]).slice(0, rows)) { const [, l, c] = k.split(":").map(Number); console.log(`${(100 * v / total).toFixed(1).padStart(5)}%  ${k}  ${l > 0 ? code(l, c) : ""}`); }
    };
    show(self, "own time");
    show(incl, "with what it calls");
  }
}
