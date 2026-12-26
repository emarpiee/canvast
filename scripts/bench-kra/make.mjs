// The big test painting as a KRA file, to find what in a big file makes the painting slow: a full background and painted layers, then
// every kind of layer and every way of setting one, each many times (the parts below). Made in Node with the app's own writers (tiles,
// layer styles), as the app writes them; nothing of anyone's own files. Its speed is measured by scripts/bench-kra/run.mjs.
// Usage: node scripts/bench-kra/make.mjs <file.kra> [W] [H]
import { build } from "esbuild";
import { mkdirSync, mkdtempSync, openSync, writeSync, closeSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const tmp = mkdtempSync(join(tmpdir(), "bench-kra-"));
await build({
  stdin: { contents: 'export { writeAsl } from "./src/painting/asl"; export { defaultStyle } from "./src/painting/layer-style"; export { writeTiles, TILE } from "./src/painting/kra-tiles";', resolveDir: root, loader: "ts" },
  bundle: true, format: "esm", platform: "node", loader: { ".wasm": "binary" }, outfile: join(tmp, "lib.mjs"), logLevel: "warning",
});
const { writeAsl, defaultStyle, writeTiles, TILE } = await import(join(tmp, "lib.mjs"));
rmSync(tmp, { recursive: true, force: true });

const BLENDS = ["multiply", "overlay", "screen", "darken", "lighten", "burn", "dodge", "add", "soft_light", "hard_light", "color", "hue", "saturation", "luminize", "difference", "exclusion", "subtract", "divide"];
const FILTERS = [
  ["levels", { blackvalue: 10, whitevalue: 240, gammavalue: 1.1, outblackvalue: 0, outwhitevalue: 255 }],
  ["hsvadjustment", { h: 10, s: 15, v: 0, type: 1, colorize: false }],
  ["gaussian blur", { horizRadius: 8, vertRadius: 8, lockAspect: true }],
  ["blur", { halfWidth: 6, halfHeight: 6, strength: 0, angle: 0, shape: 0 }],
  ["desaturate", { type: 0 }],
  ["invert", {}],
  ["colorbalance", { cyan_red_midtones: 10, magenta_green_midtones: -5, yellow_blue_midtones: 5 }],
  ["threshold", { threshold: 128 }],
  ["posterize", { steps: 8 }],
  ["noise", { level: 30, opacity: 50 }],
  ["emboss", { depth: 30 }],
];
const out = process.argv[2] ?? "big-test.kra";
const W0 = Number(process.argv[3] ?? 6000), H0 = Number(process.argv[4] ?? 4000);
// (a fifth argument names the parts to put in, by commas: one part at a time shows which kind of layer is slow)
const only = process.argv[5] ? new Set(process.argv[5].split(",")) : null;
mkdirSync(dirname(resolve(out)), { recursive: true });
makeBig(out, W0, H0);

function makeBig(out, W, H) {
  const t0 = Date.now();
  const fd = openSync(out, "w");
  let off = 0, count = 0;
  const dir = [];
  const add = (n, data) => {
    data = Buffer.isBuffer(data) ? data : Buffer.from(data);
    const nb = Buffer.from(n), c = crc32(data), h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(c >>> 0, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nb.length, 26);
    writeSync(fd, h); writeSync(fd, nb); writeSync(fd, data);
    dir.push({ nb, c, len: data.length, off }); off += 30 + nb.length + data.length;
  };
  let seed = 1234;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const uuid = () => `{${[8, 4, 4, 4, 12].map((n) => Array.from({ length: n }, () => "0123456789abcdef"[Math.floor(rnd() * 16)]).join("")).join("-")}}`;
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const params = (o) => `<!DOCTYPE params>\n<params version="1">${Object.entries(o).map(([k, v]) => `<param name="${k}" type="string"><![CDATA[${v}]]></param>`).join("")}</params>`;
  const P = "canvast/layers/";
  add("mimetype", "application/x-krita");

  /** A painted layer's tiles (BGRA): soft round strokes with grain over part of the painting, or all of it. A few are made and reused. */
  const paintTiles = (full, small = false) => {
    const px = new Uint8ClampedArray(W * H * 4), hue = rnd() * 6, base = [0, 1, 2].map((k) => Math.round(128 + 110 * Math.cos(hue + k * 2.094)));
    if (full) for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) { const t = y / H; px[i] = base[0] * (1 - t) + 40 * t + ((x * 7 + y * 3) % 9); px[i + 1] = base[1] * (1 - t) + 30 * t; px[i + 2] = base[2] * (1 - t) + 60 * t; px[i + 3] = 255; }
    // (a broad layer: a few wide strokes; a small one, as most layers of a big file are: a couple of short thin ones)
    else for (let s = 0; s < (small ? 2 : 6); s++) {
      let x = rnd() * W, y = rnd() * H, a = rnd() * 6.28;
      const r = (small ? 0.004 + rnd() * 0.01 : 0.015 + rnd() * 0.035) * Math.min(W, H), len = small ? 15 + rnd() * 25 : 30 + rnd() * 40;
      for (let d = 0; d < len; d++) {
        a += (rnd() - 0.5) * 0.4; x += Math.cos(a) * r * 0.5; y += Math.sin(a) * r * 0.5;
        const y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(H, Math.ceil(y + r));
        for (let yy = y0; yy < y1; yy++) {
          const half = Math.sqrt(Math.max(0, r * r - (yy - y) ** 2)), x0 = Math.max(0, Math.floor(x - half)), x1 = Math.min(W, Math.ceil(x + half));
          for (let xx = x0; xx < x1; xx++) {
            const i = (yy * W + xx) * 4, al = (1 - ((xx - x) ** 2 + (yy - y) ** 2) / (r * r)) * 0.4;
            px[i] = base[0] + ((xx * 7 + yy * 13) % 7) - 3; px[i + 1] = base[1] + ((xx * 5 + yy * 11) % 5) - 2; px[i + 2] = base[2];
            px[i + 3] = 255 * (px[i + 3] / 255 + al * (1 - px[i + 3] / 255));
          }
        }
      }
    }
    const tiles = [];
    for (let ty = 0; ty < H; ty += TILE) for (let tx = 0; tx < W; tx += TILE) {
      const data = new Uint8Array(TILE * TILE * 4);
      let any = false;
      for (let y = 0; y < TILE && ty + y < H; y++) for (let x = 0; x < TILE && tx + x < W; x++) {
        const i = ((ty + y) * W + tx + x) * 4, k = (y * TILE + x) * 4;
        if (px[i + 3]) { any = true; data[k] = px[i + 2]; data[k + 1] = px[i + 1]; data[k + 2] = px[i]; data[k + 3] = px[i + 3]; }
      }
      if (any) tiles.push({ x: tx, y: ty, data });
    }
    return Buffer.from(writeTiles(4, tiles));
  };
  const background = paintTiles(true), looks = Array.from({ length: 4 }, () => paintTiles(false)), smalls = Array.from({ length: 4 }, () => paintTiles(false, true));
  /** A soft round selection (1 byte a pixel): what a mask shows. */
  const selection = (() => {
    const tiles = [], cx = W * 0.5, cy = H * 0.5, R = Math.max(W, H) * 0.55;
    for (let ty = 0; ty < H; ty += TILE) for (let tx = 0; tx < W; tx += TILE) {
      const data = new Uint8Array(TILE * TILE);
      let any = false;
      for (let y = 0; y < TILE && ty + y < H; y++) for (let x = 0; x < TILE && tx + x < W; x++) { const v = Math.max(0, 255 - Math.round((Math.hypot(tx + x - cx, ty + y - cy) / R) * 255)); if (v) any = true; data[y * TILE + x] = v; }
      if (any) tiles.push({ x: tx, y: ty, data });
    }
    return Buffer.from(writeTiles(1, tiles));
  })();
  const styles = [];
  const attrs = (n, type, file, o = {}) => {
    let styled = "";
    if (o.style) {
      const id = uuid().slice(1, -1), s = defaultStyle();
      s.on = true;
      for (const k of o.style) if (s[k]) s[k].on = true;
      styles.push({ name: n, style: s, id });
      styled = ` layerstyle="{${id}}"`;
    }
    return `name="${esc(n)}" nodetype="${type}" filename="${file}" visible="${o.hidden ? 0 : 1}" locked="${o.locked ? 1 : 0}" x="0" y="0" uuid="${o.uuid ?? uuid()}"${styled} colorlabel="${o.label ?? 0}" intimeline="0" opacity="${Math.round((o.opacity ?? 1) * 255)}" compositeop="${o.blend ?? "normal"}" collapsed="${o.collapsed ? 1 : 0}" channelflags="${o.inherit ? "1110" : ""}" colorspacename="RGBA"`;
  };
  const maskRow = (kind) => {
    const file = `mask${++count}`, row = (type, extra = "") => `<mask name="${type}" nodetype="${type}" filename="${file}" visible="1" locked="0" x="0" y="0" uuid="${uuid()}" colorlabel="0" intimeline="0"${extra}/>\n`;
    if (kind === "transform") {
      add(`${P}${file}.transformconfig`, `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE transform_params>\n<transform_params>\n <main id="tooltransformparams"/>\n <data mode="0">\n  <free_transform>\n   <transformedCenter type="pointf" x="${W / 2 + 120}" y="${H / 2 - 80}"/>\n   <originalCenter type="pointf" x="${W / 2}" y="${H / 2}"/>\n   <rotationCenterOffset type="pointf" x="0" y="0"/>\n   <transformAroundRotationCenter type="value" value="0"/>\n   <aX type="value" value="0"/>\n   <aY type="value" value="0"/>\n   <aZ type="value" value="0.3"/>\n   <cameraPos type="vector3d" x="0" y="0" z="1024"/>\n   <scaleX type="value" value="0.9"/>\n   <scaleY type="value" value="0.9"/>\n   <shearX type="value" value="0"/>\n   <shearY type="value" value="0"/>\n   <boundsRotation type="value" value="0"/>\n   <keepAspectRatio type="value" value="0"/>\n   <flattenedPerspectiveTransform type="transform" m11="1" m12="0" m13="0" m21="0" m22="1" m23="0" m31="0" m32="0" m33="1"/>\n   <filterId type="value" value="Bicubic"/>\n  </free_transform>\n </data>\n</transform_params>\n`);
      return row("transformmask");
    }
    add(`${P}${file}.pixelselection`, selection);
    add(`${P}${file}.pixelselection.defaultpixel`, Buffer.from([0]));
    if (kind === "filter") { add(`${P}${file}.filterconfig`, params(FILTERS[3][1])); return row("filtermask", ' filtername="blur" filterversion="1"'); }
    if (kind === "selection") return row("selectionmask", ' active="1"');
    return row("transparencymask");
  };
  const painted = [];
  let shown = 0;
  const paint = (n, o = {}) => {
    const file = `layer${++count}`, id = uuid();
    painted.push([n, id]);
    add(`${P}${file}`, o.full ? background : o.broad ? looks[(o.look ?? shown++) % looks.length] : smalls[(o.look ?? shown++) % smalls.length]);
    add(`${P}${file}.defaultpixel`, Buffer.alloc(4));
    const masks = o.masks?.length ? ` <masks>\n${o.masks.map((m) => `  ${maskRow(m)}`).join("")} </masks>\n` : "";
    const a = `${attrs(n, "paintlayer", file, { ...o, uuid: id })} channellockflags="${o.alphaLock ? "1110" : "1111"}" onionskin="0"`;
    return masks ? `<layer ${a}>\n${masks}</layer>\n` : `<layer ${a}/>\n`;
  };
  const group = (n, kids, o = {}) => `<layer ${attrs(n, "grouplayer", `layer${++count}`, o)} passthrough="${o.pass ? 1 : 0}">\n <layers>\n${kids.join("")} </layers>\n</layer>\n`;
  const adjustment = (n, [id, values], o = {}) => {
    const file = `layer${++count}`;
    add(`${P}${file}.filterconfig`, params(values));
    add(`${P}${file}.pixelselection`, Buffer.from(writeTiles(1, [])));
    add(`${P}${file}.pixelselection.defaultpixel`, Buffer.from([255]));
    return `<layer ${attrs(n, "adjustmentlayer", file, o)} filtername="${id}" filterversion="1"/>\n`;
  };
  const fill = (n, o = {}) => {
    const file = `layer${++count}`;
    add(`${P}${file}.filterconfig`, params({ color: `<!DOCTYPE color>\n<color channeldepth="U8"><RGB space="sRGB-elle-V2-srgbtrc.icc" r="${rnd().toFixed(3)}" g="${rnd().toFixed(3)}" b="${rnd().toFixed(3)}"/></color>` }));
    add(`${P}${file}.pixelselection`, Buffer.from(writeTiles(1, [])));
    add(`${P}${file}.pixelselection.defaultpixel`, Buffer.from([255]));
    return `<layer ${attrs(n, "generatorlayer", file, o)} generatorname="color" generatorversion="1"/>\n`;
  };
  const clone = (n, of, o = {}) => `<layer ${attrs(n, "clonelayer", `layer${++count}`, o)} clonefrom="${esc(of[0])}" clonefromuuid="${of[1]}" clonetype="0"/>\n`;
  const fileLayer = (n, o = {}) => `<layer ${attrs(n, "filelayer", `layer${++count}`, o)} source="missing-picture-${count}.png" scale="false" scalingmethod="0" scalingfilter="Bicubic"/>\n`;
  const vector = (n, paths, o = {}) => {
    const file = `layer${++count}`, k = 72 / 300, d = [];
    for (let i = 0; i < paths; i++) {
      let p = `M${(rnd() * W).toFixed(1)} ${(rnd() * H).toFixed(1)}`;
      for (let j = 0; j < 12; j++) p += ` Q${(rnd() * W).toFixed(1)} ${(rnd() * H).toFixed(1)} ${(rnd() * W).toFixed(1)} ${(rnd() * H).toFixed(1)}`;
      d.push(`<path d="${p}" fill="none" stroke="#${Math.floor(rnd() * 0xffffff).toString(16).padStart(6, "0")}" stroke-width="${(2 + rnd() * 10).toFixed(1)}" stroke-linecap="round"/>`);
    }
    add(`${P}${file}.shapelayer/content.svg`, `<?xml version="1.0" standalone="no"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${(W * k).toFixed(3)}pt" height="${(H * k).toFixed(3)}pt" viewBox="0 0 ${(W * k).toFixed(3)} ${(H * k).toFixed(3)}">\n<g transform="scale(${k.toFixed(6)})">${d.join("\n")}</g>\n</svg>\n`);
    return `<layer ${attrs(n, "shapelayer", file, o)}/>\n`;
  };

  // The painting: a background and twelve painted layers, two of them in a group; then each part, each a kind of layer or a way of setting it.
  const parts = {
    base: () => [group("Painting", [paint("Paint 1", { broad: true }), paint("Paint 2", { broad: true })]), ...Array.from({ length: 10 }, (_, i) => paint(`Layer ${i + 3}`, { broad: true }))],
    groups: (k = 1) => {
      let deep = paint("Deepest");
      for (let i = 8; i >= 1; i--) deep = group(`Level ${i}`, [deep, paint(`In level ${i}`)]);
      return [deep, ...Array.from({ length: 12 * k }, (_, i) => group(`Group ${i + 1}`, [paint(`G${i + 1} a`), paint(`G${i + 1} b`)]))];
    },
    passthrough: (k = 1) => Array.from({ length: 6 * k }, (_, i) => group(`Pass ${i + 1}`, [paint(`Pass ${i + 1} a`, { blend: BLENDS[i % BLENDS.length] }), paint(`Pass ${i + 1} b`, { blend: "overlay", opacity: 0.6 })], { pass: true })),
    blends: (k = 1) => BLENDS.slice(0, Math.max(6, BLENDS.length * k)).map((b) => paint(`Blend ${b}`, { blend: b, opacity: 0.7 })),
    opacity: (k = 1) => Array.from({ length: 20 * k }, (_, i) => paint(`Opacity ${i + 1}`, { opacity: 0.05 + (i % 19) * 0.05 })),
    hidden: (k = 1) => [...Array.from({ length: 25 * k }, (_, i) => paint(`Hidden ${i + 1}`, { hidden: true })), group("Hidden group", [paint("In hidden 1"), paint("In hidden 2")], { hidden: true })],
    locked: (k = 1) => [...Array.from({ length: 25 * k }, (_, i) => paint(`Locked ${i + 1}`, { locked: true })), group("Locked group", [paint("In locked 1")], { locked: true })],
    alphalock: (k = 1) => Array.from({ length: 25 * k }, (_, i) => paint(`Alpha locked ${i + 1}`, { alphaLock: true })),
    inherit: (k = 1) => Array.from({ length: 25 * k }, (_, i) => paint(`Inherits alpha ${i + 1}`, { inherit: true, blend: i % 2 ? "multiply" : "normal" })),
    masks: (k = 1) => Array.from({ length: 20 * k }, (_, i) => paint(`Masked ${i + 1}`, { masks: ["transparency"] })),
    filtermasks: (k = 1) => Array.from({ length: 15 * k }, (_, i) => paint(`Filter masked ${i + 1}`, { masks: ["filter"] })),
    selectionmasks: (k = 1) => Array.from({ length: 8 * k }, (_, i) => paint(`Selection ${i + 1}`, { masks: ["selection"] })),
    transformmasks: (k = 1) => Array.from({ length: 10 * k }, (_, i) => paint(`Transformed ${i + 1}`, { masks: ["transform"] })),
    adjustments: (k = 1) => FILTERS.slice(0, Math.max(4, FILTERS.length * k)).map((f, i) => adjustment(`Filter ${f[0]}`, f, { opacity: 0.5 + (i % 5) * 0.1 })),
    fills: (k = 1) => Array.from({ length: 10 * k }, (_, i) => fill(`Fill ${i + 1}`, { blend: BLENDS[i % BLENDS.length], opacity: 0.3 })),
    clones: (k = 1) => Array.from({ length: 20 * k }, (_, i) => clone(`Clone ${i + 1}`, painted[i % Math.max(1, painted.length)] ?? ["Layer 3", "{0}"], { opacity: 0.4, blend: i % 2 ? "overlay" : "normal" })),
    copies: (k = 1) => Array.from({ length: 10 * k }, (_, i) => paint(`Paint 1 copy ${i + 1}`, { look: 0, broad: true })),
    vectors: (k = 1) => Array.from({ length: Math.max(1, 5 * k) }, (_, i) => vector(`Vector ${i + 1}`, 400)),
    filelayers: (k = 1) => Array.from({ length: Math.max(1, 5 * k) }, (_, i) => fileLayer(`File ${i + 1}`)),
    styles: (k = 1) => Array.from({ length: 15 * k }, (_, i) => paint(`Styled ${i + 1}`, { style: [["dropShadow"], ["outerGlow"], ["stroke"], ["colorOverlay"], ["dropShadow", "innerGlow", "stroke"]][i % 5] })),
    labels: (k = 1) => Array.from({ length: 10 * k }, (_, i) => group(`Folded ${i + 1}`, [paint(`Label ${i + 1}`, { label: 1 + (i % 8) })], { collapsed: true, label: 1 + ((i + 3) % 8) })),
    many: (k = 1) => Array.from({ length: Math.round(200 * k) }, (_, i) => paint(`Small ${i + 1}`)),
  };
  // (the painting first, so clones have painted layers to copy)
  const own = parts.base();
  const extra = Object.keys(parts).filter((k) => k !== "base" && (!only || only.has(k))).flatMap((k) => [group(`Part: ${k}`, parts[k]())]);
  const rows = [...extra.reverse(), ...own.reverse(), paint("Background", { full: true })].join("");
  const res = 300;
  add("maindoc.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE DOC>\n<DOC syntaxVersion="2.0" editor="canvast">\n <IMAGE name="canvast" mime="application/x-kra" width="${W}" height="${H}" colorspacename="RGBA" profile="sRGB-elle-V2-srgbtrc.icc" x-res="${res}" y-res="${res}" description="">\n  <layers>\n${rows}  </layers>\n </IMAGE>\n</DOC>\n`);
  if (styles.length) add("canvast/annotations/layerstyles.asl", Buffer.from(writeAsl(styles)));
  // (a small merged picture and preview: the app draws the painting from its layers)
  const png = (w, h) => {
    const raw = Buffer.alloc((w * 3 + 1) * h, 200);
    for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
    const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4); d.copy(b, 8); b.writeUInt32BE(crc32(Buffer.concat([Buffer.from(t), d])) >>> 0, 8 + d.length); return b; };
    const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
  };
  add("mergedimage.png", png(W, H));
  add("preview.png", png(256, Math.round((256 * H) / W)));
  const cd = [];
  for (const e of dir) { const h = Buffer.alloc(46); h.writeUInt32LE(0x02014b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(20, 6); h.writeUInt32LE(e.c >>> 0, 16); h.writeUInt32LE(e.len, 20); h.writeUInt32LE(e.len, 24); h.writeUInt16LE(e.nb.length, 28); h.writeUInt32LE(e.off, 42); cd.push(h, e.nb); }
  const cdb = Buffer.concat(cd), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(dir.length, 8); end.writeUInt16LE(dir.length, 10); end.writeUInt32LE(cdb.length, 12); end.writeUInt32LE(off, 16);
  writeSync(fd, cdb); writeSync(fd, end); closeSync(fd);
  console.log(`${out}  ${W}x${H}  ${(rows.match(/<layer /g) ?? []).length} layers  ${(off / 1e6).toFixed(1)} MB  ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
