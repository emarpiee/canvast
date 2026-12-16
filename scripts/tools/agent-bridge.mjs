// The canvast tools' link to AI agents (ADR 0205): `canvast-tools mcp`. An AI agent (an MCP client: Claude Desktop, Claude Code, …) starts
// it and talks MCP to it over its standard input and output; canvast (the app, in a browser or the desktop app) connects to it on this
// computer (ws://127.0.0.1:47380) once Settings > AI agents is on and has the pairing code these tools show. A call of the agent goes on to
// the app as `{ id, method, params }` (list, run, batch) and its answer comes back. Nothing else is listened to: only 127.0.0.1, only a
// page (a file:// or the desktop app's, never a website), only with the code. No dependency: Node.js 20 or later.
// Several agents at once: the first one's tools hold the place canvast connects to; those of the others join them there (with the same code)
// and their calls go through it. When the first one leaves, one of the others takes its place.
import { createHash, randomInt, randomUUID } from "node:crypto";
import { createServer, request } from "node:http";
import { open } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, isAbsolute, join } from "node:path";

export const AGENT_PORT = 47380;
const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const PROTOCOL = "2025-06-18";
const WAIT_FOR_APP_MS = 15000;
const ANSWER_MS = 120000;

/** A new pairing code: three groups of four letters and digits (easy to read and type, about 60 bits). */
export function newCode() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const group = () => Array.from({ length: 4 }, () => abc[randomInt(abc.length)]).join("");
  return `${group()}-${group()}-${group()}`;
}

/** Whether a page may connect: a page opened from a file (its origin is "null"), the desktop app's (app:), or no origin; never a website. */
export const pageOrigin = (origin) => origin === undefined || origin === "null" || origin.startsWith("app:") || origin.startsWith("file:");

// ---- WebSocket frames (RFC 6455, text and control frames only) ----
export function encodeFrame(text, opcode = 1) {
  const body = Buffer.from(text, "utf8");
  const n = body.length;
  const head = n < 126 ? Buffer.from([0x80 | opcode, n]) : n < 65536 ? Buffer.from([0x80 | opcode, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x80 | opcode, 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; })()]);
  return Buffer.concat([head, body]);
}

/** Frames read from `buf` (a client's: masked); `rest` is what is not a whole frame yet. */
export function decodeFrames(buf) {
  const frames = [];
  let at = 0;
  for (;;) {
    if (buf.length - at < 2) break;
    const b0 = buf[at], b1 = buf[at + 1];
    let len = b1 & 127, off = at + 2;
    if (len === 126) {
      if (buf.length - off < 2) break;
      len = buf.readUInt16BE(off);
      off += 2;
    } else if (len === 127) {
      if (buf.length - off < 8) break;
      len = Number(buf.readBigUInt64BE(off));
      off += 8;
    }
    const masked = (b1 & 128) !== 0;
    const maskAt = off;
    if (masked) off += 4;
    if (buf.length - off < len) break;
    const data = Buffer.from(buf.subarray(off, off + len));
    if (masked) for (let i = 0; i < len; i++) data[i] ^= buf[maskAt + (i & 3)];
    frames.push({ fin: (b0 & 128) !== 0, opcode: b0 & 15, data });
    at = off + len;
  }
  return { frames, rest: buf.subarray(at) };
}

