import { describe, expect, it } from "vitest";
import { applyRule, cleanFileName, ruleProblem, splitName } from "../../src/doc/rename-rules";
import { refusedElsewhere } from "../../src/doc/file-names";

const names = ["a.png", "b.png", "My Photo.JPG", "notes"];

describe("batch rename rules (ADR 0085)", () => {
  it("splits a name and its extension", () => {
    expect(splitName("model.final.glb")).toEqual({ stem: "model.final", ext: ".glb" });
    expect(splitName("notes")).toEqual({ stem: "notes", ext: "" });
    expect(splitName(".hidden")).toEqual({ stem: ".hidden", ext: "" });
    expect(splitName("a.toolongextension")).toEqual({ stem: "a.toolongextension", ext: "" });
  });
  it("enumerate: # becomes ascending numbers, a run of # is zero-padded, the extension stays", () => {
    expect(applyRule(names, { mode: "enumerate", pattern: "Shot #", start: 1, keepExt: true })).toEqual(["Shot 1.png", "Shot 2.png", "Shot 3.JPG", "Shot 4"]);
    expect(applyRule(["x.png", "y.png"], { mode: "enumerate", pattern: "img-###", start: 8, keepExt: true })).toEqual(["img-008.png", "img-009.png"]);
    expect(applyRule(["x.png"], { mode: "enumerate", pattern: "New name", start: 1, keepExt: true })).toEqual(["New name 1.png"]); // no #: the number follows
    expect(applyRule(["x.png"], { mode: "enumerate", pattern: "{name}_#", start: 1, keepExt: true })).toEqual(["x_1.png"]);
    expect(applyRule(["x.png"], { mode: "enumerate", pattern: "n#", start: 1, keepExt: false })).toEqual(["n1"]); // the extension is part of what is replaced
    // a date as the pattern says: the day set, or each one's own (its date added)
    expect(applyRule(["x.png"], { mode: "enumerate", pattern: "{date:YYYYMMDD}-##", start: 1, keepExt: true, dateSource: "fixed", fixedDate: "2025-03-09" })).toEqual(["20250309-01.png"]);
    expect(applyRule(["a.png", "b.png"], { mode: "enumerate", pattern: "{date:DD.MM}_{name}", start: 1, keepExt: true, dateSource: "own" }, [new Date(2026, 0, 2).getTime(), new Date(2026, 4, 6).getTime()])).toEqual(["02.01_a 1.png", "06.05_b 2.png"]);
  });
  it("replace text: plain or regular expression, with or without case", () => {
    expect(applyRule(names, { mode: "replace", find: "PHOTO", with: "pic", matchCase: false, regex: false, keepExt: true })[2]).toBe("My pic.JPG");
    expect(applyRule(names, { mode: "replace", find: "PHOTO", with: "pic", matchCase: true, regex: false, keepExt: true })[2]).toBe("My Photo.JPG");
    expect(applyRule(["a1.png", "b22.png"], { mode: "replace", find: "(\\d+)", with: "[$1]", matchCase: true, regex: true, keepExt: true })).toEqual(["a[1].png", "b[22].png"]);
    expect(applyRule(["a.b.png"], { mode: "replace", find: ".", with: "_", matchCase: true, regex: false, keepExt: true })).toEqual(["a_b.png"]); // a dot is a dot, not any character
    expect(applyRule(["a.png"], { mode: "replace", find: "", with: "x", matchCase: true, regex: false, keepExt: true })).toEqual(["a.png"]);
  });
  it("add text before or after the name, before the extension", () => {
    expect(applyRule(["a.png", "notes"], { mode: "add", text: "old-", where: "before", keepExt: true })).toEqual(["old-a.png", "old-notes"]);
    expect(applyRule(["a.png", "notes"], { mode: "add", text: "_v2", where: "after", keepExt: true })).toEqual(["a_v2.png", "notes_v2"]);
    expect(applyRule(["a.png"], { mode: "add", text: "_v2", where: "after", keepExt: false })).toEqual(["a.png_v2"]);
  });
  it("tidy names: lowercase, _ between words, - between parts; the ending kept in lowercase, never made up", () => {
    expect(applyRule(["Hand Study (Side).PNG", "what?.png", "README", "art.kra~", "já está.txt"], { mode: "tidy", keepExt: true })).toEqual(["hand_study-side.png", "what.png", "readme", "art.kra~", "já_está.txt"]);
    expect(applyRule(["hand_study.png"], { mode: "tidy", keepExt: true }), "already tidy: the same").toEqual(["hand_study.png"]);
    expect(applyRule(["old-Shot 05.dat"], { mode: "tidy", keepExt: true })).toEqual(["old-shot_05.dat"]);
    expect(applyRule(["???.png"], { mode: "tidy", keepExt: true }), "nothing left of it").toEqual(["file.png"]);
  });
  it("set, change or remove the extension", () => {
    expect(applyRule(["a.png", "notes"], { mode: "extension", ext: "jpg" })).toEqual(["a.jpg", "notes.jpg"]);
    expect(applyRule(["a.png"], { mode: "extension", ext: ".webp" })).toEqual(["a.webp"]);
    expect(applyRule(["a.png"], { mode: "extension", ext: "" })).toEqual(["a"]);
  });
  it("names are cleaned, an unreadable pattern changes nothing, a name that would be empty is kept", () => {
    expect(cleanFileName('  a/b:c*"d"  ')).toBe("a-b-c-d-");
    expect(ruleProblem({ mode: "replace", find: "(", with: "", matchCase: true, regex: true, keepExt: true })).not.toBeNull();
    expect(applyRule(["a.png"], { mode: "replace", find: "(", with: "", matchCase: true, regex: true, keepExt: true })).toEqual(["a.png"]);
    expect(applyRule(["a.png"], { mode: "replace", find: "a", with: "", matchCase: true, regex: false, keepExt: true })).toEqual(["a.png"]);
    expect(ruleProblem({ mode: "enumerate", pattern: "#", start: -1, keepExt: true })).not.toBeNull();
  });
});

