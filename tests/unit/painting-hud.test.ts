import { describe, expect, it } from "vitest";
import { cleanHud, HUD_PROPS, hudSet, hudShown, hudValue } from "../../src/painting/brush-hud";

describe("On-Canvas Brush Editor", () => {
  const smudge = (params: Record<string, string>) => ({ id: "b", name: "B", engine: "colorsmudge", params: new Map(Object.entries(params)), size: 12.4, opacity: 0.5, angle: 30, edited: false });
  it("shows the original's choice per engine, or the one kept", () => {
    expect(hudShown("paintbrush", {}).map((p) => p.id)).toEqual(["size", "opacity", "angle"]);
    expect(hudShown("paintbrush", { paintbrush: ["flow"] }).map((p) => p.id)).toEqual(["flow"]);
  });
  it("reads and writes values as shown", () => {
    const len = HUD_PROPS["colorsmudge"]!.find((p) => p.id === "smudge_length")!;
    expect(hudValue(len, smudge({ SmudgeRateValue: "0.25" }))).toBe(25);
    expect(hudSet(len, 40)).toEqual(["brushSettings", { set: { SmudgeRateValue: "0.4" } }]);
    const alpha = HUD_PROPS["colorsmudge"]!.find((p) => p.id === "smudge_smear_alpha")!;
    expect(hudValue(alpha, smudge({}))).toBe(true);
    expect(hudSet(alpha, false)).toEqual(["brushSettings", { set: { SmudgeRateSmearAlpha: "false" } }]);
    expect(hudSet(HUD_PROPS["paintbrush"]![0]!, 20)).toEqual(["size", { px: 20 }]);
  });
  it("cleans what is kept", () => {
    expect(cleanHud({ paintbrush: ["size", "size", "nope"], unknown: ["size"], spraybrush: "x" })).toEqual({ paintbrush: ["size"] });
  });
});
