import { describe, expect, it } from "vitest";
import { EditorSelection, EditorState } from "@codemirror/state";
import { renderMarkdown } from "../../src/markdown-editor/render";
import { wrapTyped } from "../../src/markdown-editor/behaviors/wrap-selection";
import { addressWords } from "../../src/markdown-editor/behaviors/paste-rules";

describe("the Markdown editor's renderer", () => {
  it("draws CommonMark, GitHub's extras and notes apps' links, without the front matter", () => {
    const html = renderMarkdown(
      "---\ntitle: x\n---\n# Head *em*\n\nOne\ntwo [[Plan|shown]] ![[cat.png|200]] #tag ==hi== ~~del~~ `c`\n\n> q\n> r\n\n- [x] done\n\n| a | b |\n|:--|--:|\n| 1 | **2** |\n\n```js\nlet x;\n```\n\n[r][1]\n\n[1]: http://r.example\n",
      { taskOffsets: true },
    );
    expect(html).toContain("<h1>Head <em>em</em></h1>");
    expect(html).toContain('One<br>two <a href="#Plan" data-wiki="Plan">shown</a> <img src="cat.png" alt="cat.png" data-embed="cat.png" width="200">');
    expect(html).toContain('<span class="tag" data-tag="tag">#tag</span> <mark>hi</mark> <del>del</del> <code>c</code>');
    expect(html).toContain("<blockquote><p>q<br>r</p></blockquote>");
    expect(html).toMatch(/<li class="task done"><input type="checkbox" checked data-task="\d+"> done<\/li>/);
    expect(html).toContain('<th style="text-align:left">a</th><th style="text-align:right">b</th>');
    expect(html).toContain('<pre class="language-js"><code class="language-js">let x;</code></pre>');
    expect(html).toContain('<a href="http://r.example">r</a>');
    expect(html).not.toContain("title: x");
  });

  it("a table with set column widths fills the page in proportion, and is as wide as they add up to when that is more", () => {
    const html = renderMarkdown("| a | b | c |\n| - | - | - |\n| 1 | 2 | 3 |\n<!-- table-cols: 60,auto,80 -->\n");
    expect(html).toContain('<div class="me-table-scroll me-table-fill"><table style="table-layout:fixed;width:max(100%, 236px)"><colgroup><col style="width:60px"><col><col style="width:80px"></colgroup>');
    expect(renderMarkdown("| a |\n| - |\n| 1 |\n")).toContain('<div class="me-table-scroll"><table>');
  });

  it("escapes raw HTML and script addresses unless asked", () => {
    expect(renderMarkdown("<b>x</b> [a](javascript:alert(1))")).toBe('<p>&lt;b&gt;x&lt;/b&gt; <a href="#">a</a></p>');
    expect(renderMarkdown("<b>x</b>", { html: true })).toBe("<p><b>x</b></p>");
    expect(renderMarkdown("#1 and a#b are no tags")).not.toContain('class="tag"');
  });
});

describe("a sign typed over selected words", () => {
  it("goes round them as Markdown marks or a pair, and they stay selected", () => {
    const state = EditorState.create({ doc: "one two", selection: EditorSelection.range(4, 7) });
    const tr = wrapTyped(state, "*")!;
    expect(tr.state.doc.toString()).toBe("one *two*");
    expect(tr.state.sliceDoc(tr.state.selection.main.from, tr.state.selection.main.to)).toBe("two");
    expect(wrapTyped(tr.state, "(")!.state.doc.toString()).toBe("one *(two)*");
    expect(wrapTyped(EditorState.create({ doc: "x" }), "*"), "nothing selected: typed as usual").toBeNull();
  });
});

