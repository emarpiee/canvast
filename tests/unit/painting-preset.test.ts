import { describe, expect, it } from "vitest";
import { STARTER_BRUSHES } from "../../src/painting/brushes";
import { brushFromPreset, readPresetXml } from "../../src/painting/brush-file";
import { cssFont } from "../../src/painting/tip";
import { presetOf, readCurveOption, writeCurveOption, DEFAULT_CURVE_TEXT } from "../../src/painting/preset";

describe("brush settings as brush files keep them", () => {
  it("a brush of the app's own, written into settings and read back, paints the same", () => {
    for (const b of STARTER_BRUSHES) {
      const s = presetOf(b);
      const back = brushFromPreset({ name: s.name, engine: s.engine, params: s.params }, "x").brush!;
      // (a drawing angle sensor's settings at their defaults, written out or not, are the same)
      const plain = (k: string, v: unknown): unknown => (v && typeof v === "object" && (v as { id?: string }).id === "drawingangle" ? Object.fromEntries(Object.entries(v).filter(([kk, vv]) => !((kk === "locked" && vv === false) || (kk === "offset" && vv === 0)))) : v);
      const strip = (x: typeof b): unknown => JSON.parse(JSON.stringify({ ...x, id: "", name: "", tags: [], from: undefined, icon: undefined, preset: undefined }), plain);
      expect.soft(strip(back), b.id).toEqual(strip(b));
    }
  });
  it("reads and writes an option's sensors, curves and strength as the original does", () => {
    const p = new Map<string, string>();
    const def = { key: "Size", checkable: true };
    const o = readCurveOption(p, def);
    expect(o.checked).toBe(false);
    expect(o.sensors.filter((s) => s.active).map((s) => s.id)).toEqual(["pressure"]);
    expect(o.commonCurve).toBe(DEFAULT_CURVE_TEXT);
    o.checked = true;
    o.sensors.find((s) => s.id === "speed")!.active = true;
    o.sensors.find((s) => s.id === "speed")!.curve = "0,1;1,0;";
    o.strength = 0.5;
    writeCurveOption(p, def, o);
    expect(p.get("PressureSize")).toBe("true");
    expect(p.get("SizeSensor")).toContain('<params id="sensorslist"><ChildSensor id="pressure"/><ChildSensor id="speed"><curve>0,1;1,0;</curve></ChildSensor></params>');
    const again = readCurveOption(p, def);
    expect(again.strength).toBe(0.5);
    expect(again.sensors.filter((s) => s.active).map((s) => s.id)).toEqual(["pressure", "speed"]);    // (read into a brush as the original reads them: curves not shared, a sensor with none of its own has a straight one; shared, all
    // have the common curve)
    const q = new Map([...presetOf(STARTER_BRUSHES[0]!).params, ["PressureSize", "true"], ["SizeUseCurve", "true"], ["SizecommonCurve", "0,0.3;1,1;"], ["SizeSensor", '<params id="sensorslist"><ChildSensor id="fuzzy"/><ChildSensor id="pressure"><curve>0,0;1,0.5;</curve></ChildSensor></params>']]);
    const curves = (same: string) => brushFromPreset({ name: "c", engine: "paintbrush", params: new Map([...q, ["SizeUseSameCurve", same]]) }, "c.kpp").brush!.options.size!.sensors.map((x) => x.curve);
    expect(curves("false")).toEqual([[[0, 0], [1, 1]], [[0, 0], [1, 0.5]]]);
    expect(curves("true")).toEqual([[[0, 0.3], [1, 1]], [[0, 0.3], [1, 1]]]);
  });
});

describe("a brush's mode in brush files", () => {
  it("reads the original's ids as canvast keeps them and writes them back as the original's (an Adjust preset's Colour Dodge too)", () => {
    const base = presetOf(STARTER_BRUSHES[0]!).params;
    const read = (op: string) => brushFromPreset({ name: "m", engine: "paintbrush", params: new Map([...base, ["CompositeOp", op]]) }, "m.kpp").brush!;
    const cases: Array<[string, string]> = [["normal", "normal"], ["multiply", "multiply"], ["lighten", "lighten"], ["color", "color"], ["overlay", "overlay"], ["dodge", "color-dodge"], ["burn", "color-burn"], ["hard_light", "hard-light"], ["soft_light_svg", "soft-light"], ["diff", "difference"], ["luminize", "luminosity"], ["linear_burn", "linear_burn"], ["soft_light", "soft_light"], ["color_dodge", "color-dodge"], ["erase", "erase"]];
    for (const [op, kept] of cases) {
      const b = read(op);
      expect.soft(b.blend, op).toBe(kept);
      // (written out, the original's id; an older canvast file's color_dodge goes back as dodge)
      expect.soft(presetOf(b).params.get("CompositeOp"), op).toBe(op === "color_dodge" ? "dodge" : op);
    }
  });
});

