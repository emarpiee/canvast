import { X509Certificate } from "node:crypto";
import { request } from "node:https";
import { afterEach, describe, expect, it } from "vitest";
import { certReadable, makeSelfCert } from "../../desktop/self-cert";
import type { ShareCall, ShareDevice, ShareServer } from "../../desktop/share-server";
import { guestPage, pathAllowed, startShare } from "../../desktop/share-server";

const cert = makeSelfCert();

describe("self-signed certificate", () => {
  it("is a valid X.509 certificate signed by its own key, with the fingerprint browsers show", () => {
    const x = new X509Certificate(cert.cert);
    expect(x.verify(x.publicKey)).toBe(true);
    expect(x.subject).toBe("CN=canvast");
    expect(x.subjectAltName).toContain("DNS:localhost");
    expect(cert.fingerprint).toBe(x.fingerprint256);
    expect(new Date(x.validTo).getTime()).toBeGreaterThan(Date.now() + 9 * 365 * 86_400_000);
  });
});

describe("self-signed certificates, many of them", () => {
  it("every one is valid DER: a random serial number never starts with a zero byte (it failed about one in 256)", () => {
    for (let i = 0; i < 300; i++) expect(() => new X509Certificate(makeSelfCert().cert)).not.toThrow();
    // (one kept from before, that cannot be read, is made again)
    expect(certReadable({ cert: "-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----" })).toBe(false);
    expect(certReadable(cert)).toBe(true);
  });
});

describe("the page a guest gets", () => {
  it("is the app with its policy opened to this host only, and marked as a guest's", () => {
    const page = guestPage(`<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'"></head></html>`)!;
    expect(page).toContain("connect-src 'self'");
    expect(page).not.toContain("connect-src 'none'");
    expect(page).toContain('<meta name="canvast-guest" content="1">');
    expect(guestPage("<html><head></head></html>"), "a page whose policy is not the expected one is not served").toBeNull();
  });
});

describe("paths a guest may read", () => {
  it("never deleted files or temporary ones; hidden items only when shared", () => {
    expect(pathAllowed("library/a.png", false)).toBe(true);
    expect(pathAllowed(".trash/library/a.png", true)).toBe(false);
    expect(pathAllowed("library/.tmp-1234", true)).toBe(false);
    for (const p of [".hidden/x", ".hidden", ".canvast/hidden.json", ".canvast/hidden (1).json", ".canvast/keys/hidden.json"]) {
      expect(pathAllowed(p, false), p).toBe(false);
      expect(pathAllowed(p, true), p).toBe(true);
    }
    expect(pathAllowed(".canvast/workspace.json", false)).toBe(true);
    expect(pathAllowed(42, true)).toBe(false);
  });
});

let server: ShareServer | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

const send = (port: number, method: string, path: string, body?: unknown, token?: string): Promise<{ status: number; type: string; bytes: Buffer }> =>
  new Promise((ok, fail) => {
    const req = request({ host: "127.0.0.1", servername: "localhost", port, method, path, ca: cert.cert, headers: token ? { authorization: `Bearer ${token}` } : {} }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (b: Buffer) => parts.push(b));
      res.on("end", () => ok({ status: res.statusCode ?? 0, type: String(res.headers["content-type"]), bytes: Buffer.concat(parts) }));
    });
    req.on("error", fail);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
const jsonOf = (r: { bytes: Buffer }): Record<string, unknown> => JSON.parse(r.bytes.toString("utf8")) as Record<string, unknown>;