describe("a table row's cells", () => {
  it("are found where their words are, spaces and escaped pipes kept out, an empty cell a place between its spaces", async () => {
    const { cellSpans } = await import("../../src/markdown-editor/table");
    const at = (line: string) => cellSpans(line).map(([a, b]) => line.slice(a, b));
    expect(at("| Ink | a \\| b |")).toEqual(["Ink", "a \\| b"]);
    expect(at("| `x|y` |  |")).toEqual(["`x|y`", ""]);
    expect(cellSpans("|  |")).toEqual([[2, 2]]);
    expect(cellSpans("||")).toEqual([[1, 1]]);
    expect(at("> | q | r |")).toEqual(["q", "r"]);
    expect(at("a | b")).toEqual(["a", "b"]);
  });
});

describe("Turn into, with lines selected", () => {
  const run = async (doc: string, name: string, from = 0, to = doc.length): Promise<string> => {
    const { COMMANDS } = await import("../../src/markdown-editor/commands");
    let state = EditorState.create({ doc, selection: EditorSelection.range(from, to) });
    const view = { get state() { return state; }, dispatch: (tr: { state: EditorState }) => void (state = tr.state) };
    (COMMANDS as Record<string, (v: unknown) => boolean>)[name]!(view);
    return state.doc.toString();
  };
  it("keeps the words in every block (code, callout, math), and the block holds the whole lines", async () => {
    expect(await run("let a = 1;\nlet b = 2;", "codeBlock", 2, 14)).toBe("```\nlet a = 1;\nlet b = 2;\n```");
    expect(await run("Mind\nthe step", "callout")).toBe("> [!note]\n> Mind\n> the step");
    expect(await run("x^2", "mathBlock")).toBe("$$\nx^2\n$$");
    for (const name of ["paragraph", "heading1", "heading2", "heading3", "bulletList", "orderedList", "taskList", "quote"]) expect(await run("Ink\nPaper", name)).toMatch(/Ink[^]*Paper/);
  });
  it("makes a table of one row per line (cells apart by tabs), a list's marks and pipes taken care of", async () => {
    expect(await run("- Ink\n- Paper | cheap", "table")).toBe("| Column 1 |\n| --- |\n| Ink |\n| Paper \\| cheap |");
    expect(await run("a\t1\nb\t2", "table")).toBe("| Column 1 | Column 2 |\n| --- | --- |\n| a | 1 |\n| b | 2 |");
  });
});

describe("a table cell's lines", () => {
  it("draw a list, a task list or a callout as blocks; words alone stay words", async () => {
    const { cellHtml } = await import("../../src/markdown-editor/render");
    expect(cellHtml("- ink<br>- paper")).toBe("<ul><li>ink</li><li>paper</li></ul>");
    expect(cellHtml("> [!tip] Hint<br>> dry first")).toMatch(/<div class="callout callout-cyan" data-callout="tip"><div class="callout-title"><svg[^]*<span class="callout-title-inner">Hint<\/span>/);
    expect(cellHtml("one<br>two")).toBeNull();
    expect(renderMarkdown("| a |\n| --- |\n| - x<br>- y |\n")).toContain("<td><ul><li>x</li><li>y</li></ul></td>");
  });
});

describe("a table cell's text as its editor edits it", () => {
  it("leaves one space of padding out each side, keeps spaces typed at its ends, and an empty cell is a place", async () => {
    const { cellRegions } = await import("../../src/markdown-editor/table");
    const at = (line: string) => cellRegions(line).map(([a, b]) => line.slice(a, b));
    expect(at("| Ink  | a<br>b |")).toEqual(["Ink ", "a<br>b"]);
    expect(at("|  | x |")).toEqual(["", "x"]);
    expect(cellRegions("||")).toEqual([[1, 1]]);
  });
});