describe("Sharpness's pixel-grid alignment in brush files", () => {
  it("a file from before the setting pulls its dabs onto whole pixels; a file that has it keeps what it says", () => {
    const base = new Map([...presetOf(STARTER_BRUSHES[0]!).params].filter(([k]) => k !== "Sharpness/alignoutline"));
    const read = (extra: Array<[string, string]>) => brushFromPreset({ name: "m", engine: "paintbrush", params: new Map([...base, ...extra]) }, "m.kpp").brush!;
    expect(read([]).sharpAlign).toBe(true);
    expect(read([["Sharpness/alignoutline", "false"]]).sharpAlign).toBe(false);
    expect(read([["Sharpness/alignoutline", "true"]]).sharpAlign).toBe(true);
  });
});

describe("a preset file", () => {
  it("keeps the settings in its picture, as the original's, and reads back", async () => {
    const { pngWithText, presetXml } = await import("../../src/painting/preset");
    const { pngText, readPresetXml } = await import("../../src/painting/brush-file");
    // (the smallest PNG: its signature, a 1 × 1 header, no data, its end)
    const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);
    const s = presetOf(STARTER_BRUSHES[0]!);
    s.name = "My ünïcode brush";
    const file = pngWithText(png, [["version", "5.0"], ["preset", presetXml(s)]]);
    const xml = await pngText(file, "preset");
    const t = readPresetXml(xml!)!;
    expect(t.name).toBe("My ünïcode brush");
    expect(t.engine).toBe("paintbrush");
    expect(t.params.get("brush_definition")).toBe(s.params.get("brush_definition"));
    expect(t.params.get("SizeSensor")).toBe(s.params.get("SizeSensor"));
  });
});

describe("the masked brush in brush files", () => {
  it("reads the masked brush under its prefix (its tip, mode and size), writes it back the same", async () => {
    const { writeTip } = await import("../../src/painting/preset");
    const { autoTip } = await import("../../src/painting/tip");
    const base = presetOf(STARTER_BRUSHES[0]!).params;
    const tip = writeTip({ tip: autoTip(), diameter: 42, spacing: 0.05, autoSpacing: false, autoSpacingCoeff: 1, brushAttrs: {}, maskAttrs: {} });
    const p = new Map([...base, ["MaskingBrush/Enabled", "true"], ["MaskingBrush/MaskingCompositeOp", "linear_burn"], ["MaskingBrush/UseMasterSize", "true"], ["MaskingBrush/MasterSizeCoeff", "0.5"], ["MaskingBrush/Preset/brush_definition", tip]]);
    const b = brushFromPreset({ name: "m", engine: "paintbrush", params: p }, "m.kpp").brush!;
    expect(b.masking?.op).toBe("linear-burn");
    expect(b.masking?.coeff).toBe(0.5);
    expect(b.masking?.brush.spacing).toBe(0.05);
    const again = presetOf(b).params;
    expect(again.get("MaskingBrush/MaskingCompositeOp")).toBe("linear_burn");
    expect(again.get("MaskingBrush/Preset/brush_definition")).toContain('diameter="42"');
    // (a picture tip's size is its longer side at its scale, as the original's: the masked brush's size is a part of that)
    const { addTipPicture } = await import("../../src/painting/tip");
    addTipPicture("tall-test.png", 10, 40, new Float32Array(400).fill(1));
    const tall = new Map([...base, ["brush_definition", '<Brush type="png_brush" filename="tall-test.png" scale="2" angle="0" spacing="0.1" useAutoSpacing="0" autoSpacingCoeff="1"/>']]);
    expect(brushFromPreset({ name: "t", engine: "paintbrush", params: tall }, "t.kpp").brush!.size).toBe(80);
  });
});