describe("sharing server", () => {
  it("pairs with the code and the host's yes, answers reads only, and keeps hidden items out unless shared", async () => {
    let shareHidden = false;
    let allow = true;
    let saved: ShareDevice[] = [];
    const asked: string[] = [];
    const calls = new Map<string, ShareCall>([
      ["canvast:read", async (p) => new Uint8Array(Buffer.from(`bytes of ${String(p)}`))],
      ["canvast:exists", async () => true],
      ["canvast:workspace", async () => ({ path: "/home/someone/Art", name: "Art" })],
      [
        "canvast:lib",
        async (op, ...a) => {
          if (op === "entries") return JSON.stringify([{ hash: "a", name: "plain.png" }, { hash: "b", name: "secret.png", hidden: true }]);
          if (op === "meta" && a[0] === "assetFolders") return [{ id: "f1", name: "Shown", parentId: null }, { id: "f2", name: "Private", parentId: null, hidden: true }, { id: "f3", name: "Inside", parentId: "f2" }];
          return null;
        },
      ],
    ]);
    server = await startShare({ cert, host: "127.0.0.1", calls, hidden: () => shareHidden, ask: async (d) => (asked.push(d.name), allow), devices: { load: () => saved, save: (l) => void (saved = l) } });
    const port = server.port;
    expect(server.code).toMatch(/^\d{6}$/);
    expect(jsonOf(await send(port, "GET", "/hello"))).toEqual({ app: "canvast", fingerprint: cert.fingerprint });
    expect((await send(port, "POST", "/call", { ch: "canvast:read", args: ["library/a.png"] })).status).toBe(401);
    // Pairing: the code, then the host's yes.
    expect((await send(port, "POST", "/pair", { code: "000000" === server.code ? "111111" : "000000", name: "Laptop" })).status).toBe(403);
    allow = false;
    expect((await send(port, "POST", "/pair", { code: server.code, name: "Laptop" })).status).toBe(403);
    allow = true;
    const paired = jsonOf(await send(port, "POST", "/pair", { code: server.code, name: "Laptop" }));
    expect(asked).toEqual(["Laptop", "Laptop"]);
    const token = String(paired["token"]);
    expect(saved).toHaveLength(1);
    expect(JSON.stringify(saved)).not.toContain(token); // (only its hash is kept)
    // Reads, as bytes.
    const r = await send(port, "POST", "/call", { ch: "canvast:read", args: ["library/a.png"] }, token);
    expect(r.status).toBe(200);
    expect(r.type).toBe("application/octet-stream");
    expect(r.bytes.toString()).toBe("bytes of library/a.png");
    expect(jsonOf(await send(port, "POST", "/call", { ch: "canvast:workspace", args: [] }, token))).toEqual({ v: { path: "", name: "Art" } });
    // No writes, no deleted files, no hidden items unless shared.
    expect((await send(port, "POST", "/call", { ch: "canvast:write", args: ["library/a.png", []] }, token)).status).toBe(403);
    expect((await send(port, "POST", "/call", { ch: "canvast:lib", args: ["apply", []] }, token)).status).toBe(403);
    expect((await send(port, "POST", "/call", { ch: "canvast:read", args: [".trash/library/a.png"] }, token)).status).toBe(403);
    expect((await send(port, "POST", "/call", { ch: "canvast:read", args: [".canvast/hidden.json"] }, token)).status).toBe(403);
    expect((await send(port, "POST", "/call", { ch: "canvast:read", args: [".hidden/abc"] }, token)).status).toBe(403);
    shareHidden = true;
    expect((await send(port, "POST", "/call", { ch: "canvast:read", args: [".hidden/abc"] }, token)).status).toBe(200);
    // The library never tells a hidden item's details, shared or not (a guest opens the encrypted index itself).
    const entries = JSON.parse(String(jsonOf(await send(port, "POST", "/call", { ch: "canvast:lib", args: ["entries", "all"] }, token))["v"])) as Array<{ name: string }>;
    expect(entries.map((e) => e.name)).toEqual(["plain.png"]);
    expect((await send(port, "POST", "/call", { ch: "canvast:lib", args: ["counts", true] }, token)).status).toBe(403);
    expect((await send(port, "POST", "/call", { ch: "canvast:lib", args: ["query", { hidden: true }] }, token)).status).toBe(403);
    const folders = jsonOf(await send(port, "POST", "/call", { ch: "canvast:lib", args: ["meta", "assetFolders"] }, token))["v"] as Array<{ name: string }>;
    expect(folders.map((f) => f.name)).toEqual(["Shown"]);
    // Removed: its token stops at once.
    server.remove(String(paired["id"]));
    expect((await send(port, "POST", "/call", { ch: "canvast:read", args: ["library/a.png"] }, token)).status).toBe(401);
  });

  it("stops taking codes after five wrong ones", async () => {
    server = await startShare({ cert, host: "127.0.0.1", calls: new Map(), hidden: () => false, ask: async () => true, devices: { load: () => [], save: () => {} } });
    const wrong = server.code === "123456" ? "654321" : "123456";
    for (let i = 0; i < 5; i++) expect((await send(server.port, "POST", "/pair", { code: wrong })).status).toBe(403);
    expect((await send(server.port, "POST", "/pair", { code: server.code })).status).toBe(429);
  });
});