describe("a format key over links and lines", () => {
  const run = async (doc: string, from: number, to = from, m = "**"): Promise<string> => {
    const { toggleInline } = await import("../../src/markdown-editor/behaviors/format-toggle");
    const { markdown, markdownLanguage } = await import("@codemirror/lang-markdown");
    const { ensureSyntaxTree } = await import("@codemirror/language");
    const { EXTENSIONS } = await import("../../src/markdown-editor/syntax");
    let state = EditorState.create({ doc, selection: EditorSelection.range(from, to), extensions: markdown({ base: markdownLanguage, extensions: EXTENSIONS }) });
    ensureSyntaxTree(state, doc.length, 5000);
    const view = { get state() { return state; }, dispatch: (tr: { state: EditorState }) => void (state = tr.state) };
    toggleInline(m)(view as never);
    return state.doc.toString();
  };
  it("never cuts into a link: a selection ending in one takes it whole; the cursor in one formats the whole link", async () => {
    expect(await run("see [[foreshortening]] now", 0, 10)).toBe("**see [[foreshortening]]** now");
    expect(await run("[[a-b]] x", 3)).toBe("**[[a-b]]** x");
    expect(await run("**[[a-b]]** x", 5)).toBe("[[a-b]] x");
    expect(await run("go [site](https://x.example) on", 12)).toBe("go **[site](https://x.example)** on");
  });
  it("marks each selected line apart (lists' marks kept outside), and off again when all have them", async () => {
    expect(await run("[[a]]\n[[b]]", 0, 11)).toBe("**[[a]]**\n**[[b]]**");
    expect(await run("- one\n- two", 0, 11)).toBe("- **one**\n- **two**");
    expect(await run("**one**\n**two**", 0, 15)).toBe("one\ntwo");
  });
  it("bold and italic combine, in either order, and come off one at a time (1 italic, 2 bold, 3 both)", async () => {
    expect(await run("**Hello**", 2, 7, "*")).toBe("***Hello***");
    expect(await run("*Hello*", 1, 6, "**")).toBe("***Hello***");
    expect(await run("***Hello***", 3, 8, "*")).toBe("**Hello**");
    expect(await run("***Hello***", 3, 8, "**")).toBe("*Hello*");
    expect(await run("**Hello**", 0, 9, "*")).toBe("***Hello***");
  });
  it("plain words: a word with the cursor in it, a selection, an empty pair", async () => {
    expect(await run("good day", 2)).toBe("**good** day");
    expect(await run("good day", 0, 4)).toBe("**good** day");
    expect(await run("a  b", 2)).toBe("a ****  b".replace("**** ", "****"));
  });
});

describe("Clear formatting", () => {
  it("takes inline marks off and keeps the words and links", async () => {
    const { stripMarks } = await import("../../src/markdown-editor/behaviors/clear-format");
    expect(stripMarks('**bold** *it* ~~s~~ ==hl== <mark class="hl-red">red</mark> `c` [[Link]] [a](b) snake_case')).toBe("bold it s hl red c [[Link]] [a](b) snake_case");
  });
});

describe("a picture's link besides its file", () => {
  it("reads and writes its size and alt text (as another notes app reads them)", async () => {
    const { readAlt, withAlt } = await import("../../src/markdown-editor/picture-alt");
    expect(readAlt("A cat|300x200")).toEqual({ alt: "A cat", width: 300, height: 200 });
    expect(withAlt("![[cat.png|200]]", (a) => ({ ...a, width: 120 }))).toBe("![[cat.png|120]]");
    expect(withAlt("![cat|200](cat.png)", (a) => ({ ...a, width: null }))).toBe("![cat](cat.png)");
  });
});

describe("note styles", () => {
  it("heading sizes come down from H1's in even steps to the text's size, or are all H1's; H1 is always larger than the text", async () => {
    const { headingSizes, noteStyleVars } = await import("../../src/notes/note-styles");
    const s = headingSizes(2, "steps");
    expect(s[0]).toBeCloseTo(2);
    expect(s[5]).toBeCloseTo(1);
    for (let i = 1; i < 6; i++) expect(s[i]!).toBeLessThan(s[i - 1]!);
    expect(headingSizes(1.5, "same")).toEqual([1.5, 1.5, 1.5, 1.5, 1.5, 1.5]);
    expect(headingSizes(0.8, "steps")[0]).toBeGreaterThan(1);
    const vars = noteStyleVars((k) => ({ "notes.style.headingColours": "rainbow", "notes.style.boldColour": "#112233", "notes.style.italicColour": "" } as Record<string, unknown>)[k] ?? (k === "notes.style.h1Size" ? 1.9 : k === "notes.style.boldWeight" ? 700 : ""));
    expect(vars).toContain("--me-h1-fg: #e5484d;");
    expect(vars).toContain("--me-strong-fg: #112233;");
    expect(vars).not.toContain("--me-em-fg");
    // the preview's spacing: paragraphs a gap apart, headings with more room above than below, each heading's size as a number to divide by
    const spaced = noteStyleVars((k) => ({ "notes.style.paragraphGap": 1.2, "notes.style.headingAbove": 2.5, "notes.style.headingBelow": 0.4, "notes.style.h1Size": 1.9 } as Record<string, unknown>)[k] ?? "");
    expect(spaced).toContain("--me-p-gap: 1.2em; --me-h-above: 2.5; --me-h-below: 0.4;");
    expect(spaced).toContain("--me-h1: 1.900em; --me-h1-k: 1.900;");
  });
});

