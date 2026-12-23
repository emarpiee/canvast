import { describe, expect, it } from "vitest";
import { mixHex, mixesOf, mixerStart } from "../../src/painting/mixer-panel";

describe("the Digital Colors Mixer's mix", () => {
  it("is the first colour at 0, the second at 255, and v parts of the second between", () => {
    expect(mixHex("#000000", "#ffffff", 0)).toBe("#000000");
    expect(mixHex("#000000", "#ffffff", 255)).toBe("#ffffff");
    expect(mixHex("#000000", "#ffffff", 125)).toBe("#7d7d7d");
    expect(mixHex("#ff0000", "#0000ff", 51)).toBe("#cc0033");
  });
  it("mixes each column's colour with the foreground, and the row's two colours", () => {
    const m = mixesOf(mixerStart(), "#ff0000");
    expect(m).toHaveLength(7);
    expect(m[0]).toBe("#7d0000");
    expect(m[6]).toBe("#7d7d7d");
  });
});
