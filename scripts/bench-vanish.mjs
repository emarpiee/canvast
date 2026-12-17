// Do items vanish, or turn the canvas's colour, when zoomed into? One item of each kind (a filled shape, text, dashed and dotted outlines,
// a picture, a GIF, a video, a PDF, a 3D model, a note, a clipping mask, a boolean shape, an adjusted picture, an adjustment shape over a
// picture, a pen stroke) loose, the same set in an auto layout, and with an inner shadow; a shape and a sheet with a picture on it with each adjustment. Each is zoomed into at one of its inked points, aimed by a real
// middle-drag: fast wheel flicks, then jumps hundreds of levels deep and back out, the pixel at the centre read while moving and at rest.
// Prints ✅ or ❌ per item (with the depth, how the frame was drawn, S sharp, P still being drawn, and the colour seen) and saves a
// screenshot of the first failures. The media are made here. Run from the repo root:
//   node scripts/bench-vanish.mjs [canvast-x.AppImage] [shotsDir]
// (an AppImage opens on a throwaway workspace and profile, never the person's; without one: the build in Chromium, CANVAST_BUILD_DIR or dist)
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { openApp } from "./lib/bench-app.mjs";

const [target, shots] = process.argv.slice(2);
if (shots) mkdirSync(shots, { recursive: true });

