import { describe, expect, it } from "vitest";
import { artHex, artOf, cleanArtistic } from "../../src/painting/artistic-panel";

describe("the Artistic Color Selector's colour models", () => {
  it("goes from #rrggbb to each model and back to the same colour", () => {
    for (const m of ["hsy", "hsv", "hsl", "hsi"] as const)
      for (const hex of ["#ff0000", "#3366cc", "#808080", "#24242a", "#ffffff", "#000000", "#12ab7f"]) {
        const [h, s, x] = artOf(m, hex);
        expect([m, hex, artHex(m, h, s, x)]).toEqual([m, hex, hex]);
      }
  });
  it("HSY: the original's weighted HSL with its luma weights and gamma (red at a middle value is nearly pure red)", () => {
    expect(artHex("hsy", 0, 1, 0.5)).toBe("#ff1313");
    expect(artHex("hsy", 0, 0, 0.5)).toBe(artHex("hsy", 0.5, 0, 0.5)); // (no saturation: a grey whatever the hue)
    expect(artHex("hsy", 0.3, 1, 1)).toBe("#ffffff");
  });
  it("keeps settings within the original's ranges", () => {
    const s = cleanArtistic({ model: "hsl", pieces: 99, rings: 0, lights: 1, luma: [2, 0.5, 0.1, 2.2], defaults: [0, 7, 11] });
    expect([s.model, s.pieces, s.rings, s.lights, s.luma[0], s.luma[1], s.defaults[0]]).toEqual(["hsl", 48, 1, 1, 0.2126, 0.5, 1]);
  });
});