// ---- MCP: what the agent sees ----
/** The canvas a call works on: any one, open or not. */
const CANVAS = { canvas: { type: "string", description: "the canvas to work on, by its id (read.canvases); the person may have another one open, and stays there. Left out: the one you worked on last, else the one open" } };
export const TOOLS = [
  {
    name: "command_list",
    title: "List canvast's commands",
    description: "Every command of canvast with its id, title, hint, options (name, type, whether required), risk (read, edit, confirm: asks the person first, refused: never for an agent), and whether it can run now and why not. Read this first, then run a command by id.",
    inputSchema: { type: "object", properties: { filter: { type: "string", description: "only commands whose id, title or group contain this" }, brief: { type: "boolean", description: "only id, title, hint and risk: to find a command among many; then its options with filter and its id" } }, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "command_run",
    title: "Run a canvast command",
    description: "Run one command by its id with its options. The answer says whether it was done, what it made or changed, or why not. A risky command (deleting, hidden items, writing files) waits for the person to allow it in canvast.",
    inputSchema: { type: "object", properties: { id: { type: "string", description: "the command's id, from command_list" }, options: { type: "object", description: "its options, as command_list describes them" }, ...CANVAS }, required: ["id"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "command_batch",
    title: "Run several canvast commands",
    description: "Run commands in order; stops at the first that fails unless stop_on_error is false. Each step is an undo step and what ran stays, unless undo or all_or_nothing says otherwise. At most 256 steps. The answer is short: how many ran, what the batch made, changed or removed, and only the steps that failed or read something (by their number); details: true gives every step's answer.",
    inputSchema: { type: "object", properties: { steps: { type: "array", items: { type: "object", properties: { id: { type: "string" }, options: { type: "object" } }, required: ["id"] } }, ...CANVAS, stop_on_error: { type: "boolean" }, later: { type: "boolean", description: "answer at once with a batch id, the steps running on: for long work, so you can look and go on meanwhile" }, batch: { type: "string", description: "in place of steps: how far the batch with this id is (done, of, failed), and its whole answer once it is done" }, stop: { type: "boolean", description: "with batch: stop it after the step it is at" }, undo: { type: "string", enum: ["one"], description: "one: all the steps are one undo step" }, all_or_nothing: { type: "boolean", description: "true: when a step fails, what the others did on the canvas is taken back (one undo step too)" }, details: { type: "boolean", description: "every step's answer, not only the failed ones and those that read something" } }, additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  },
];

/**
 * One tool per group of canvast's commands (Library, Text, Canvas, …), as the agent's tool list shows them: readable at a glance, each
 * marked from its commands' risks (read only when all only read; destructive when one asks the person first). A command an agent may
 * never run is left out. Each runs one of its group's commands by id, as command_run does.
 */
export function groupTools(rows) {
  const groups = new Map();
  for (const c of rows ?? []) {
    if (!c || typeof c.id !== "string" || c.risk === "refused") continue;
    const g = typeof c.group === "string" && c.group ? c.group : "Other";
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(c);
  }
  return [...groups].map(([group, cs]) => ({
    name: `canvast_${group.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "other"}`,
    title: `canvast: ${group}`,
    description: `${group} in canvast: ${cs.length === 1 ? "one command" : `${cs.length} commands`}, run by id with its options (command_list describes them). ${cs.slice(0, 40).map((c) => `${c.id} (${c.title})`).join("; ")}${cs.length > 40 ? "; …" : ""}`.slice(0, 4000),
    inputSchema: { type: "object", properties: { command: { type: "string", enum: cs.map((c) => c.id), description: "which command" }, options: { type: "object", description: "its options" }, ...CANVAS }, required: ["command"], additionalProperties: false },
    annotations: { title: `canvast: ${group}`, readOnlyHint: cs.every((c) => c.risk === "read"), destructiveHint: cs.some((c) => c.risk === "confirm"), idempotentHint: false, openWorldHint: false },
  }));
}

/** An answer's pictures (read.image's, a batch's too) as MCP image content, and the answer without them. */
export function picturesOf(value) {
  const images = [];
  const take = (r) => {
    const p = r?.value?.image;
    if (typeof p?.data !== "string" || typeof p.mimeType !== "string") return r;
    images.push({ type: "image", data: p.data, mimeType: p.mimeType });
    return { ...r, value: { ...r.value, image: `picture ${images.length} of this answer` } };
  };
  const rest = take(value);
  return { rest: Array.isArray(rest?.results) ? { ...rest, results: rest.results.map(take) } : rest, images };
}

const PICTURE_BYTES = 20 * 1024 * 1024;
/** Whether bytes are a picture canvast places (PNG, JPEG, WebP, GIF), by how they start. */
const isPicture = (b) => b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) || b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) || b.subarray(0, 4).toString("latin1") === "GIF8" || (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP");
/**
 * `picture.insert` with the path of a picture: its bytes in place of the path (the app cannot open a file by its path, and an agent cannot
 * write a large picture out). Only a picture is ever read whole and handed on; canvast asks the person before it uses it.
 */
export async function withFile(id, options) {
  if (id !== "picture.insert" || typeof options?.path !== "string") return options;
  const { path, ...rest } = options, full = path.startsWith("~/") ? join(homedir(), path.slice(2)) : path;
  if (!isAbsolute(full)) throw new Error(`path is a file's whole path, from the top of the disk: "${path}" is not.`);
  let file;
  try {
    file = await open(full, "r");
  } catch (e) {
    throw new Error(e.code === "ENOENT" ? `There is no file "${path}".` : `"${path}" cannot be opened (${e.code ?? "unknown"}).`);
  }
  try {
    const at = await file.stat();
    if (!at.isFile()) throw new Error(`"${path}" is not a file.`);
    if (at.size > PICTURE_BYTES) throw new Error(`"${path}" is ${Math.ceil(at.size / 1048576)} MB: at most 20.`);
    const head = Buffer.alloc(12);
    await file.read(head, 0, 12, 0);
    if (!isPicture(head)) throw new Error(`"${path}" is not a PNG, JPEG, WebP or GIF (an SVG: svg.insert).`);
    return { name: basename(full).replace(/\.[^.]+$/, ""), ...rest, data: (await file.readFile()).toString("base64") };
  } finally {
    await file.close();
  }
}

/** The answer to one MCP request (null for a notification). `app(method, params)` asks canvast. `session` keeps what the agent said of
 *  itself at `initialize` (its name, as its program gives it): canvast shows it beside each action it does. */
export async function handleMcp(msg, app, version = "0", session = {}) {
  const { id, method, params } = msg ?? {};
  const reply = (result) => (id === undefined ? null : { jsonrpc: "2.0", id, result });
  const fail = (code, message) => (id === undefined ? null : { jsonrpc: "2.0", id, error: { code, message } });
  if (typeof method !== "string") return fail(-32600, "Not a request.");
  if (method === "initialize") {
    const info = params?.clientInfo;
    const name = typeof info?.title === "string" && info.title.trim() ? info.title : typeof info?.name === "string" ? info.name : "";
    if (name.trim()) session.agent = name.trim().slice(0, 60);
  }
  // (`pictures`: these tools hand a picture over as one; older ones would pour it out as text, so canvast gives them none)
  // (`session`: which connection it is, the same after canvast was closed and opened: two agents of one program are two)
  const who = { ...(session.agent ? { agent: session.agent } : {}), ...(session.id ? { session: session.id } : {}), pictures: true };
  if (method === "initialize") return reply({ protocolVersion: typeof params?.protocolVersion === "string" ? params.protocolVersion : PROTOCOL, capabilities: { tools: { listChanged: true } }, serverInfo: { name: "canvast", title: "canvast", version }, instructions: "canvast is an endless canvas and a library of files. Call command_list first: every action of canvast is a command with an id. Risky commands wait for the person to allow them in canvast." });
  if (method === "ping") return reply({});
  if (method.startsWith("notifications/")) return null;
  // (canvast 1.4.111 to 1.4.113 sent the list as an object of its rows)
  const commands = async (filter, brief = false) => Object.values((await app("list", { filter, ...(brief ? { brief } : {}), ...who })) ?? []);
  // (while canvast is connected: its command groups too; the list is sent again when it connects, `notifications/tools/list_changed`)
  if (method === "tools/list") {
    session.groups = session.connected?.() ? groupTools(await commands("").catch(() => [])) : [];
    return reply({ tools: [...TOOLS, ...session.groups] });
  }
  if (method !== "tools/call") return fail(-32601, `No method ${method}.`);
  const name = params?.name;
  const args = params?.arguments ?? {};
  const tool = [...TOOLS, ...(session.groups ?? [])].find((t) => t.name === name);
  if (!tool) return fail(-32602, `No tool ${String(name)}: ${[...TOOLS, ...(session.groups ?? [])].map((t) => t.name).join(", ")}.`);
  const known = Object.keys(tool.inputSchema.properties);
  const extra = Object.keys(args).filter((k) => !known.includes(k));
  if (extra.length) return fail(-32602, `${name} takes no ${extra.join(", ")}.`);
  if (args.canvas !== undefined && typeof args.canvas !== "string") return fail(-32602, "canvas is the id of a canvas (read.canvases).");
  const on = { ...who, ...(args.canvas ? { canvas: args.canvas } : {}) };
  const text = (value, isError = false) => {
    const { rest, images } = picturesOf(value);
    return reply({ content: [{ type: "text", text: typeof rest === "string" ? rest : JSON.stringify(rest, null, 1) }, ...images], isError });
  };
  try {
    if (!TOOLS.includes(tool)) {
      const ids = tool.inputSchema.properties.command.enum;
      if (!ids.includes(args.command)) return text(`${name} runs one of: ${ids.join(", ")}.`, true);
      const r = await app("run", { id: args.command, options: await withFile(args.command, args.options ?? {}), ...on });
      return text(r, !r?.ok);
    }
    if (name === "command_list") return text(await commands(typeof args.filter === "string" ? args.filter : "", args.brief === true));
    if (name === "command_run") {
      if (typeof args.id !== "string") return text("command_run needs id.", true);
      const r = await app("run", { id: args.id, options: await withFile(args.id, args.options ?? {}), ...on });
      return text(r, !r?.ok);
    }
    if (typeof args.batch === "string") { const r = await app("batch", { of: args.batch, ...(args.stop === true ? { stop: true } : {}), ...on }); return text(r, r?.ok === false); }
    if (!Array.isArray(args.steps)) return text("command_batch needs steps.", true);
    const steps = [];
    for (const s of args.steps) steps.push(s?.options?.path === undefined ? s : { ...s, options: await withFile(s.id, s.options) });
    const r = await app("batch", { steps, stopOnError: args.stop_on_error !== false, details: args.details === true, ...(args.undo === "one" ? { undo: "one" } : {}), ...(args.all_or_nothing === true ? { allOrNothing: true } : {}), ...(args.later === true ? { later: true } : {}), ...on });
    return text(r, !r?.ok);
  } catch (e) {
    return text(e.message, true);
  }
}

/**
 * Start the link: the WebSocket server canvast connects to, and the MCP server on `input`/`output` (the agent's). `log` goes to the
 * standard error (the agent's log), never to the output, which is the protocol's. Resolves with `close()`. `share`: when another agent's
 * tools have the place already, join them.
 */
export function startBridge({ code, port = AGENT_PORT, input = process.stdin, output = process.stdout, log = (s) => process.stderr.write(`${s}\n`), version = "0", waitMs = WAIT_FOR_APP_MS, share = false, retryMs = 3000 }) {
  const session = { id: randomUUID(), connected: () => !!page || there }; // (the agent's name, from its initialize; whether canvast is connected, for the tool list)
  let page = null; // { send(obj), close() }
  let there = false; // (joined to another agent's tools: whether canvast is connected to them)
  let host = null; // (their end of it: { send(obj), close() })
  let closed = false;
  const guests = new Set(); // (the other agents' tools joined to these)
  const told = () => output.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/tools/list_changed" })}\n`);
  const here = () => {
    for (const w of pageWaiters) w();
    pageWaiters.clear();
  };
  const lost = (why) => {
    for (const [, w] of waiting) w.reject(new Error(why));
    waiting.clear();
  };
  const answered = (m) => {
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    if (m.error !== undefined) w.reject(new Error(String(m.error)));
    else w.resolve(m.result);
  };
  /** What comes over `socket`, a JSON message a line. */
  const lines = (socket, head, each) => {
    let pending = Buffer.alloc(0);
    const take = (chunk) => {
      pending = Buffer.concat([pending, chunk]);
      if (pending.length > 64 * 1024 * 1024) return socket.destroy();
      let nl;
      while ((nl = pending.indexOf(10)) >= 0) {
        const line = pending.subarray(0, nl).toString("utf8");
        pending = pending.subarray(nl + 1);
        let m;
        try {
          m = JSON.parse(line);
        } catch {
          continue;
        }
        each(m);
      }
    };
    if (head?.length) take(head);
    socket.on("data", take);
    socket.on("error", () => undefined);
  };
  const waiting = new Map();
  let next = 1;
  const pageWaiters = new Set();
  const server = createServer((_req, res) => {
    res.writeHead(426, { "content-type": "text/plain" }).end("canvast tools: only canvast connects here.\n");
  });
  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    // another agent's tools (a page always says where it is from: never a page)
    if (url.pathname === "/agent" && req.headers.upgrade === "canvast-agent") {
      if (url.searchParams.get("code") !== code || req.headers.origin !== undefined) return void socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: canvast-agent\r\nConnection: Upgrade\r\n\r\n");
      const guest = { send: (obj) => void (socket.destroyed || socket.write(`${JSON.stringify(obj)}\n`)), close: () => socket.destroy() };
      guests.add(guest);
      guest.send({ canvast: !!page });
      lines(socket, head, (m) => void app(String(m.method), m.params).then((result) => guest.send({ id: m.id, result }), (e) => guest.send({ id: m.id, error: e.message })));
      socket.on("end", () => socket.destroy());
      socket.on("close", () => guests.delete(guest));
      return log("canvast tools: another agent joined.");
    }
    const key = req.headers["sec-websocket-key"];
    if (url.pathname !== "/canvast" || url.searchParams.get("code") !== code || !pageOrigin(req.headers.origin) || typeof key !== "string") {
      socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      return log("canvast tools: a connection without the pairing code, or not from canvast, was refused.");
    }
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash("sha1").update(key + GUID).digest("base64")}\r\n\r\n`);
    page?.close();
    let buf = Buffer.alloc(0);
    let parts = [];
    const me = {
      send: (obj) => socket.write(encodeFrame(JSON.stringify(obj))),
      close: () => socket.destroy(),
    };
    page = me;
    log("canvast tools: canvast is connected.");
    told(); // (its command groups are tools now)
    for (const g of guests) g.send({ canvast: true });
    here();
    socket.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (buf.length > 64 * 1024 * 1024) return socket.destroy(); // (an answer is never this big)
      const { frames, rest } = decodeFrames(buf);
      buf = Buffer.from(rest);
      for (const f of frames) {
        if (f.opcode === 8) return socket.end(encodeFrame("", 8));
        if (f.opcode === 9) socket.write(encodeFrame(f.data.toString("utf8"), 10));
        if (f.opcode !== 1 && f.opcode !== 0) continue;
        parts.push(f.data);
        if (!f.fin) continue;
        const text = Buffer.concat(parts).toString("utf8");
        parts = [];
        let m;
        try {
          m = JSON.parse(text);
        } catch {
          continue;
        }
        answered(m);
      }
    });
    socket.on("close", () => {
      if (page === me) {
        page = null;
        log("canvast tools: canvast disconnected.");
        for (const g of guests) g.send({ canvast: false });
        lost("canvast closed the link before it answered.");
      }
    });
    socket.on("end", () => socket.destroy()); // (the page went away without a close frame: free the link at once)
    socket.on("error", () => undefined);
  });
  const app = async (method, params) => {
    if (!page && !host) {
      await new Promise((ok, no) => {
        const t = setTimeout(() => (pageWaiters.delete(go), no(new Error(`canvast is not connected. Open canvast, then Settings > AI agents: turn on "Let AI agents use canvast" and type the pairing code ${code}.`))), waitMs);
        const go = () => (clearTimeout(t), ok());
        pageWaiters.add(go);
      });
    }
    const id = next++;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => (waiting.delete(id), reject(new Error("canvast did not answer in time (a dialog may be waiting for the person)."))), ANSWER_MS);
      waiting.set(id, { resolve: (v) => (clearTimeout(t), resolve(v)), reject: (e) => (clearTimeout(t), reject(e)) });
      (page ?? host).send({ id, method, params });
    });
  };
  // MCP over the standard input and output: one JSON message a line
  let pending = "";
  const write = (obj) => obj && output.write(`${JSON.stringify(obj)}\n`);
  input?.setEncoding?.("utf8");
  input?.on("data", (chunk) => {
    pending += chunk;
    let nl;
    while ((nl = pending.indexOf("\n")) >= 0) {
      const line = pending.slice(0, nl).trim();
      pending = pending.slice(nl + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        write({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Not JSON." } });
        continue;
      }
      // (whatever goes wrong with one request is its answer: the connection stays)
      void handleMcp(msg, app, version, session).catch((e) => ({ jsonrpc: "2.0", id: msg?.id ?? null, error: { code: -32603, message: String(e?.message ?? e) } })).then(write);
    }
  });
  // The place canvast connects to; taken by another agent's tools: theirs, joined.
  const take = () => new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => (server.off("error", reject), resolve()));
  });
  const join = () => new Promise((resolve, reject) => {
    const r = request({ host: "127.0.0.1", port, path: `/agent?code=${encodeURIComponent(code)}`, headers: { connection: "Upgrade", upgrade: "canvast-agent" } });
    r.on("upgrade", (_res, socket, head) => {
      const me = { send: (obj) => void socket.write(`${JSON.stringify(obj)}\n`), close: () => socket.destroy() };
      host = me;
      lines(socket, head, (m) => {
        if (typeof m.canvast !== "boolean") return answered(m);
        if (there === m.canvast) return;
        there = m.canvast;
        if (there) told();
      });
      socket.on("end", () => socket.destroy());
      socket.on("close", () => {
        host = null;
        there = false;
        lost("the AI agent canvast was connected through has left: try again.");
        if (!closed) setTimeout(() => void settle().catch((x) => log(x.message)), Math.random() * 300);
      });
      log("canvast tools: joined the tools of another AI agent.");
      here();
      resolve();
    });
    r.on("response", (res) => (res.resume(), reject(new Error(`port ${port} is in use: is another canvast-tools mcp running?`))));
    r.on("error", reject);
    r.end();
  });
  const settle = async () => {
    if (closed) return;
    try {
      await take();
    } catch (e) {
      if (e.code !== "EADDRINUSE" || !share || port === 0) throw e.code === "EADDRINUSE" ? new Error(`port ${port} is in use: is another canvast-tools mcp running?`) : e;
      // (tools of an older version, or just leaving: tried again)
      await join().catch((why) => (log(`canvast tools: ${why.message}`), void setTimeout(() => void settle().catch((x) => log(x.message)), retryMs).unref?.()));
    }
  };
  return settle().then(() => ({
    close: () => {
      closed = true;
      page?.close();
      host?.close();
      for (const g of guests) g.close();
      server.close();
    },
    port: server.address()?.port ?? port,
    app,
  }));
}