describe("a preset's pattern", () => {
  it("is found by its file's name, as the original finds it, not by where it was on its maker's computer; its strength off is full", async () => {
    const { addPattern } = await import("../../src/painting/resources");
    const base = presetOf(STARTER_BRUSHES[0]!).params;
    const where = "bundle://D:/Users/someone/krita/bundles/Krita_4_Default_Resources.bundle:patterns/14_texture-rock.png";
    const p = new Map([...base, ["Texture/Pattern/Enabled", "true"], ["Texture/Pattern/Name", where], ["Texture/Pattern/PatternFileName", where]]);
    const first = brushFromPreset({ name: "r", engine: "paintbrush", params: p }, "r.kpp");
    expect(first.missing).toEqual(["pattern:14_texture-rock.png"]);
    addPattern("14_texture-rock.png", 2, 2, new Uint8ClampedArray(16));
    expect(brushFromPreset({ name: "r", engine: "paintbrush", params: p }, "r.kpp").brush?.texture?.pattern).toBe("14_texture-rock.png");
    // (its strength switched off: full strength, never by pressure; switched on: by its sensor, and written back as it came)
    const strength = (on: string) => brushFromPreset({ name: "r", engine: "paintbrush", params: new Map([...p, ["PressureTexture/Strength/", on], ["Texture/Strength/Sensor", '<params id="pressure"/>'], ["Texture/Strength/UseCurve", "true"]]) }, "r.kpp").brush!;
    expect(strength("false").options.texture).toBeUndefined();
    expect(presetOf(strength("false")).params.get("PressureTexture/Strength/")).toBe("false");
    expect(strength("true").options.texture?.sensors[0]?.id).toBe("pressure");
  });
});

describe("the sketch engine's brushes", () => {
  it("are read from a preset with the original's defaults, and written back the same", async () => {
    const { ENGINE_DEFAULTS } = await import("../../src/painting/brush-pages");
    const d = ENGINE_DEFAULTS["sketchbrush"]!;
    const b = brushFromPreset({ name: d.name, engine: "sketchbrush", params: new Map([["paintop", "sketchbrush"], ...Object.entries(d.params), ["Sketch/probability", "0.25"], ["Sketch/magnetify", "false"]]) }, "s.kpp").brush!;
    expect(b.kind).toBe("sketch");
    expect(b.sketch).toMatchObject({ offset: 30, probability: 0.25, magnetify: false, makeConnection: true, distanceDensity: true, lineWidth: 1 });
    const back = brushFromPreset({ name: "s", engine: "sketchbrush", params: presetOf(b).params }, "s2.kpp").brush!;
    expect(back.sketch).toEqual(b.sketch);
  });
  it("draw a 1 px DDA line with a whole pixel at each step, and a Wu line shared between two pixels", async () => {
    const { sketchLine } = await import("../../src/painting/engine");
    const w = 8, h = 4, dda = new Float32Array(w * h * 4), wu = new Float32Array(w * h * 4);
    sketchLine(dda, w, h, 0.5, 0.5, 6.5, 2.5, 1, false, [1, 0, 0], 1);
    const lit = [...Array(w * h).keys()].filter((i) => dda[i * 4 + 3]! > 0);
    expect(lit.length).toBe(7);
    expect(lit.every((i) => dda[i * 4 + 3] === 1 && dda[i * 4] === 1)).toBe(true);
    sketchLine(wu, w, h, 0.5, 1.25, 6.5, 1.25, 1, true, [0, 0, 1], 1);
    expect(wu[(1 * w + 3) * 4 + 3]! + wu[(2 * w + 3) * 4 + 3]!).toBeCloseTo(1, 5);
  });
});