describe("the characters other systems refuse (the Library's name check)", () => {
  it("each run becomes the character picked; one that is refused itself cannot be picked", () => {
    expect(applyRule(['a:b?.png', 'x "y" <z>|w', "plain.png"], { mode: "safe", with: "-" })).toEqual(["a-b-.png", "x -y- -z-w", "plain.png"]);
    expect(applyRule(["Art: 2024?"], { mode: "safe", with: "_" })).toEqual(["Art_ 2024_"]);
    expect(applyRule(["a:b.png"], { mode: "safe", with: " " })).toEqual(["a b.png"]);
    expect(applyRule(["a\\b*c.png"], { mode: "safe", with: "+" })).toEqual(["a+b+c.png"]);
    for (const bad of ["", "/", ":", "\\", "ab", "\u0007"]) expect(ruleProblem({ mode: "safe", with: bad })).not.toBeNull();
    for (const ok of ["-", "_", " ", "+", "~"]) expect(ruleProblem({ mode: "safe", with: ok })).toBeNull();
    expect(refusedElsewhere("a:b.png")).toBe(true);
    expect(refusedElsewhere("a-b (1).png")).toBe(false);
  });
});

describe("the extension of an older version's rich text note", () => {
  it("is .note.html, whole", () => {
    expect(splitName("Plan.note.html")).toEqual({ stem: "Plan", ext: ".note.html" });
    expect(splitName("Plan.v2.note.HTML")).toEqual({ stem: "Plan.v2", ext: ".note.HTML" });
    expect(splitName("page.html")).toEqual({ stem: "page", ext: ".html" });
    expect(splitName("a.b.png")).toEqual({ stem: "a.b", ext: ".png" });
  });
});
