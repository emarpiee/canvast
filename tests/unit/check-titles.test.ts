import { describe, expect, it } from "vitest";
// @ts-expect-error (a plain script of the repository, no types)
import { longButtons, longTitles, wordsOf } from "../../scripts/check-titles.mjs";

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
  it("finds a button whose words are a sentence: in the markup, in one of its cases, made in code, in a dialog or a notice; not its description, its icon or its tooltip", () => {
    const long = (src: string) => (longButtons(src) as Array<{ name: string }>).map((b) => b.name);
    expect(long('`<button type="button" title="Any length of words is fine here">Select the objects on the canvas</button>`')).toEqual(["Select the objects on the canvas"]);
    expect(long('`<button>${ICONS.x}<span>${on ? "Day note" : "Write a day note"}</span></button>`')).toEqual(["Write a day note"]);
    expect(long('`<button title="${a ? `${b}: x` : "y"}">${ICONS.x}<b>Short name</b><small>With a long description after it</small></button>`')).toEqual([]);
    expect(long('const btn = (attrs: string, label: string): string => `<button ${attrs}>${label}</button>`; btn("a", "Open it in the file manager"); btn("b", on ? "Stop" : "Start")')).toEqual(["Open it in the file manager"]);
    expect(longTitles('{ "x": ["library.openApp", "Open in its own app", "Where it goes", "edit"] }')).toHaveLength(1);
    expect(long('const b = document.createElement("button"); b.textContent = "Save it for later on";')).toHaveLength(1);
    expect(long('confirmDialog({ title: "Any words of a question?", confirmLabel: "Delete it for good now" })')).toHaveLength(1);
    expect(long('x = { label: "Show it in the Library", run: () => go() }')).toHaveLength(1);
    expect(long('x = { label: "Show it in the Library", hint: "h", run: () => go() }')).toEqual([]);
  });
});