describe("the spray engine's brushes", () => {
  it("are read from a preset (its size the area's diameter, its tip's kept), and written back the same; an older file's spread read as it was", async () => {
    const { ENGINE_DEFAULTS } = await import("../../src/painting/brush-pages");
    const d = ENGINE_DEFAULTS["spraybrush"]!;
    const b = brushFromPreset({ name: d.name, engine: "spraybrush", params: new Map([["paintop", "spraybrush"], ...Object.entries(d.params), ["Spray/coverage", "0.5"], ["Spray/radialDistributionType", "clusterBased"]]) }, "s.kpp").brush!;
    expect(b.kind).toBe("spray");
    expect(b.size).toBe(100);
    expect(b.spray).toMatchObject({ tip: 5, count: 12, coverage: 0.005, spacing: 0.5, radial: { type: "cluster", centerBiased: false }, shape: { enabled: true, kind: 0, w: 6, h: 6 } });
    const back = brushFromPreset({ name: "s", engine: "spraybrush", params: presetOf(b).params }, "s2.kpp").brush!;
    expect(back.spray).toEqual(b.spray);
    expect(back.size).toBe(100);
    const old = brushFromPreset({ name: "o", engine: "spraybrush", params: new Map([["paintop", "spraybrush"], ["brush_definition", d.params["brush_definition"]!], ["Spray/gaussianDistribution", "true"], ["SprayShape/randomSize", "true"]]) }, "o.kpp").brush!;
    expect(old.spray?.radial).toMatchObject({ type: "gaussian", centerBiased: true });
    expect(old.spray?.dyn).toMatchObject({ enabled: false, randomSize: true });
  });
  it("spread their particles by the original's distributions: uniform over the area, a flat curve the same, clustering toward the centre", async () => {
    const { densityDist, sprayDists } = await import("../../src/painting/spray");
    const { SPRAY_DEFAULTS } = await import("../../src/painting/brushes");
    const at = (u: number) => () => u;
    const polar = densityDist(1000, 0, 1, (x) => 2 * x)!;
    expect(polar(at(0.25))).toBeCloseTo(0.5, 3);
    const uni = sprayDists(SPRAY_DEFAULTS);
    expect(uni.radial!(at(0.25))).toBeCloseTo(0.5, 6);
    const curve = sprayDists({ ...SPRAY_DEFAULTS, radial: { ...SPRAY_DEFAULTS.radial, type: "curve" } });
    expect(curve.radial!(at(0.25))).toBeCloseTo(0.5, 3);
    const cluster = sprayDists({ ...SPRAY_DEFAULTS, radial: { ...SPRAY_DEFAULTS.radial, type: "cluster", cluster: 10 } });
    expect(cluster.radial!(at(0.99))).toBeLessThanOrEqual(0.4);
  });
});

describe("the curve engine's brushes", () => {
  it("are read from a preset as the original's, and written back the same", async () => {
    const { ENGINE_DEFAULTS } = await import("../../src/painting/brush-pages");
    const d = ENGINE_DEFAULTS["curvebrush"]!;
    const b = brushFromPreset({ name: d.name, engine: "curvebrush", params: new Map([["paintop", "curvebrush"], ...Object.entries(d.params), ["Curve/smoothing", "true"], ["Curve/curvesOpacity", "0.4"]]) }, "c.kpp").brush!;
    expect(b.kind).toBe("curve");
    expect(b.curve).toEqual({ makeConnection: false, smoothing: true, history: 30, lineWidth: 1, opacity: 0.4 });
    const back = brushFromPreset({ name: "c", engine: "curvebrush", params: presetOf(b).params }, "c2.kpp").brush!;
    expect(back.curve).toEqual(b.curve);
    expect(presetOf(b).params.has("Curves opacityUseCurve")).toBe(true);
  });
});

describe("the grid engine's brushes", () => {
  it("are read from a preset (its size the grid's diameter) with their colour options, and written back the same", async () => {
    const { ENGINE_DEFAULTS } = await import("../../src/painting/brush-pages");
    const d = ENGINE_DEFAULTS["gridbrush"]!;
    const b = brushFromPreset({ name: d.name, engine: "gridbrush", params: new Map([["paintop", "gridbrush"], ...Object.entries(d.params), ["GridShape/shape", "1"], ["Grid/randomBorder", "true"], ["ColorOption/useRandomHSV", "true"], ["ColorOption/hue", "40"]]) }, "g.kpp").brush!;
    expect(b.kind).toBe("grid");
    expect(b.size).toBe(25);
    expect(b.grid).toMatchObject({ width: 25, height: 25, division: 2, scale: 1, shape: 1, randomBorder: true, colour: { randomHSV: true, hue: 40, perParticle: false } });
    const back = brushFromPreset({ name: "g", engine: "gridbrush", params: presetOf(b).params }, "g2.kpp").brush!;
    expect(back.grid).toEqual(b.grid);
  });
});