describe("a table's escaped bar", () => {
  it("is a link's or picture's bar in a cell (\\| as tables write it)", async () => {
    const { readAlt } = await import("../../src/markdown-editor/picture-alt");
    expect(renderMarkdown("| a |\n| --- |\n| ![[cat.png\\|120]] |\n")).toContain('<img src="cat.png" alt="cat.png" data-embed="cat.png" width="120">');
    expect(renderMarkdown("| a |\n| --- |\n| [[Plan\\|shown]] |\n")).toContain('data-wiki="Plan">shown</a>');
    expect(readAlt("cat\\|200")).toMatchObject({ alt: "cat", width: 200 });
  });
});

describe("a table pasted from another app", () => {
  it("keeps a piped link in one cell: its bar written \\| when pasted, and read so when the table is", async () => {
    const { escapeTablePipes } = await import("../../src/markdown-editor/html-to-markdown");
    const { parseTable, writeTable } = await import("../../src/markdown-editor/table");
    const pasted = "| A | B | C |\n| --- | --- | --- |\n| [[x-y|Vanishing]] | words | ![[p.png|120]] |\nnot a row [[a|b]]";
    expect(escapeTablePipes(pasted)).toBe("| A | B | C |\n| --- | --- | --- |\n| [[x-y\\|Vanishing]] | words | ![[p.png\\|120]] |\nnot a row [[a|b]]");
    const t = parseTable("| A | B |\n| --- | --- |\n| [[x|y]] | z |");
    expect(t.rows[0]).toEqual(["[[x\\|y]]", "z"]);
    expect(writeTable(t)).toContain("| [[x\\|y]] | z |");
  });
  it("a row with more cells than the heading widens the table: every row as wide, written back whole", async () => {
    const { parseTable, writeTable } = await import("../../src/markdown-editor/table");
    const t = parseTable("| A |\n| --- |\n| a | extra |\n| b |");
    expect([t.head, t.rows]).toEqual([["A", ""], [["a", "extra"], ["b", ""]]]);
    expect(writeTable(t)).toBe("| A |  |\n| --- | --- |\n| a | extra |\n| b |  |");
  });
});

describe("footnotes, as notes apps write them", () => {
  it("number references by their first use and inline ones where they stand, and list them at the end with a way back", () => {
    const html = renderMarkdown("A[^b] then^[inline *one*] and [^a] and [^b] again.\n\n[^a]: The a.\n[^b]: The b,\n  on two lines.\n");
    expect(html).toContain('<a href="#fn-b" id="fnref-b" data-footnote="b">[1]</a>');
    expect(html).toContain('<a href="#fn-i0" id="fnref-i0">[2]</a>');
    expect(html).toContain('<a href="#fn-a" id="fnref-a" data-footnote="a">[3]</a>');
    expect(html).toMatch(/<section class="footnotes"><hr><ol><li id="fn-b" value="1">The b,<br>on two lines\. <a href="#fnref-b"/);
    expect(html).toContain('<li id="fn-i0" value="2">inline <em>one</em>');
    expect(html).not.toContain("[^a]: The a.");
    // (a footnote's indented paragraphs after a blank line are its own, never a code block)
    const big = renderMarkdown("Long one.[^big]\n\n[^big]: First.\n\n    Second paragraph.\n\n    `code`\n\nAfter.");
    expect(big).toContain('<li id="fn-big" value="1"><p>First.</p><p>Second paragraph.</p><p><code>code</code> <a href="#fnref-big" class="footnote-backref" aria-label="Back">↩︎</a></p></li>');
    expect(big).not.toContain("<pre");
    expect(big).toContain("<p>After.</p>");
  });
});

