import { describe, expect, it } from "vitest";
import { PAINTING_ACTIONS } from "../../src/painting/actions";
import { pieActionId, pieActions } from "../../src/painting/pie-actions";
import { closestSwatch, colourStep, hsyToRgb, rgbToHsy } from "../../src/painting/colour-steps";
import { hexToHsv, minimalShades, myPaintShadeAt, rgbHex } from "../../src/painting/colour-popups";
import { readOwnKeys } from "../../src/painting/quick";

type Opt = { name: string; type: string; choices?: readonly string[]; min?: number; max?: number; required?: boolean };
const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

describe("the action pie's catalogue, as the original's action pies", () => {
  const list = pieActions();
  it("gives every value its own id", () => {
    const ids = list.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("runs only commands that exist, with options each command takes and allows", () => {
    for (const a of list) {
      if (a.id === "theme:menu=true") continue; // (the themes' menu, which the painting opens itself)
      const spec = PAINTING_ACTIONS[a.run] as { options?: readonly Opt[] } | undefined;
      expect(spec, a.id).toBeTruthy();
      const opts = spec!.options ?? [];
      for (const [k, v] of Object.entries(a.opts ?? {})) {
        const o = opts.find((x) => x.name === k);
        expect(o, `${a.id}: ${k}`).toBeTruthy();
        if (o!.choices) expect(o!.choices, `${a.id}: ${k}`).toContain(v);
        if (o!.type === "boolean") expect(typeof v, `${a.id}: ${k}`).toBe("boolean");
        if (o!.type === "number") {
          expect(typeof v).toBe("number");
          if (o!.min !== undefined) expect(v as number).toBeGreaterThanOrEqual(o!.min);
          if (o!.max !== undefined) expect(v as number).toBeLessThanOrEqual(o!.max);
        }
      }
      // (a command that needs an option it is not given cannot run from a pie)
      for (const o of opts) if (o.required) expect(a.opts && o.name in a.opts, `${a.id} needs ${o.name}`).toBeTruthy();
    }
  });
  it("holds the original's groups first, then every other command that runs on its own", () => {
    const groups = [...new Set(list.map((a) => a.group))];
    expect(groups.slice(0, 3)).toEqual(["File", "Canvas navigation", "Canvas toggles"]);
    expect(groups.at(-1)).toBe("More commands");
    const runs = new Set(list.map((a) => a.run));
    for (const [id, spec] of Object.entries(PAINTING_ACTIONS) as Array<[string, { options?: readonly Opt[] }]>) {
      if (["quick", "pieList", "pieNew", "pieRename", "pieDelete", "keyNew", "keyList", "keyEdit", "keyRename", "keyDelete"].includes(id)) continue;
      if ((spec.options ?? []).some((o) => o.required)) continue;
      expect(runs.has(id as never), id).toBe(true);
    }
  });
  it("keeps the ids the pies kept before (the layer's switches, a command alone)", () => {
    const ids = new Set(list.map((a) => a.id));
    for (const id of ["layerVisible", "layerLock", "layerInherit", "alphaLock", "mirrorX", "wrapAround", "eraser", "mirror"]) expect(ids.has(id), id).toBe(true);
    expect(pieActionId("imageRotate", { target: "layers", angle: 90 })).toBe("imageRotate:angle=90,target=layers");
  });
  it("has each action the report found missing, under the original's name", () => {
    const names = new Set(list.map((a) => a.name));
    for (const n of ["Instant Preview Mode", "Toggle Brush Outline", "Toggle Selection Display Mode", "Rename Current Layer", "Toggle Layer Soloing", "Move Into Previous Group", "Move Into Next Group", "Make Brush Colour Lighter", "Make Brush Colour Darker", "Make Brush Colour More Saturated", "Make Brush Colour More Desaturated", "Shift Brush Colour Hue Clockwise", "Shift Brush Colour Hue Counter Clockwise", "Make Brush Colour More Red", "Make Brush Colour More Green", "Make Brush Colour More Blue", "Make Brush Colour More Yellow", "Increase Flow", "Decrease Flow", "Increase Fade", "Decrease Fade", "Increase Scatter", "Decrease Scatter", "Patterns", "Choose Foreground And Background Colours", "Show Snap Options Popup", "Show Brush Presets", "Use Pen Pressure", "Brush Option Slider 1", "Brush Option Slider 5", "Open Foreground Colour Selector", "Open Background Colour Selector", "Export Layers", "Show Coordinates", "Set Copy From", "Search Actions", "Show Docker Titlebars", "Docker Box", "Hide File Toolbar", "Hide Brushes And Stuff Toolbar", "Show Colour Selector", "Show My Paint Shade Selector", "Show Minimal Shade Selector", "Show Colour History", "Eraser Preset", "Eraser Select Preset", "Brush Select Preset", "Force Palette Colors"]) expect(names.has(n), n).toBe(true);
    expect(names.has("Detach Canvas")).toBe(false); // (one window: nothing to take the canvas out of)
    expect(names.has("Lock Toolbars")).toBe(false); // (the bars cannot be dragged: nothing to lock)
  });
});

describe("colour steps, as the original's (Krita's canvas controls)", () => {
  it("goes from RGB to HSY' and back", () => {
    for (const [r, g, b] of [[0.2, 0.5, 0.9], [1, 0, 0], [0.5, 0.5, 0.5], [0.05, 0.9, 0.3]] as const) {
      const [h, s, y] = rgbToHsy(r, g, b);
      const [r2, g2, b2] = hsyToRgb(h, s, y);
      expect(r2).toBeCloseTo(r, 4);
      expect(g2).toBeCloseTo(g, 4);
      expect(b2).toBeCloseTo(b, 4);
    }
  });
  it("makes a grey lighter and darker and keeps it grey", () => {
    const up = rgb(colourStep("#808080", "lightness", 1)), down = rgb(colourStep("#808080", "lightness", -1));
    expect(up[0]).toBeGreaterThan(128);
    expect(down[0]).toBeLessThan(128);
    expect(new Set(up).size).toBe(1);
    expect(new Set(down).size).toBe(1);
  });
  it("leaves a grey's hue and saturation as they are when there is none", () => {
    expect(colourStep("#808080", "hue", 1)).toBe("#808080");
    expect(colourStep("#808080", "saturation", -1)).toBe("#808080");
  });
  it("saturates and desaturates a colour", () => {
    const sat = (hex: string): number => {
      const [r, g, b] = rgb(hex);
      return Math.max(r, g, b) - Math.min(r, g, b);
    };
    expect(sat(colourStep("#8a6a5a", "saturation", 1))).toBeGreaterThan(sat("#8a6a5a"));
    expect(sat(colourStep("#8a6a5a", "saturation", -1))).toBeLessThan(sat("#8a6a5a"));
  });
  it("makes a colour redder or greener, bluer or yellower", () => {
    const [r0, , b0] = rgb("#808080");
    expect(rgb(colourStep("#808080", "red", 1))[0]).toBeGreaterThan(r0);
    expect(rgb(colourStep("#808080", "red", -1))[0]).toBeLessThan(r0);
    expect(rgb(colourStep("#808080", "blue", 1))[2]).toBeGreaterThan(b0);
    expect(rgb(colourStep("#808080", "blue", -1))[2]).toBeLessThan(b0);
  });
  it("turns the hue both ways and back", () => {
    const a = colourStep("#c04040", "hue", 1), back = colourStep(a, "hue", -1);
    expect(a).not.toBe("#c04040");
    const d = rgb(back).map((v, i) => Math.abs(v - rgb("#c04040")[i]!));
    expect(Math.max(...d)).toBeLessThanOrEqual(2);
  });
  it("finds the palette's closest colour", () => {
    expect(closestSwatch("#ff0000", ["#00ff00", "#ff0000", "#0000ff"])).toBe("#ff0000");
    expect(closestSwatch("#f01010", ["#00ff00", "#ff0000", "#0000ff"])).toBe("#ff0000");
    expect(closestSwatch("#101010", ["#ffffff", "#000000"])).toBe("#000000");
  });
});

describe("the original's shade selectors", () => {
  it("shows the colour itself in the minimal selector's middle patches", () => {
    const hsv = hexToHsv("#3080c0"), row = minimalShades(hsv, 10, 0.2, 0, 0);
    expect(row).toHaveLength(10);
    const mid = rgbHex(...row[4]!), mid2 = rgbHex(...row[5]!);
    const close = (a: string): number => Math.max(...rgb(a).map((v, i) => Math.abs(v - rgb("#3080c0")[i]!)));
    expect(Math.min(close(mid), close(mid2))).toBeLessThanOrEqual(30);
  });
  it("paints every pixel of the MyPaint shade selector inside its square", () => {
    const hsv = hexToHsv("#3080c0");
    for (const [x, y] of [[0, 0], [139, 139], [279, 279], [20, 200]] as const) {
      const c = myPaintShadeAt(x, y, 280, hsv);
      for (const v of c) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(255);
      }
    }
  });
});

describe("quick keys of your own, as the original's templates", () => {
  it("keeps only keys it can run, with steps it knows", () => {
    const keys = readOwnKeys(JSON.stringify({ keys: [
      { id: "key.made1", name: "Grid while held", type: "held", what: "toggle", toggle: "grid", steps: ["paintable", "tempOn:isolate", "rm -rf"] },
      { id: "key.made2", name: "Flow", type: "tracker", x: "flow", y: "layerOpacity", strategy: "visible" },
      { id: "key.made3", type: "cycle", what: "zoom", values: ["50", "100", 7] },
      { id: "key.made4", type: "rotation", what: "brushAngle" },
      { id: "elsewhere", type: "held" },
      { id: "key.made5", type: "cycle", what: "nothing" },
    ] }));
    expect(keys.map((k) => k.id)).toEqual(["key.made1", "key.made2", "key.made3", "key.made4"]);
    expect(keys[0]).toMatchObject({ type: "held", toggle: "grid", steps: ["paintable", "tempOn:isolate"] });
    expect(keys[1]).toMatchObject({ type: "tracker", strategy: "visible", x: { what: "flow" }, y: { what: "layerOpacity" } });
    expect(keys[2]).toMatchObject({ type: "cycle", what: "zoom", values: ["50", "100"] });
    expect(keys[3]).toMatchObject({ type: "rotation", what: "brushAngle", ccw: true, offset: 90, divisions: 24 });
  });
});