describe("the particle engine's brushes", () => {
  it("are read from a preset with the original's defaults, and written back the same", async () => {
    const { ENGINE_DEFAULTS } = await import("../../src/painting/brush-pages");
    const d = ENGINE_DEFAULTS["particlebrush"]!;
    const b = brushFromPreset({ name: d.name, engine: "particlebrush", params: new Map([["paintop", "particlebrush"], ["brush_definition", d.params["brush_definition"]!], ["Particle/gravity", "-0.5"]]) }, "p.kpp").brush!;
    expect(b.kind).toBe("particle");
    expect(b.particle).toEqual({ count: 50, iterations: 10, gravity: -0.5, weight: 0.2, scaleX: 0.3, scaleY: 0.3 });
    const back = brushFromPreset({ name: "p", engine: "particlebrush", params: presetOf(b).params }, "p2.kpp").brush!;
    expect(back.particle).toEqual(b.particle);
    // (the original's own particle, grid and deform presets keep no tip at all: read all the same)
    for (const engine of ["particlebrush", "gridbrush", "deformbrush"]) expect(brushFromPreset({ name: "t", engine, params: new Map([["paintop", engine]]) }, "t.kpp").brush).not.toBeNull();
  });
});

describe("the hatching engine's brushes", () => {
  it("are read from a preset (the first crossing tick on), and written back the same", async () => {
    const { ENGINE_DEFAULTS } = await import("../../src/painting/brush-pages");
    const d = ENGINE_DEFAULTS["hatchingbrush"]!;
    const b = brushFromPreset({ name: d.name, engine: "hatchingbrush", params: new Map([["paintop", "hatchingbrush"], ...Object.entries(d.params), ["Hatching/bool_nocrosshatching", "false"], ["Hatching/bool_plusthenminus", "true"], ["Hatching/bool_antialias", "true"]]) }, "h.kpp").brush!;
    expect(b.kind).toBe("hatching");
    expect(b.hatching).toEqual({ angle: -60, separation: 6, thickness: 1, originX: 50, originY: 50, crosshatching: 3, intervals: 2, antialias: true, background: false, subpixel: false });
    expect(b.options.separation).toBeTruthy();
    const back = brushFromPreset({ name: "h", engine: "hatchingbrush", params: presetOf(b).params }, "h2.kpp").brush!;
    expect(back.hatching).toEqual(b.hatching);
  });
  it("space their lines through the origin, and halve the separation at high input with two intervals", async () => {
    const { hatchLines, hatchSeparation } = await import("../../src/painting/engine");
    const { HATCHING_DEFAULTS } = await import("../../src/painting/brushes");
    expect(hatchSeparation(1, 6, 2)).toBe(3);
    expect(hatchSeparation(0.2, 6, 2)).toBe(6);
    const w = 20, h = 10, dab = new Float32Array(w * h * 4);
    hatchLines(dab, w, h, 0, 0, 90, 6, 1, { ...HATCHING_DEFAULTS, originX: 0, originY: 0 }, [0, 0, 0]);
    const cols = [...Array(w).keys()].filter((x) => dab[(5 * w + x) * 4 + 3]! > 0);
    expect(cols.length).toBe(4);
    expect(cols.slice(1).map((c, i) => c - cols[i]!)).toEqual([6, 6, 6]);
  });
});

describe("the deform engine's brushes", () => {
  it("are read from a preset (its size the brush's diameter), and written back the same", async () => {
    const { ENGINE_DEFAULTS } = await import("../../src/painting/brush-pages");
    const d = ENGINE_DEFAULTS["deformbrush"]!;
    const b = brushFromPreset({ name: d.name, engine: "deformbrush", params: new Map([["paintop", "deformbrush"], ...Object.entries(d.params), ["Deform/deformAction", "6"], ["Brush/density", "0.5"], ["Deform/bilinear", "true"]]) }, "d.kpp").brush!;
    expect(b.kind).toBe("deform");
    expect(b.size).toBe(20);
    expect(b.deform).toMatchObject({ mode: 6, density: 0.5, bilinear: true, amount: 0.2, spacing: 0.3, useOldData: false });
    const back = brushFromPreset({ name: "d", engine: "deformbrush", params: presetOf(b).params }, "d2.kpp").brush!;
    expect(back.deform).toEqual(b.deform);
  });
});

