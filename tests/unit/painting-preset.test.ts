import { describe, expect, it } from "vitest";
import { STARTER_BRUSHES } from "../../src/painting/brushes";
import { brushFromPreset } from "../../src/painting/brush-file";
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
    expect(again.sensors.filter((s) => s.active).map((s) => s.id)).toEqual(["pressure", "speed"]);
  });
});