describe("a drawn page takes every note style", () => {
  it("each heading, H1 to H6, has its size and colour (the preview, cards and the Settings sample)", async () => {
    const { DOC_CSS } = await import("../../src/markdown-editor/style");
    for (let n = 1; n <= 6; n++) expect(DOC_CSS, `h${n}`).toContain(`:where(.me-doc) h${n} { font-size: var(--me-h${n}); color: var(--me-h${n}-fg, inherit); }`);
  });
  it("every rule written for a drawn page reaches a card, a shared one too (a callout's icon has its room before its words)", async () => {
    const { DOC_CSS, EDITOR_CSS } = await import("../../src/markdown-editor/style");
    const forPages = EDITOR_CSS.split("\n").filter((l) => /:where\([^)]*\.me-doc\b/.test(l));
    expect(forPages.length).toBeGreaterThan(10);
    for (const l of forPages) expect(DOC_CSS, l.slice(0, 80)).toContain(l);
    expect(DOC_CSS).toContain(":where(.me-doc, .me-live) :is(.me-callout-icon, .me-state-icon) {");
  });
});

describe("callouts as notes apps draw them", () => {
  it("each type has its icon and colour (names that mean a type too), a title with its formats, metadata kept, and folds with - or +", () => {
    expect(renderMarkdown("> [!error] Bad\n> words")).toContain('class="callout callout-red" data-callout="error"');
    expect(renderMarkdown("> [!mine] Own\n> words")).toContain("callout-blue"); // (a type of one's own looks as a note)
    expect(renderMarkdown("> [!note|wide] **Big** title\n> words")).toMatch(/data-callout-metadata="wide"[^]*<strong>Big<\/strong> title/);
    expect(renderMarkdown("> [!tip]\n> words")).toContain('<span class="callout-title-inner">Tip</span>');
    expect(renderMarkdown("> [!tip]- Closed\n> words")).toMatch(/^<details [^>]*data-callout-fold="-">/);
    expect(renderMarkdown("> [!tip]+ Open\n> words")).toMatch(/^<details [^>]*data-callout-fold="\+" open>/);
  });
  it("the preview's blocks say where they start, so it opens where the cursor was", () => {
    expect(renderMarkdown("# A\n\nwords", { blockOffsets: true })).toBe('<h1 data-from="0">A</h1><p data-from="5">words</p>');
    // (only the page's own blocks: a callout's title and a footnote's words are drawn inside, never as blocks with their place)
    const page = renderMarkdown("> [!tip] **A** title\n> words\n\nSee[^1].\n\n[^1]: The note.", { blockOffsets: true });
    expect(page).toContain('<span class="callout-title-inner"><strong>A</strong> title</span>');
    expect(page.match(/data-from=/g)?.length).toBe(2);
    expect(page).toContain("<li id=\"fn-1\" value=\"1\">The note. ");
  });
});

describe("Clear formatting with nothing selected", () => {
  it("takes the format round the cursor (the outermost), and nothing where there is none", async () => {
    const { formatAt } = await import("../../src/markdown-editor/behaviors/clear-format");
    const { markdown } = await import("@codemirror/lang-markdown");
    const { EXTENSIONS } = await import("../../src/markdown-editor/syntax");
    const { ensureSyntaxTree } = await import("@codemirror/language");
    const at = (doc: string, pos: number) => {
      const state = EditorState.create({ doc, extensions: markdown({ extensions: EXTENSIONS }) });
      ensureSyntaxTree(state, doc.length, 5000);
      return formatAt(state, pos);
    };
    expect(at("a **bold** b", 5)).toEqual({ from: 2, to: 10 });
    expect(at("plain words", 3)).toBeNull();
    expect(at('x <mark class="hl-red">red</mark> y', 25)).toEqual({ from: 2, to: 33 });
  });
});