describe("the quick engine's brushes", () => {
  it("are read from a preset with no tip of their own (a hard round one, at its diameter), and written back the same", async () => {
    const b = brushFromPreset({ name: "q", engine: "roundmarker", params: new Map([["paintop", "roundmarker"], ["diameter", "12"], ["spacing", "0.05"], ["useAutoSpacing", "true"], ["autoSpacingCoeff", "0.8"]]) }, "q.kpp").brush!;
    expect(b.kind).toBe("quick");
    expect([b.size, b.spacing, b.autoSpacing, b.wash, b.tip.type]).toEqual([12, 0.05, 0.8, true, "auto"]);
    const back = brushFromPreset({ name: "q", engine: "roundmarker", params: presetOf(b).params }, "q2.kpp").brush!;
    expect([back.size, back.spacing, back.autoSpacing, back.kind]).toEqual([12, 0.05, 0.8, "quick"]);
  });
});

describe("the shape engine's brushes", () => {
  it("fill an outline by the winding or the even-odd rule, soft or hard at its edge", async () => {
    const { fillOutline } = await import("../../src/painting/shape-fill");
    // (a square of 10 with a square of 4 inside it going the same way: a hole only by even-odd)
    const ring = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0], [3, 3], [7, 3], [7, 7], [3, 7], [3, 3]] as [number, number][];
    const wind = new Float32Array(100), odd = new Float32Array(100), soft = new Float32Array(4);
    fillOutline(wind, 10, 10, 0, 0, ring, true, true);
    fillOutline(odd, 10, 10, 0, 0, ring, false, true);
    expect([wind[55], odd[55], odd[11]]).toEqual([1, 0, 1]);
    fillOutline(soft, 2, 2, 0, 0, [[0, 0], [1.5, 0], [1.5, 2], [0, 2]], true, false);
    expect([soft[0], soft[1]]).toEqual([1, 0.5]);
  });
  it("are read from a preset and written back the same", () => {
    const b = brushFromPreset({ name: "s", engine: "experimentbrush", params: new Map([["paintop", "experimentbrush"], ["Experiment/speedEnabled", "true"], ["Experiment/speed", "30"], ["Experiment/windingFill", "false"]]) }, "s.kpp").brush!;
    expect(b.kind).toBe("shape");
    expect(b.shape).toMatchObject({ speed: true, speedValue: 30, winding: false, smooth: true, smoothValue: 20 });
    expect(brushFromPreset({ name: "s", engine: "experimentbrush", params: presetOf(b).params }, "s2.kpp").brush!.shape).toEqual(b.shape);
  });
});

describe("the clone engine's brushes", () => {
  it("heal a copied patch: an even patch takes the colour of an even place it lands on", async () => {
    const { healPatch } = await import("../../src/painting/heal");
    const patch = new Uint8ClampedArray(5 * 5 * 4), under = new Uint8ClampedArray(5 * 5 * 4);
    for (let i = 0; i < 25; i++) patch.set([200, 40, 40, 255], i * 4), under.set([40, 40, 200, 255], i * 4);
    healPatch(patch, under, 5, 5);
    expect([...patch.subarray(48, 52)].map((v, i) => Math.abs(v - [40, 40, 200, 255][i]!) <= 2)).toEqual([true, true, true, true]);
  });
  it("are read from a preset and written back the same", async () => {
    const { ENGINE_DEFAULTS } = await import("../../src/painting/brush-pages");
    const b = brushFromPreset({ name: "c", engine: "duplicate", params: new Map([["paintop", "duplicate"], ...Object.entries(ENGINE_DEFAULTS["duplicate"]!.params), ["Duplicateop/Healing", "true"], ["Duplicateop/MoveSourcePoint", "false"]]) }, "c.kpp").brush!;
    expect(b.kind).toBe("clone");
    expect(b.clone).toEqual({ healing: true, moveSource: false, resetSource: false, fromAll: false });
    expect(brushFromPreset({ name: "c", engine: "duplicate", params: presetOf(b).params }, "c2.kpp").brush!.clone).toEqual(b.clone);
  });
});

