import { describe, expect, it } from "vitest";
import { assetsOfStyles, ADJUSTMENT_KIND, COLOUR_KIND, GRADIENT_KIND, PALETTE_KIND, STYLE_KINDS, TEXT_KIND, StyleLibrary, cleanStyles, kindById } from "../../src/assets/styles";
import type { StyleItem } from "../../src/assets/styles";

const id = (n: number): string => n.toString(16).padStart(32, "0");
const lib = () => {
  const saved: StyleItem[][] = [];
  let n = 0;
  const l = new StyleLibrary(async (items) => void saved.push([...items]), () => id(++n));
  return { l, saved };
};

describe("styles (ADR 0120)", () => {
  it("has one registry: each kind says how to check, say and show its data", () => {
    expect(STYLE_KINDS.map((k) => k.id)).toEqual(["adjustment", "gradient", "colour", "palette", "text", "pattern", "balloon", "comic", "lines3d", "pen", "brush", "layout", "ratio", "export", "exportname"]);
    // A 3D line style keeps only what lines are, each sound: an unknown key goes, a number past its range is held to it.
    const lines = kindById("lines3d")!.validate({ linesShow: "only", linesWidth: 99, toneMode: "hatch", bogus: 1 }) as Record<string, unknown>;
    expect(lines["linesWidth"]).toBe(8);
    expect(lines["toneMode"]).toBe("hatch");
    expect(lines).not.toHaveProperty("bogus");
    expect(lines).not.toHaveProperty("yaw");
    expect(kindById("lines3d")!.validate("ink")).toBeNull();
    expect(kindById("lines3d")!.summary(lines)).toBe("Lines only · hatching");
    expect(kindById("ratio")!.validate(16 / 9)).toBeCloseTo(16 / 9);
    expect(kindById("ratio")!.validate(0)).toBeNull();
    expect(kindById("ratio")!.summary(16 / 9)).toBe("16 : 9");
    expect(kindById("adjustment")).toBe(ADJUSTMENT_KIND);
    expect(ADJUSTMENT_KIND.validate({ exposure: 20.4, blur: 0, grain: 500 })).toEqual({ exposure: 20, grain: 200 }); // (grain goes to 200: ADR 0189)
    expect(ADJUSTMENT_KIND.validate({ exposure: 0 })).toBeNull();
    expect(ADJUSTMENT_KIND.summary({ exposure: 20, contrast: -10, tint: 5, blur: 4, grain: 9 })).toBe("Exposure +20, Contrast −10, Tint +5 and 2 more");
    expect(COLOUR_KIND.validate("#2563EB")).toBe("#2563eb");
    expect(COLOUR_KIND.validate("blue")).toBeNull();
    expect(COLOUR_KIND.look!("#2563eb")).toEqual({ swatches: ["#2563eb"] });
    expect(TEXT_KIND.validate({ sizePx: 24, align: "center", color: "#ABCDEF", lineHeight: 1.5 })).toEqual({ sizePx: 24, align: "center", color: "#abcdef", lineHeight: 1.5 });
    expect(TEXT_KIND.validate({ sizePx: 0 })).toBeNull(); // out of range
    expect(TEXT_KIND.validate({ align: "middle" })).toBeNull();
    expect(TEXT_KIND.validate({})).toBeNull(); // nothing to keep
    expect(TEXT_KIND.summary({ sizePx: 24, align: "center", lineHeight: 1.5 })).toBe("24 px · center · line 1.5");
  });

  it("saves, names, renames and removes, writing the list every time", async () => {
    const { l, saved } = lib();
    const a = await l.add("adjustment", "", { exposure: 30 });
    expect(a!.name).toBe("Adjustment 1");
    const b = await l.add("adjustment", "  Warm  ", { temperature: 40 });
    expect(b!.name).toBe("Warm");
    expect((await l.add("adjustment", "x", {}))).toBeNull(); // nothing to save
    expect((await l.add("colour", "", "nope"))).toBeNull();
    await l.add("colour", "Sky", "#2563eb");
    expect(l.of("adjustment").map((s) => s.name)).toEqual(["Adjustment 1", "Warm"]);
    await l.rename(a!.id, "Bright");
    await l.remove(b!.id);
    expect(l.items.map((s) => s.name)).toEqual(["Bright", "Sky"]);
    expect(saved.length).toBe(5);
    expect(l.nextName("adjustment")).toBe("Adjustment 2");
  });

  it("a name is one style's: saved, renamed or copied with one another has, it is numbered; the same value saved twice is found", async () => {
    const { l } = lib();
    const a = (await l.add("colour", "Twin", "#3366cc"))!, b = (await l.add("colour", "twin", "#3366cc"))!;
    expect([a.name, b.name]).toEqual(["Twin", "twin 2"]);
    expect((await l.add("gradient", "Twin", { type: "linear", x0: 0, y0: 0, x1: 1, y1: 0, stops: [{ o: 0, c: "#000000" }, { o: 1, c: "#ffffff" }] }))!.name, "another kind may").toBe("Twin");
    expect(await l.rename(b.id, "Twin")).toBe("Twin 2");
    expect(await l.rename(a.id, "TWIN"), "its own").toBe("TWIN");
    expect(l.sameAs("colour", "#3366CC")?.id).toBe(a.id);
    expect(l.sameAs("colour", "#3366cd")).toBeUndefined();
  });

  it("a palette's colours are known by an id, kept when they are sorted, changed or given again without it", async () => {
    const { l } = lib(), p = (await l.add("palette", "Autumn", { colours: [{ c: "#aa0000" }, { c: "#00aa00" }, { c: "#0000aa" }] }))!;
    const cols = () => (l.items[0]!.data as { colours: Array<{ c: string; id?: string }> }).colours;
    const red = (await l.colourOf(p.id, 0))!, blue = (await l.colourOf(p.id, 2))!;
    expect((await l.colourOf(p.id, 0))!.link, "the same each time").toBe(red.link);
    const idOf = (link: string) => link.split(":")[1];
    await l.update(p.id, { colours: [...cols()].reverse() });
    expect(cols().map((c) => c.id)).toEqual([idOf(blue.link), undefined, idOf(red.link)]);
    // (as an agent gives them, with no ids: the same colour keeps its own, a changed one the id of its place)
    await l.update(p.id, { colours: [{ c: "#0000aa" }, { c: "#00aa00" }, { c: "#ff8800" }] });
    expect(cols()[0]!.id).toBe(idOf(blue.link));
    expect(cols()[2]).toEqual({ c: "#ff8800", id: idOf(red.link) });
    expect(await l.colourOf(p.id, 9)).toBeNull();
  });

  it("a write that fails is not kept on screen either", async () => {
    const l = new StyleLibrary(async () => { throw new Error("read-only"); }, () => id(1));
    await l.add("colour", "a", "#112233");
    expect(l.items).toEqual([]);
  });

  it("reads back only what is sound, keeps a kind it does not know, and never trusts a stored shape", () => {
    const ok = { id: id(1), kind: "adjustment", name: "A", at: 5, data: { exposure: 5 } };
    const future = { id: id(2), kind: "stroke-style", name: "Pal", at: 6, data: { colours: ["#000000"] } };
    const cleaned = cleanStyles([ok, future, { ...ok, id: id(3), data: { exposure: 0 } }, { ...ok, id: "x" }, { ...ok, name: "  " }, { ...ok, id: id(1) }, null, "junk"]);
    expect(cleaned.map((s) => s.id)).toEqual([id(1), id(2)]);
    expect(cleanStyles("not a list")).toEqual([]);
  });

  it("keeps gradients and palettes, checks them, shows them and edits them in place", async () => {
    const g = { type: "linear", x0: 0, y0: 0.5, x1: 1, y1: 0.5, stops: [{ o: 0, c: "#ff0000" }, { o: 1, c: "#0000ff" }] };
    expect(GRADIENT_KIND.validate(g)).toEqual(g);
    expect(GRADIENT_KIND.validate("#ff0000")).toBeNull();
    expect(GRADIENT_KIND.validate({ ...g, stops: [g.stops[0]] })).toBeNull();
    expect(GRADIENT_KIND.summary(g)).toBe("Linear · 2 stops");
    expect(GRADIENT_KIND.look!(g).bar).toBe("linear-gradient(90deg, #ff0000 0%, #0000ff 100%)");
    expect(PALETTE_KIND.validate({ colours: [{ c: "#FF8800", name: " Orange " }, { c: "#102030" }] })).toEqual({ colours: [{ c: "#ff8800", name: "Orange" }, { c: "#102030" }] });
    expect(PALETTE_KIND.validate({ colours: [] })).toBeNull();
    expect(PALETTE_KIND.validate({ colours: [{ c: "red" }] })).toBeNull();
    expect(PALETTE_KIND.summary({ colours: [{ c: "#000000" }] })).toBe("1 colour");
    const { l } = lib();
    const p = (await l.add("palette", "Brand", { colours: [{ c: "#ff8800" }] }))!;
    expect(await l.update(p.id, { colours: [{ c: "#ff8800" }, { c: "#00ff00", name: "Green" }] })).toBe(true);
    expect(await l.update(p.id, { colours: "no" })).toBe(false);
    expect((l.items[0]!.data as { colours: unknown[] }).colours).toHaveLength(2);
    const copy = (await l.duplicate(p.id))!;
    expect(copy.name).toBe("Brand copy");
    expect(l.items.map((s) => s.name)).toEqual(["Brand", "Brand copy"]);
  });
});

describe("saved styles", () => {
  it("have no limit, and a balloon's whole look is kept", () => {
    const many = Array.from({ length: 1200 }, (_, i) => ({ id: i.toString(16).padStart(32, "0"), kind: "colour", name: `C${i}`, at: 1, data: "#112233" }));
    expect(cleanStyles(many).length).toBe(1200);
    const data = { body: "oval", round: 35, bumps: 12, depth: 18, sides: 6, wobble: 0, seed: 1, full: { unit: 0, w: 10, h: 10, tails: [], paint: { fill: "#fff" } } };
    expect(cleanStyles([{ id: "b".repeat(32), kind: "balloon", name: "B", at: 1, data }])[0]!.data).toEqual(data);
  });
  it("find the files they use", () => {
    const h = "a".repeat(64);
    expect(assetsOfStyles([{ data: { full: { text: { look: { assetId: h } } } } }])).toEqual([h]);
  });
});