describe("finding hosts", () => {
  it("a host that shares answers a guest's question with its name, port and fingerprint; stopped, it is silent", async () => {
    const { answerFinds, findHosts } = await import("../../desktop/share-find");
    const port = 47_000 + Math.floor(Math.random() * 900);
    const stop = answerFinds(() => ({ name: "Studio · Art", port: 4433, fingerprint: "AA:BB" }), port);
    await new Promise((r) => setTimeout(r, 100));
    const found = await findHosts(400, port, "127.0.0.1");
    expect(found).toEqual([{ name: "Studio · Art", address: "127.0.0.1", port: 4433, fingerprint: "AA:BB" }]);
    stop();
    expect(await findHosts(300, port, "127.0.0.1")).toEqual([]);
  });
});

describe("a typed host address", () => {
  it("takes what Settings > Sharing shows, with or without https://, and refuses anything else", async () => {
    const { parseAddress } = await import("../../desktop/share-find");
    expect(parseAddress("192.168.1.5:47000")).toEqual({ address: "192.168.1.5", port: 47000 });
    expect(parseAddress("https://192.168.1.5:47000/")).toEqual({ address: "192.168.1.5", port: 47000 });
    expect(parseAddress("192.168.1.5")).toBeNull();
    expect(parseAddress("192.168.1.5:99999")).toBeNull();
    expect(parseAddress("evil.com:1/../x")).toBeNull();
  });
});

describe("the folder for file managers (WebDAV)", () => {
  it("lists folders and files, reads a range, needs its password and refuses every change", async () => {
    const files: Record<string, Uint8Array> = { "Refs/hand.png": new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), "top.txt": new TextEncoder().encode("hello") };
    const reads: Array<[number, number]> = [];
    server = await startShare({
      cert,
      host: "127.0.0.1",
      calls: new Map(),
      hidden: () => false,
      ask: async () => true,
      devices: { load: () => [], save: () => {} },
      dav: {
        Library: {
          list: async () => Object.entries(files).map(([path, b]) => ({ path, size: b.length, at: 1_700_000_000_000 })),
          read: async (p, from, to) => (reads.push([from, to]), files[p]!.slice(from, to)),
        },
      },
    });
    const dav = (method: string, path: string, headers: Record<string, string> = {}, pw: string | null = server!.davPassword): Promise<{ status: number; text: string; headers: Record<string, unknown> }> =>
      new Promise((ok, fail) => {
        const req = request({ host: "127.0.0.1", servername: "localhost", port: server!.port, method, path, ca: cert.cert, headers: { ...headers, ...(pw !== null ? { authorization: `Basic ${Buffer.from(`me:${pw}`).toString("base64")}` } : {}) } }, (res) => {
          const parts: Buffer[] = [];
          res.on("data", (b: Buffer) => parts.push(b));
          res.on("end", () => ok({ status: res.statusCode ?? 0, text: Buffer.concat(parts).toString("latin1"), headers: res.headers }));
        });
        req.on("error", fail);
        req.end();
      });
    expect((await dav("PROPFIND", "/dav/", { depth: "1" }, null)).status).toBe(401);
    expect((await dav("PROPFIND", "/dav/", { depth: "1" }, "wrong")).status).toBe(401);
    const top = await dav("PROPFIND", "/dav/", { depth: "1" });
    expect(top.status).toBe(207);
    expect(top.text).toContain("<d:href>/dav/Library/</d:href>");
    const lib = await dav("PROPFIND", "/dav/Library/", { depth: "1" });
    expect(lib.text).toContain("<d:href>/dav/Library/Refs/</d:href>");
    expect(lib.text).toContain("<d:href>/dav/Library/top.txt</d:href>");
    expect(lib.text).toContain("<d:getcontentlength>5</d:getcontentlength>");
    expect(lib.text).not.toContain("hand.png"); // (one level at a time)
    const part = await dav("GET", "/dav/Library/Refs/hand.png", { range: "bytes=2-4" });
    expect(part.status).toBe(206);
    expect([...Buffer.from(part.text, "latin1")]).toEqual([3, 4, 5]);
    expect(part.headers["content-range"]).toBe("bytes 2-4/10");
    expect(reads.at(-1)).toEqual([2, 5]); // (only that part is read)
    for (const m of ["PUT", "DELETE", "MKCOL", "MOVE", "COPY", "PROPPATCH", "LOCK"]) expect((await dav(m, "/dav/Library/top.txt")).status, m).toBe(403);
    expect((await dav("GET", "/dav/Library/../../etc/passwd")).status).not.toBe(200);
    expect((await dav("GET", "/dav/Hidden/x")).status).toBe(404);
  });
});