describe("the tangent normal engine's brushes", () => {
  it("make a dab's colour from the pen: straight up the flat normal, by direction only across", async () => {
    const { tangentColour, TANGENT_DEFAULTS } = await import("../../src/painting/brushes");
    const pen = { pressure: 1, maxPressure: 1, speed: 0, angle: 0, startAngle: 0, twist: 0, tiltX: 0, tiltY: 0, tangential: 0, distance: 0, time: 0, index: 0, random: Math.random, strokeRandom: Math.random, viewAngle: 0 };
    expect(tangentColour(TANGENT_DEFAULTS, pen, 0)).toEqual([128, 128, 255]);
    // (the middle 128 or 127: cos 270° is not exactly 0 in floating point)
    expect(tangentColour({ ...TANGENT_DEFAULTS, direction: 1 }, pen, 0).map((c, i) => Math.abs(c - [0, 128, 0][i]!) <= 1)).toEqual([true, true, true]);
    expect(tangentColour({ ...TANGENT_DEFAULTS, red: 1 }, pen, 0)[0]).toBe(128);
  });
  it("are read from a preset and written back the same", async () => {
    const { ENGINE_DEFAULTS } = await import("../../src/painting/brush-pages");
    const b = brushFromPreset({ name: "t", engine: "tangentnormal", params: new Map([["paintop", "tangentnormal"], ...Object.entries(ENGINE_DEFAULTS["tangentnormal"]!.params), ["Tangent/swizzleRed", "1"], ["Tangent/directionType", "3"]]) }, "t.kpp").brush!;
    expect(b.kind).toBe("tangent");
    expect(b.tangent).toEqual({ red: 1, green: 2, blue: 4, direction: 3, elevation: 100, mix: 50 });
    expect(brushFromPreset({ name: "t", engine: "tangentnormal", params: presetOf(b).params }, "t2.kpp").brush!.tangent).toEqual(b.tangent);
  });
});

describe("the bristle engine's brushes", () => {
  it("draw each hair's way a pixel apart along its longer side, as the original's", async () => {
    const { hairWay } = await import("../../src/painting/engine");
    expect(hairWay(0, 0, 3, 1).map(([x, y]) => [x, +y.toFixed(3)])).toEqual([[0, 0], [1, 0.333], [2, 0.667], [3, 1], [3, 1]]);
    expect(hairWay(0, 0, 0, -2)).toEqual([[0, 0], [0, -1], [0, -2], [0, -2]]);
    expect(hairWay(NaN, 0, 1, 1)).toEqual([]);
  });
  it("are read from a preset and written back the same", async () => {
    const { ENGINE_DEFAULTS } = await import("../../src/painting/brush-pages");
    const b = brushFromPreset({ name: "h", engine: "hairybrush", params: new Map([["paintop", "hairybrush"], ...Object.entries(ENGINE_DEFAULTS["hairybrush"]!.params), ["HairyInk/enabled", "true"], ["HairyBristle/shear", "0.5"], ["HairyInk/inkDepletionCurve", "0,0;0.5,0.2;1,1;"]]) }, "h.kpp").brush!;
    expect(b.kind).toBe("bristle");
    expect(b.bristle).toMatchObject({ depletion: true, shear: 0.5, scale: 2, random: 2, opacity: true, curve: "0,0;0.5,0.2;1,1;" });
    expect(brushFromPreset({ name: "h", engine: "hairybrush", params: presetOf(b).params }, "h2.kpp").brush!.bristle).toEqual(b.bristle);
  });
});

