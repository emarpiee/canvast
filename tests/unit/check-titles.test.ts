import { describe, expect, it } from "vitest";
// @ts-expect-error (a plain script of the repository, no types)
import { longTitles, wordsOf } from "../../scripts/check-titles.mjs";

describe("check:titles", () => {
  it("counts words, leaving out a bracket and a trailing …", () => {
    expect(wordsOf("Bold (Ctrl+B)")).toEqual(["Bold"]);
    expect(wordsOf("Delete uploaded thumbnail…")).toHaveLength(3);
  });
  it("finds a long name beside a description, as an object and as a file's own helper, and leaves names without one", () => {
    expect(longTitles(`x = { title: "Go to the next bookmark", hint: "h" }`)).toHaveLength(1);
    expect(longTitles(`x = { title: "Go to the next bookmark" }`)).toHaveLength(0);
    expect(longTitles(`cmd("a.b", "Grid", "Fit the selection in view", "i", f)`, "src/app/canvas-commands.ts")).toHaveLength(1);
    expect(longTitles(`cmd("a.b", "Grid", "Fit selection", "i", f)`, "src/app/canvas-commands.ts")).toHaveLength(0);
  });
});