describe("many requests at once", () => {
  it("wait their turn instead of being refused", async () => {
    let now = 0;
    let most = 0;
    let saved: ShareDevice[] = [];
    server = await startShare({
      cert,
      host: "127.0.0.1",
      perDevice: 1,
      calls: new Map<string, ShareCall>([["canvast:exists", async () => (now++, (most = Math.max(most, now)), await new Promise((r) => setTimeout(r, 50)), now--, true)]]),
      hidden: () => false,
      ask: async () => true,
      devices: { load: () => saved, save: (l) => void (saved = l) },
    });
    const token = String(jsonOf(await send(server.port, "POST", "/pair", { code: server.code, name: "x" }))["token"]);
    const all = await Promise.all([1, 2, 3].map(() => send(server!.port, "POST", "/call", { ch: "canvast:exists", args: ["library/a.png"] }, token)));
    expect(all.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(most, "one at a time").toBe(1);
  });
});

describe("a kept code and password", () => {
  it("are the ones the server takes, across starts", async () => {
    for (let i = 0; i < 2; i++) {
      server = await startShare({ cert, host: "127.0.0.1", code: "424242", davPassword: "my-own-password", calls: new Map(), hidden: () => false, ask: async () => true, devices: { load: () => [], save: () => {} } });
      expect([server.code, server.davPassword]).toEqual(["424242", "my-own-password"]);
      await server.close();
      server = null;
    }
  });
});

describe("the sharing log", () => {
  it("says wrong codes, allowed devices, and the folder's apps with what they opened", async () => {
    const events: string[] = [];
    server = await startShare({
      cert,
      host: "127.0.0.1",
      calls: new Map(),
      hidden: () => false,
      ask: async () => true,
      devices: { load: () => [], save: () => {} },
      log: (e) => events.push(`${e.what} | ${e.who} | ${e.address}`),
      dav: { Library: { list: async () => [{ path: "a.txt", size: 2 }], read: async () => new Uint8Array([1, 2]) }, Hidden: { hidden: true, list: async () => [{ path: "deep/secret name.png", size: 2 }], read: async () => new Uint8Array([1, 2]) } },
    });
    await send(server.port, "POST", "/pair", { code: server.code === "000000" ? "111111" : "000000", name: "Phone" });
    await send(server.port, "POST", "/pair", { code: server.code, name: "Phone" });
    const davGet = (pw: string, path = "/dav/Library/a.txt"): Promise<number> =>
      new Promise((ok, fail) => {
        const r = request({ host: "127.0.0.1", servername: "localhost", port: server!.port, path, ca: cert.cert, headers: { "user-agent": "Xplore/4.40", authorization: `Basic ${Buffer.from(`me:${pw}`).toString("base64")}` } }, (res) => (res.resume(), res.on("end", () => ok(res.statusCode ?? 0))));
        r.on("error", fail);
        r.end();
      });
    expect(await davGet("nope")).toBe(401);
    expect(await davGet(server.davPassword)).toBe(200);
    expect(events).toEqual(["Wrong code | Phone | 127.0.0.1", "Allowed | Phone | 127.0.0.1", "Folder: not signed in: user name “me” is no device's login, and the password is not the shared one | Xplore | 127.0.0.1", "Folder: signed in (Xplore) | Shared password | 127.0.0.1", "Folder: opened Library/a.txt | Shared password | 127.0.0.1"]);
    expect(server.davClients()).toMatchObject([{ who: "Shared password", app: "Xplore", address: "127.0.0.1", opened: 1 }]);
    // a hidden item opened: said, never its name
    expect(await davGet(server.davPassword, "/dav/Hidden/deep/secret%20name.png")).toBe(200);
    expect(events.at(-1)).toBe("Folder: opened a hidden item | Shared password | 127.0.0.1");
    expect(events.join()).not.toContain("secret");
  });
});

describe("a device's own folder login", () => {
  it("does what its rights allow and nothing else; the shared password only reads", async () => {
    const files = new Map<string, Uint8Array>([["old.txt", new Uint8Array([1])]]);
    const did: string[] = [];
    const rights = { add: true, edit: false, move: false, delete: false, hidden: false };
    const said: string[] = [];
    server = await startShare({
      cert,
      host: "127.0.0.1",
      calls: new Map(),
      hidden: () => false,
      ask: async () => true,
      devices: { load: () => [], save: () => {} },
      davLogins: () => [{ id: "1", name: "Phone", user: "phone", password: "phone-password", rights, added: 0 }],
      log: (e) => void said.push(e.what),
      dav: {
        Library: {
          list: async () => [...files].map(([path, b]) => ({ path, size: b.length })),
          read: async (p) => files.get(p) ?? null,
          writes: {
            put: async (p, b) => void (files.set(p, b), did.push(`put ${p}`)),
            mkdir: async (p) => void did.push(`mkdir ${p}`),
            remove: async (p) => void (files.delete(p), did.push(`trash ${p}`)),
            move: async (a, b) => void did.push(`move ${a} ${b}`),
          },
        },
      },
    });
    const dav = (method: string, path: string, user: string, pw: string, headers: Record<string, string> = {}, body?: string): Promise<number> =>
      new Promise((ok, fail) => {
        const r = request({ host: "127.0.0.1", servername: "localhost", port: server!.port, method, path, ca: cert.cert, headers: { ...headers, authorization: `Basic ${Buffer.from(`${user}:${pw}`).toString("base64")}` } }, (res) => (res.resume(), res.on("end", () => ok(res.statusCode ?? 0))));
        r.on("error", fail);
        r.end(body);
      });
    const me = ["phone", "phone-password"] as const;
    // A login's user name with the shared password: refused, and the activity says whose login it was.
    expect(await dav("PROPFIND", "/dav/", "Phone", server.davPassword)).toBe(401);
    expect(said).toContain("Folder: not signed in: wrong password for Phone's login (user name “Phone”)");
    expect(await dav("PUT", "/dav/Library/new.txt", ...me, {}, "hi")).toBe(201);
    expect(await dav("PUT", "/dav/Library/old.txt", ...me, {}, "x")).toBe(403); // (no Edit)
    expect(await dav("DELETE", "/dav/Library/old.txt", ...me)).toBe(403);
    expect(await dav("MOVE", "/dav/Library/old.txt", ...me, { destination: "/dav/Library/moved.txt" })).toBe(403);
    expect(await dav("PUT", "/dav/Library/.hidden-ish", ...me, {}, "x")).toBe(403); // (a name starting with a dot)
    expect(await dav("PUT", "/dav/Library/x.txt", "phone", "wrong", {}, "x")).toBe(401);
    expect(await dav("PUT", "/dav/Library/y.txt", "anyone", server.davPassword, {}, "x")).toBe(403); // (the shared password only reads)
    rights.delete = true;
    expect(await dav("DELETE", "/dav/Library/old.txt", ...me)).toBe(204);
    expect(did).toEqual(["put new.txt", "trash old.txt"]);
  });
});

describe("guests and the folder, each on its own", () => {
  it("answer only while their part is on", async () => {
    const parts = { guests: true, dav: false };
    server = await startShare({ cert, host: "127.0.0.1", parts: () => parts, calls: new Map(), hidden: () => false, ask: async () => true, devices: { load: () => [], save: () => {} }, dav: { Library: { list: async () => [], read: async () => null } } });
    expect((await send(server.port, "GET", "/hello")).status).toBe(200);
    expect((await send(server.port, "PROPFIND", "/dav/")).status).toBe(404);
    parts.guests = false;
    parts.dav = true;
    expect((await send(server.port, "GET", "/hello")).status).toBe(404);
    expect((await send(server.port, "POST", "/pair", { code: server.code })).status).toBe(404);
    expect((await send(server.port, "PROPFIND", "/dav/")).status).toBe(401); // (on: it asks for a login)
  });
});