function png(w, h, f) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(f(x, y), y * (w * 4 + 1) + 1 + x * 4);
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length); b.write(t, 4); d.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
function pdf() {
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 300] /Contents 4 0 R >>"];
  const stream = "0.2 0.6 0.6 rg 50 50 300 200 re f";
  objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  let out = "%PDF-1.4\n"; const at = [];
  objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((a) => `${String(a).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}
function stl() {
  const v = (x, y, z) => `   vertex ${x} ${y} ${z}\n`;
  const quads = [[[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
    [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], [[0, 0, 0], [0, 1, 0], [0, 1, 1], [0, 0, 1]], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]];
  const tri = (a, b, c) => ` facet normal 0 0 0\n  outer loop\n${v(...a)}${v(...b)}${v(...c)}  endloop\n endfacet\n`;
  return Buffer.from(`solid c\n${quads.map((q) => tri(q[0], q[1], q[2]) + tri(q[0], q[2], q[3])).join("")}endsolid c\n`);
}
const MEDIA = {
  // (a picture of soft colour bands, so a point of one colour is easy to find in it)
  "pic.png": png(160, 120, (x, y) => [200, 136 + ((x >> 4) * 9) % 80, 135 + ((y >> 4) * 23) % 100, 255]),
  // (a 3-frame GIF and a half-second WebM of flat colours, made once and kept here as text: small, and nothing to install)
  "anim.gif": Buffer.from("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", "base64"),
  "clip.webm": Buffer.from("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", "base64"),
  "page.pdf": pdf(),
  "cube.stl": stl(),
};

const { page, close } = await openApp(target, { port: 9334, viewport: { width: 1920, height: 1080 } }); // (the places below are for a 1920 × 1080 window)
page.on("pageerror", (e) => console.log("page error:", e.message, String(e.stack).split("\n").slice(1, 4).join(" ").slice(0, 300)));
page.on("console", (m) => m.type() === "error" && console.log("console error:", m.text().slice(0, 300)));
try {
  console.log("app", await page.evaluate(() => navigator.userAgent.match(/canvast\/[\d.]+/)?.[0] ?? "canvast (browser)"));
  const run = (id, o) => page.evaluate(([id, o]) => window.__canvastDebug.runCommand(id, o), [id, o]);
  const ids = () => page.evaluate(() => window.__canvastDebug.objects().map((o) => o.id));
  const kindOf = () => page.evaluate(() => Object.fromEntries(window.__canvastDebug.objects().map((o) => [o.id, o.kind])));
  const rest = (ms = 700) => page.waitForTimeout(ms);
  const drag = async (a, b) => { await page.mouse.move(...a); await page.mouse.down(); for (let i = 1; i <= 6; i++) await page.mouse.move(a[0] + (b[0] - a[0]) * i / 6, a[1] + (b[1] - a[1]) * i / 6); await page.mouse.up(); };

  // One of each kind (one shape), at a row starting at (x0, y0) on the view.
  // a file imported as a person would (it lands in the middle of the view), then placed and sized by commands
  const importAt = async (file, mime, x, y, tag, w = 110) => {
    const before = new Set(await ids());
    await page.getByTestId("import-input").setInputFiles({ name: `${tag}-${file}`, mimeType: mime, buffer: MEDIA[file] });
    let id = null;
    for (let i = 0; i < 60 && !id; i++) { await rest(250); id = (await ids()).find((i) => !before.has(i)) ?? null; }
    await rest(400);
    if (!id) return;
    const s1 = await run("item.size", { ids: [id], w });
    const m1 = await run("item.move", { ids: [id], x, y });
    if (!s1.ok || !m1.ok) console.log("place", file, JSON.stringify(s1), JSON.stringify(m1));
    await page.keyboard.press("Escape");
    return id;
  };
  const made = async (o) => (await run("item.create", o)).made ?? [];
  const select = (s) => run("select.items", { ids: s });
  const makeSet = async (x0, y0, tag) => {
    const before = new Set(await ids());
    await run("item.create", { kind: "rect", x: x0, y: y0, w: 110, h: 90, fill: "#d03030", stroke: null });
    await run("item.create", { kind: "text", x: x0 + 130, y: y0 + 10, w: 120, text: `# M${tag}` });
    await run("item.create", { kind: "rect", x: x0 + 260, y: y0, w: 110, h: 90, fill: null, stroke: "#c02060", width: 6, dash: "dashed" });
    await run("item.create", { kind: "line", x: x0 + 390, y: y0 + 10, w: 110, h: 60, stroke: "#c02060", width: 6, dash: "dashed" });
    await run("item.create", { kind: "ellipse", x: x0 + 520, y: y0, w: 110, h: 90, fill: null, stroke: "#2060c0", width: 6, dash: "dotted" });
    const files = [["pic.png", "image/png"], ["anim.gif", "image/gif"], ["clip.webm", "video/webm"], ["page.pdf", "application/pdf"], ["cube.stl", "model/stl"]];
    for (let i = 0; i < files.length; i++) await importAt(files[i][0], files[i][1], x0 + i * 130, y0 + 130, tag);
    const nb = new Set(await ids());
    await run("canvas.newNoteAt", { x: x0 + 700, y: y0 + 130 });
    await rest(800);
    const note = (await ids()).find((i) => !nb.has(i));
    await page.keyboard.press("Escape");
    await page.mouse.click(1890, 1000);
    if (note) { await run("item.size", { ids: [note], w: 110 }); await run("item.move", { ids: [note], x: x0 + 650, y: y0 + 130 }); }
    // a third row: a clipping mask group, a boolean shape, a picture with adjustments, an adjustment shape over a picture
    const y3 = y0 + 260;
    const clipPic = await importAt("pic.png", "image/png", x0, y3, tag + "m", 110);
    const clipBy = await made({ kind: "ellipse", x: x0 + 10, y: y3 + 5, w: 90, h: 70, fill: "#000000", stroke: null });
    if (clipPic) { await select([clipPic, ...clipBy]); const m = await run("mask.clip", {}); if (!m.ok) console.log("mask.clip", JSON.stringify(m)); }
    const ba = await made({ kind: "rect", x: x0 + 130, y: y3, w: 70, h: 70, fill: "#e07020", stroke: null });
    const bb = await made({ kind: "ellipse", x: x0 + 170, y: y3 + 20, w: 70, h: 70, fill: "#e07020", stroke: null });
    await select([...ba, ...bb]); { const u = await run("bool.union", {}); if (!u.ok) console.log("bool.union", JSON.stringify(u)); }
    const adj = await importAt("pic.png", "image/png", x0 + 260, y3, tag + "j", 110);
    if (adj) { await select([adj]); const a = await run("picture.setAdjust", { values: { saturation: -100, exposure: 40 } }); if (!a.ok) console.log("setAdjust", JSON.stringify(a)); }
    await importAt("pic.png", "image/png", x0 + 390, y3, tag + "k", 110);
    const shape = await made({ kind: "rect", x: x0 + 400, y: y3 + 10, w: 90, h: 60, fill: "#ffffff", stroke: null });
    await select(shape);
    { const a = await run("picture.setAdjust", { values: { saturation: -100 } }); const b = await run("adjust.setBackdrop", { on: true }); if (!a.ok || !b.ok) console.log("adjust shape", JSON.stringify(a), JSON.stringify(b)); }
    await run("select.none", {});
    // a pen stroke, 8 px wide
    await run("settings.set", { key: "pen.widthPx", value: 8 });
    await page.keyboard.press("p");
    await drag([x0 + 680, y0 + 10], [x0 + 780, y0 + 80]);
    await page.keyboard.press("v");
    await page.keyboard.press("Escape");
    await rest(300);
    return (await ids()).filter((id) => !before.has(id));
  };
  await page.evaluate(() => window.__canvastDebug.jump(0)); // (as it opens: the cards of a PDF and a 3D model are large)
  await rest(500);
  const loose = await makeSet(420, 50, "a");
  const laid = await makeSet(420, 470, "b");
  await page.evaluate((s) => window.__canvastDebug.select(s), laid);
  console.log("selected before auto layout:", (await page.evaluate(() => window.__canvastDebug.selection())).length, "of", laid.length);
  // (on a sheet of their own first: with a sheet among them, such as a clipping mask's, Auto layout would lay out that sheet instead)
  const sh = await run("edit.sheet", {});
  const al = await run("edit.autoLayout", {});
  console.log("sheet:", JSON.stringify(sh), "selection:", JSON.stringify(await page.evaluate(() => window.__canvastDebug.selection())));
  console.log("after:", await page.evaluate(() => JSON.stringify(window.__canvastDebug.objects().filter((o) => o.container || o.layout).map((o) => ({ k: o.kind, layout: !!o.layout, c: o.container })))));
  await rest(800);
  const kinds = await kindOf();
  const layoutIds = (await ids()).filter((id) => !loose.includes(id) && !laid.includes(id));
  console.log("auto layout:", JSON.stringify(al), "new:", layoutIds.map((id) => kinds[id]).join(","));
  console.log("loose:", loose.map((id) => kinds[id]).join(","), "| in layout:", laid.map((id) => kinds[id]).join(","));
  await page.keyboard.press("Escape");
  await page.mouse.click(1500, 950);
  await page.keyboard.press("Control+a"); await page.keyboard.press("f"); await rest(); await page.keyboard.press("Escape"); await page.mouse.click(1900, 1000); await rest(900);
  if (shots) await page.screenshot({ path: join(shots, "vanish-home.png") });
  let home = await page.evaluate(() => window.__canvastDebug.camera());

  // A point of the object that shows its colour: in its box, far from the colour round the box.
  const probe = (id) => page.evaluate((id) => {
    const h = window.__canvastDebug;
    const s = h.objectScreen(id);
    if (!s) return null;
    const c = document.getElementById("canvas"), r = devicePixelRatio;
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height;
    const at = (x, y) => { x = Math.max(0, Math.min(W - 1, Math.round(x * r))); y = Math.max(0, Math.min(H - 1, Math.round(y * r))); const i = (y * W + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    const b = { left: s.box.minX, right: s.box.maxX, top: s.box.minY, bottom: s.box.maxY };
    const ring = [];
    for (let k = 0; k < 40; k++) { const t = k / 40; ring.push(at(b.left - 4 + (b.right - b.left + 8) * t, b.top - 4), at(b.left - 4 + (b.right - b.left + 8) * t, b.bottom + 4), at(b.left - 4, b.top + (b.bottom - b.top) * t), at(b.right + 4, b.top + (b.bottom - b.top) * t)); }
    const dist = (p) => Math.min(...ring.map((q) => Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), Math.abs(p[2] - q[2]))));
    const apart = (p) => dist(p) > 10;
    const cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2;
    // (well inside one colour; a thin line has no such point, only one of its own colour)
    for (const [far, same] of [[4, 8], [2, 8], [1, 30]]) for (let R = 0; R < Math.max(b.right - b.left, b.bottom - b.top); R += 1) for (let k = 0; k < 24; k++) {
      const x = cx + R * Math.cos(k * Math.PI / 12), y = cy + R * Math.sin(k * Math.PI / 12);
      if (x < b.left || x > b.right || y < b.top || y > b.bottom) continue;
      const p = at(x, y), n = [[1, 0], [0, 1], [1, 1], [1, -1]].flatMap(([i, j]) => [at(x - i * far, y - j * far), at(x + i * far, y + j * far)]);
      if (apart(p) && n.every((q) => Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), Math.abs(p[2] - q[2])) < same)) return { x, y, rgb: p, tol: Math.max(12, Math.min(60, dist(p) / 2)), room: same === 8 ? far : 0 };
    }
    return null;
  }, id);
  const centreRgb = () => page.evaluate(() => {
    const c = document.getElementById("canvas"), d = c.getContext("2d").getImageData(Math.floor(c.width / 2) - 7, Math.floor(c.height / 2) - 7, 15, 15).data;
    const med = (idx) => [0, 1, 2].map((k) => idx.map((i) => d[i * 4 + k]).sort((a, b) => a - b)[idx.length >> 1]);
    const small = med([96, 97, 98, 111, 112, 113, 126, 127, 128]);
    const wide = med(Array.from({ length: 225 }, (_, i) => i));
    const cam = window.__canvastDebug.camera();
    return { rgb: small, wide, z: +(cam.zi + cam.zf).toFixed(2), st: window.__canvastDebug.pictureSettled() ? "S" : "P" };
  });
  const nextFrame = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const off = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));

  // (at rest: once the picture is drawn, however slow this computer is; how long that took at most is said at the end)
  let longest = 0;
  const settled = async () => { const t = Date.now(); while (Date.now() - t < 8000 && !(await page.evaluate(() => window.__canvastDebug.pictureSettled()))) await rest(50); longest = Math.max(longest, Date.now() - t); await nextFrame(); };
  let shot = 0;
  const results = [];
  const check = async (set, list, named = {}) => { if (process.env.SETS && !new RegExp(process.env.SETS).test(set)) return; for (const id of list) {
    await page.evaluate((c) => window.__canvastDebug.setCamera(c), home); await rest(600);
    const p = await probe(id);
    const dashOf = await page.evaluate((id) => { const o = window.__canvastDebug.objects().find((o) => o.id === id); return o?.dash ? (o.dash[0] < 0.5 ? " dotted" : " dashed") + (o.fill ? "+fill" : "") : ""; }, id);
    const name = `${set} ${named[id] ?? kinds[id]}${dashOf}`;
    if (!p) { results.push(`${name}: no inked point found at home ❓`); continue; }
    const mid = await page.evaluate(() => [innerWidth / 2, innerHeight / 2]);
    await page.mouse.move(p.x, p.y); await page.mouse.down({ button: "middle" });
    for (let i = 1; i <= 8; i++) await page.mouse.move(p.x + (mid[0] - p.x) * i / 8, p.y + (mid[1] - p.y) * i / 8);
    await page.mouse.up({ button: "middle" }); await rest(700);
    const ref = (await centreRgb()).rgb;
    const lost = [];
    const look = async (phase) => { const r = await centreRgb(); if (off(r.rgb, ref) > p.tol && off(r.wide, ref) > p.tol) { lost.push(`${phase}@${r.z}${r.st}:${r.rgb}`); if (shots && shot < 40) await page.screenshot({ path: join(shots, `vanish-${shot++}-${name.replace(/\W+/g, "_")}-${phase}.png`) }); } };
    const vw = await page.evaluate(() => [innerWidth / 2, innerHeight / 2]);
    await page.mouse.move(vw[0], vw[1]);
    // a fast flick in (wheel notches with no wait), read while it moves; at rest only at its end
    for (let b = 0; b < 6; b++) { for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -360); await look("wheel-moving"); }
    await settled(); await look("wheel-rest");
    for (const k of [2, 2, 4, 8, 16, 32, 64, 128, 256]) { await page.evaluate((k) => window.__canvastDebug.jump(k), k); await nextFrame(); await look("jump-moving"); if (k >= 64) { await settled(); await look("jump-rest"); } }
    for (let b = 0; b < 6; b++) { for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 360); await look("wheelout-moving"); }
    for (const k of [-256, -128, -64, -32, -16]) { await page.evaluate((k) => window.__canvastDebug.jump(k), k); await nextFrame(); await look("out-moving"); }
    await settled(); await look("out-rest");
    // (how long its picture takes to be whole again far inside it, and what that went on: SETS only)
    if (process.env.SETS) {
      const stats = () => page.evaluate(() => { const { layers, stats: _s, zooms, laidList, ...r } = window.__canvastDebug.retainedStats(); return { ...r, made: layers.made, zooms, laidList }; });
      for (const k of [240, -200, 200]) {
        const a = await stats(), t = Date.now(); await page.evaluate((k) => window.__canvastDebug.jump(k), k); await nextFrame();
        const b = await stats(); await settled(); const c = await stats();
        console.log(`${name} jump ${k}: whole after ${Date.now() - t} ms, bands ${c.bands - a.bands}, drawing ${Math.round(c.drawMs - a.drawMs)} ms, listing ${Math.round(c.listMs - a.listMs)} ms, layers ${c.made - a.made}, previews ${c.previews - a.previews}, longest frame ${Math.round(c.longestDrawMs)} ms; two frames in: ${JSON.stringify(b.zooms)} ${JSON.stringify(b.laidList)}`);
      }
    }
    results.push(`${name} ref ${ref}${p.room < 4 ? ` (only ${p.room} px from another colour)` : ""}: ${lost.length ? "❌ " + lost.join(" ") : "✅"}`);
  } };
  await check("loose", loose);
  await check("auto layout", laid);

  // Adjustments (B71): a shape with each one, a sheet with each one and a picture on it, every kind of item with an inner shadow; none may
  // vanish or change colour at any depth, in or out. (Grain and surfaces are left out: they are fine marks that go as one zooms in.)
  const SHADE = { innerOpacity: 100, innerBlur: 100, innerColor: "#ffffff" };
  const ADJUSTED = [{ exposure: 60 }, { saturation: -100 }, { contrast: 80 }, { blur: 100 }, { blur: 60, blurType: "motion" }, { pixelate: 60 }, SHADE, { ...SHADE, pixelate: 60 }, { ...SHADE, innerX: 60, innerBlur: 40 },
    { ...SHADE, innerSpread: 40 }, { dropOpacity: 100, dropX: 50, dropBlur: 40 }, { ...SHADE, saturation: -60, blur: 40 }];
  const clear = async () => { await page.keyboard.press("Control+a"); await page.keyboard.press("Delete"); await rest(300); };
  const adjust = async (id, values) => { await select([id]); const a = await run("picture.setAdjust", { values }); if (!a.ok) console.log("adjust", JSON.stringify(values), JSON.stringify(a)); };
  for (const on of ["shape", "sheet"]) {
    await page.evaluate((c) => window.__canvastDebug.setCamera(c), home); await clear();
    const list = [], named = {};
    for (let i = 0; i < ADJUSTED.length; i++) {
      const x = 460 + (i % 6) * 200, y = 120 + Math.floor(i / 6) * 320;
      let [id] = await made({ kind: "rect", x, y, w: 150, h: 150, fill: "#2040c0", stroke: null });
      if (on === "sheet") {
        const pic = await importAt("pic.png", "image/png", x + 20, y + 20, `s${i}`, 110), before = new Set(await ids());
        await select([id, pic]); await run("edit.sheet", {});
        id = (await ids()).find((k) => !before.has(k)) ?? id;
      }
      await adjust(id, ADJUSTED[i]);
      list.push(id); named[id] = JSON.stringify(ADJUSTED[i]).replaceAll('"', "");
    }
    await run("select.none", {}); await page.mouse.move(1890, 1000); await rest(900);
    if (shots) await page.screenshot({ path: join(shots, `vanish-${on}.png`) });
    home = await page.evaluate(() => window.__canvastDebug.camera());
    await check(`${on} with`, list, named);
  }
  await page.evaluate((c) => window.__canvastDebug.setCamera(c), home); await clear();
  const every = await makeSet(420, 50, "c"), kindsNow = await kindOf();
  for (const id of every) await adjust(id, SHADE);
  await run("select.none", {}); await rest(900);
  home = await page.evaluate(() => window.__canvastDebug.camera());
  await check("inner shadow on", every, kindsNow);
  console.log(results.join("\n"));
  console.log("longest wait for a picture at rest:", longest, "ms");
  if (results.some((r) => r.includes("❌"))) process.exitCode = 1;
} finally {
  await close();
}