describe("the MyPaint engine's brushes", () => {
  it("follow the pen by lines through their points, and lay a dab every half radius along the way", async () => {
    const { MyPaintBrush, MYPAINT_DEFAULT_JSON, dabAlpha, mappingValue, myPaintMappings } = await import("../../src/painting/mypaint");
    const maps = myPaintMappings(MYPAINT_DEFAULT_JSON)!;
    expect(mappingValue(maps[1]!, [0.25])).toBe(0.25);
    expect(myPaintMappings("{}")).toBeNull();
    const dabs: number[] = [];
    const surface = { drawDab: (x: number) => (dabs.push(x), true), getColor: (): [number, number, number, number] => [0, 0, 0, 0] };
    const b = new MyPaintBrush(maps, () => 0.5);
    b.strokeTo(surface, [0, 0, 0], 0, 0, 1, 0, 0, 1);
    // (40 px at a radius of e², two dabs a radius: 10 dabs, the rest carried on)
    b.strokeTo(surface, [0, 0, 0], 40, 0, 1, 0, 0, 0.1);
    expect([dabs.length, +dabs[0]!.toFixed(1)]).toEqual([10, 3.7]);
    expect([dabAlpha(10, 10, 10.5, 10.5, 10, 0.8, 1, 90), dabAlpha(30, 10, 10.5, 10.5, 10, 0.8, 1, 90)]).toEqual([1, 0]);
  });
  it("are read from a preset and written back the same, their size the diameter of their radius", () => {
    const json = JSON.stringify({ version: 3, settings: { radius_logarithmic: { base_value: 3, inputs: {} }, hardness: { base_value: 0.5, inputs: { pressure: [[0, 0], [1, 0.3]] } } } });
    const b = brushFromPreset({ name: "m", engine: "mypaintbrush", params: new Map([["paintop", "mypaintbrush"], ["MyPaint/json", json]]) }, "m.kpp").brush!;
    expect([b.kind, +b.size.toFixed(2)]).toEqual(["mypaint", 40.17]);
    const back = presetOf(b).params, j = JSON.parse(back.get("MyPaint/json")!);
    expect([+j.settings.radius_logarithmic.base_value.toFixed(3), j.settings.hardness.inputs.pressure, back.get("MyPaint/opcity")]).toEqual([3, [[0, 0], [1, 0.3]], "1"]);
    expect(brushFromPreset({ name: "m", engine: "mypaintbrush", params: back }, "m2.kpp").brush!.size).toBeCloseTo(b.size, 6);
    // (as the original saves it: its brush in base64, a "bytearray" param, read back as its text)
    const saved = readPresetXml(`<Preset paintopid="mypaintbrush" name="m"><param name="MyPaint/json" type="bytearray">${btoa(json)}</param></Preset>`)!;
    expect(brushFromPreset(saved, "m3.kpp").brush!.size).toBeCloseTo(b.size, 6);
  });
  it("reads and writes a text tip as the original keeps it (its text, font, pipe mode and scale)", () => {
    const def = '<Brush type="kis_text_brush" spacing="0.2" text="A &quot;b&quot;" font="Serif,12,-1,5,75,1,0,0,0,0" pipe="true" scale="0.5" angle="0" BrushVersion="2"/>';
    const b = brushFromPreset({ name: "t", engine: "paintbrush", params: new Map([["paintop", "paintbrush"], ["brush_definition", def]]) }, "t.kpp").brush!;
    expect(b.tip).toMatchObject({ type: "text", text: 'A "b"', font: "Serif,12,-1,5,75,1,0,0,0,0", pipe: true, scale: 0.5 });
    const back = presetOf(b).params.get("brush_definition")!;
    expect(back).toContain('type="kis_text_brush"');
    expect(brushFromPreset({ name: "t", engine: "paintbrush", params: new Map([["paintop", "paintbrush"], ["brush_definition", back]]) }, "t.kpp").brush!.tip).toEqual(b.tip);
    expect(cssFont("Serif,12,-1,5,75,1,0,0,0,0")).toBe('italic 700 16px "Serif", sans-serif');
  });
});

describe("a bundle's meta.xml", () => {
  it("is read as the original reads it: elements by name, user-defined ones by meta:name, tags left out, the first of a name kept", async () => {
    const { bundleMeta } = await import("../../src/painting/brush-file");
    const m = bundleMeta('<meta:meta><dc:title>A &amp; B</dc:title><cd:creator>Old</cd:creator><meta:meta-userdefined meta:name="email" meta:value="a@b.c"/><meta:meta-userdefined meta:name="tag" meta:value="x"/><dc:title>Second</dc:title></meta:meta>');
    expect([m.get("dc:title"), m.get("dc:creator"), m.get("meta:email"), m.has("meta:tag")]).toEqual(["A & B", "Old", "a@b.c", false]);
  });
});