describe("task states", () => {
  it("each state's box has its icon and colour; [ ] and [x] stay tasks; a cancelled one is struck through", () => {
    const html = renderMarkdown("- [?] Why\n- [-] Gone\n- [x] Done\n- [ ] Open\n");
    expect(html).toMatch(/<li class="task question" data-state="\?"><span class="task-state task-question me-co-yellow" title="Question"><svg/);
    expect(html).toContain('<li class="task cancelled"');
    expect(html).not.toContain("task-state task-done");
    expect((html.match(/type="checkbox"/g) ?? []).length).toBe(2);
  });
});


describe("comments", () => {
  it("%%…%% in a line and a %% block are left out of the page, and their links and tags count for nothing", async () => {
    const { noteLinks } = await import("../../src/notes/note-file");
    const { inlineTags } = await import("../../src/notes/frontmatter");
    const md = "a %%hidden [[X]] #secret%% b\n\n%%\nblock [[Y]]\n#more\n%%\n\nend [[Z]] #shown";
    expect(renderMarkdown(md)).toBe('<p>a  b</p><p>end <a href="#Z" data-wiki="Z">Z</a> <span class="tag" data-tag="shown">#shown</span></p>');
    expect(noteLinks("md", md).wiki).toEqual(["Z"]);
    expect(inlineTags(md)).toEqual(["shown"]);
  });
});

describe("Replace a link's or an embed's file", () => {
  it("finds the target of each kind of link, and writes the new one in the link's own style (a size or words kept)", async () => {
    const { linkTargetAt, newTarget } = await import("../../src/markdown-editor/behaviors/replace-link");
    const { markdown } = await import("@codemirror/lang-markdown");
    const { EXTENSIONS } = await import("../../src/markdown-editor/syntax");
    const { ensureSyntaxTree } = await import("@codemirror/language");
    const doc = "a ![[pic.png|300]] b [[Note|alias]] c ![alt](img.png) d [text](file.pdf) e ![[clip.mp4]]";
    const state = EditorState.create({ doc, extensions: markdown({ extensions: EXTENSIONS }) });
    ensureSyntaxTree(state, doc.length, 5000);
    const at = (word: string) => { const t = linkTargetAt(state, doc.indexOf(word) + 1)!; return { text: doc.slice(t.from, t.to), wiki: t.wiki, kind: t.kind }; };
    expect(at("pic.png")).toEqual({ text: "pic.png", wiki: true, kind: "image" });
    expect(at("Note")).toEqual({ text: "Note", wiki: true, kind: "any" });
    expect(at("img.png")).toEqual({ text: "img.png", wiki: false, kind: "image" });
    expect(at("file.pdf")).toEqual({ text: "file.pdf", wiki: false, kind: "any" });
    expect(at("clip.mp4")).toEqual({ text: "clip.mp4", wiki: true, kind: "video" });
    expect(linkTargetAt(state, 0)).toBeNull();
    expect(newTarget("![face.png](canvast:abc/face.png)", true)).toBe("face.png");
    expect(newTarget("[Plan.md](canvast:x/Plan.md)", true)).toBe("Plan");
    expect(newTarget("![face.png](canvast:abc/face.png)", false)).toBe("canvast:abc/face.png");
  });
});


describe("an address pasted alone, made a link", () => {
  it("takes its site and path as its words (no www, no last slash), a mail its address", () => {
    expect(addressWords("https://www.example.com/guides/page/")).toBe("example.com/guides/page");
    expect(addressWords("https://example.com/")).toBe("example.com");
    expect(addressWords("https://example.com/a%20b")).toBe("example.com/a b");
    expect(addressWords("mailto:someone@example.com?subject=Hi")).toBe("someone@example.com");
  });
});
