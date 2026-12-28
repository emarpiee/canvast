import type { EditorState } from "../app/editor-state";
import { GENERATORS, cleanValues, defaultValues, generate, generatorById, makeRng, randomValues, sectionsOf } from "../gen";
import type { Generator, Setting, Values } from "../gen";
import { thumbSvg } from "./pattern-thumb";
import { mountSettings } from "./setting-rows";
import { settle } from "./live";
import { esc } from "./format";
import { ICONS } from "./icons";
import { liveNumber } from "./live";
import { scrubNumbers } from "../colour-picker/scrub";
import { panelHtml } from "./panel";
import { tabFromKey, tabHtml } from "./tabs";
import { commands, pressCommand } from "../commands/registry";
import type { Command, OptionSpec } from "../commands/types";

/**
 * The Pattern panel (ADR 0162): pick a generator (a grid of small pictures), change the settings it declares, make it on the picked sheet or
 * shape (or a new sheet). The panel is built from the generator's settings, so every generator has its own controls. Once a result is made,
 * each change replaces it (a change after a pause is an undo step of its own) until Done. Two tabs, Patterns and Guides, show the generators of their kind. Picking a pattern made earlier loads its settings, and changes
 * replace it where it is. A snowflake on a setting keeps it when Randomize runs.
 */
export type PatternTab = "patterns" | "guides";

export interface PatternActions {
  /** Make the result on the target (replacing the session's last one). False when it could not be made. */
  make(g: Generator, values: Values, seed: number): boolean;
  /** Whether a change can replace what is on the canvas now (the session's last result, or a picked pattern). */
  live(): boolean;
  /** The size of what the result goes on, once that is known. */
  box(): { w: number; h: number } | null;
  /** The tab the panel was last on, and a new one to remember. */
  tab(): PatternTab;
  setTab(t: PatternTab): void;
  /** Undo, or redo. */
  history(forward: boolean): void;
  /** The picked pattern made by a generator, with its settings. */
  found(): { id: string; gid: string; seed: number; v: Values } | null;
  /** End the session: the next result is a new one. */
  end(): void;
  /** What a result would go on, in words. */
  target(): string;
  /** Whether a result would go on something picked (a sheet or a shape), not on a new sheet. */
  hasTarget(): boolean;
  /** Keep the generator, its settings and the seed as a style (Styles panel). */
  saveStyle(g: Generator, values: Values, seed: number): void;
}

/** What the Pattern panel can be handed: a saved pattern style is put into it (and made at once when something is picked to put it on). */
export interface PatternHandle {
  use(id: string, values: Values, seed: number): void;
  /** The generator, settings and seed in the panel now. */
  current(): { id: string; v: Values; seed: number };
}

const SEED_MAX = 999_999;
const newSeed = (): number => 1 + Math.floor(Math.random() * SEED_MAX);

export function mountPatternPanel(host: HTMLElement, editor: EditorState, actions: PatternActions): PatternHandle {
  const panel = document.createElement("aside");
  panel.className = "layers-panel adjust-panel pattern-panel";
  panel.setAttribute("aria-label", "Pattern");
  panel.dataset["testid"] = "pattern-panel";
  panel.hidden = true;
  const tabOfFamily = (f: string): PatternTab => (GENERATORS.find((g) => g.family === f)?.guide ? "guides" : "patterns");
  const families = [...new Set(GENERATORS.filter((g) => !g.hidden).map((g) => g.family))];
  panel.innerHTML = panelHtml({
    title: "Pattern",
    tools: `<button type="button" class="layer-btn" data-pg-reset aria-label="Reset the settings" title="Reset the settings of this generator">${ICONS.listRestart}</button>`,
    sub: `<div class="seg pg-tabs" role="tablist" aria-label="Kinds of pattern" data-pg-tabs></div><div class="pg-pick">
      <button type="button" class="pick-current pg-current" data-pg-pick aria-haspopup="menu" aria-expanded="false" aria-label="Generator"><span class="pg-thumb" data-pg-cur></span><span class="pg-name" data-pg-name></span></button>
      <div class="pg-grid" data-pg-grid hidden>${families.map((f) => `<div data-pg-family="${tabOfFamily(f)}"><h5>${f}</h5><div class="pg-tiles">${GENERATORS.filter((g) => g.family === f && !g.hidden).map((g) => `<button type="button" class="pg-tile" data-gen="${g.id}" aria-label="${esc(g.label)}: ${esc(g.about)}" title="${esc(g.about)}"><span class="pg-thumb"></span><span>${esc(g.label)}</span></button>`).join("")}</div></div>`).join("")}</div>
      <p class="adj-note" data-pg-about></p>
      <p class="adj-note">On: <b data-pg-target></b></p>
      <p class="adj-note" data-pg-readout hidden></p>
    </div>`,
    body: `<div data-pg-body></div>`,
    foot: `<div class="adj-foot pg-foot">
      <div class="pg-seed"><label>Seed <input type="number" class="adj-num" min="1" max="${SEED_MAX}" step="1" data-pg-seed aria-label="Seed"></label><button type="button" data-pg-newseed aria-label="New seed" title="New seed: keep the settings and try another arrangement">${ICONS.shuffle}</button></div>
      <div class="pg-actions"><button type="button" data-pg-random aria-label="Randomize" title="Randomize (❄ settings stay)">${ICONS.dice5}</button><button type="button" class="is-primary" data-pg-make data-testid="pattern-make" aria-label="Generate" title="Generate the pattern">${ICONS.sparkles}</button><button type="button" data-pg-style aria-label="Save as a style" title="Save as a style">${ICONS.save}</button><button type="button" data-pg-done aria-label="Done" title="Done: keep the result and start a new one next time">${ICONS.check}</button></div>
    </div>`,
  });
  host.appendChild(panel);
  scrubNumbers(panel); // (drag a number to change it, as everywhere; the rows are built again for each generator, and are marked on the first pointer over)
  const q = <T extends HTMLElement>(s: string): T => panel.querySelector<T>(s)!;
  const body = q("[data-pg-body]"), grid = q("[data-pg-grid]"), pick = q("[data-pg-pick]"), seedBox = q<HTMLInputElement>("[data-pg-seed]");

  /** The tabs: which of them a generator is on, and the last generator of each. */
  const tabOf = (g: Generator): PatternTab => tabOfFamily(g.family);
  const lastOf: Record<PatternTab, Generator> = { patterns: GENERATORS.find((g) => !g.guide)!, guides: generatorById("grid")! };
  let gen: Generator = lastOf[actions.tab()];
  let seen: string | null = null; // (what is stored of the pattern, when last looked at)
  let leftOf: string | null = null; // (a pattern still selected when its tab was left: it does not call its tab back)
  const kept = new Map<string, Values>();
  const frozen = new Map<string, Set<string>>(); // the settings kept when Randomize runs, for each generator
  let values: Values = defaultValues(gen);
  let seed = newSeed();
  let started = false; // a result of this session is on the canvas, or a pattern is picked: changes replace it
  let loaded: string | null = null; // the group of the picked pattern whose settings are in the panel

  const run = (): void => {
    started = actions.make(gen, cleanValues(gen, values), seed);
  };
  let queued = false;
  const again = (): void => {
    if (!started || !actions.live() || queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (started && actions.live()) pressCommand("pattern.make", { live: true }); // (the result follows a setting: its command's, not listed)
    });
  };
  const set = (k: string, v: number | string | boolean): void => {
    values[k] = v;
    kept.set(gen.id, values);
    again();
    paintReadout();
    if (sectionsOf(gen).some((x) => x.items.some((i) => i.when?.[0] === k))) build(); // (what it shows or hides)
  };
  /** What the settings come to on what the result goes on (nothing until that is known). */
  const paintReadout = (): void => {
    const box = actions.box();
    const line = q("[data-pg-readout]");
    line.textContent = box && gen.readout ? gen.readout(cleanValues(gen, values), box.w, box.h) : "";
    line.hidden = !line.textContent;
  };
  const locks = (): Set<string> => frozen.get(gen.id) ?? frozen.set(gen.id, new Set()).get(gen.id)!;

  const settingRows = mountSettings(body, {
    command: { id: "pattern.set", title: "Set a pattern setting", group: "Pattern" },
    sections: () => sectionsOf(gen),
    get: (k) => values[k]!,
    set,
    reset: (keys) => {
      for (const s of keys) values[s.k] = s.def;
      kept.set(gen.id, values);
      again();
      paintReadout();
    },
    extra: (s) => lock(s),
    // view-state: (a snowflake keeps a setting when the settings are made random: the panel's own choice)
    bound: (r, s) => r.querySelector("[data-lock]")!.addEventListener("click", (e) => {
      const on = !locks().has(s.k);
      if (on) locks().add(s.k); else locks().delete(s.k);
      (e.currentTarget as HTMLElement).setAttribute("aria-pressed", String(on));
    }),
  });
  const lock = (s: Setting): string => `<button type="button" class="pg-lock" data-lock aria-pressed="${locks().has(s.k)}" aria-label="Keep ${esc(s.label)} when randomizing" title="Keep ${esc(s.label.toLowerCase())} when randomizing">${ICONS.snowflake}</button>`;
  // Small pictures of the generators, made when the grid is first opened, one at a time so the panel stays responsive.
  const thumbs = new Map<string, string>();
  let thumbing = false;
  const fillThumbs = (): void => {
    if (thumbing) return;
    thumbing = true;
    const todo = GENERATORS.filter((g) => !thumbs.has(g.id));
    const step = (): void => {
      const g = todo.shift();
      if (!g) { thumbing = false; return; }
      try { thumbs.set(g.id, thumbSvg(g)); } catch { thumbs.set(g.id, ""); }
      const tile = grid.querySelector(`[data-gen="${g.id}"] .pg-thumb`);
      if (tile) tile.innerHTML = thumbs.get(g.id)!;
      if (gen.id === g.id) q("[data-pg-cur]").innerHTML = thumbs.get(g.id)!;
      setTimeout(step);
    };
    step();
  };

  const build = (): void => {
    for (const t of grid.querySelectorAll("[data-gen]")) t.setAttribute("aria-pressed", String(t.getAttribute("data-gen") === gen.id));
    const here = tabOf(gen);
    lastOf[here] = gen;
    q("[data-pg-tabs]").innerHTML = tabHtml("patterns", "Patterns", here === "patterns", "Patterns") + tabHtml("guides", "Guides", here === "guides", "Guides");
    for (const f of grid.querySelectorAll<HTMLElement>("[data-pg-family]")) f.hidden = f.dataset["pgFamily"] !== here;
    if (here !== actions.tab()) actions.setTab(here);
    q("[data-pg-name]").textContent = gen.label;
    q("[data-pg-cur]").innerHTML = thumbs.get(gen.id) ?? "";
    q("[data-pg-about]").textContent = gen.about;
    seedBox.value = String(seed);
    settingRows.build();
  };

  /** The other tab: its last generator comes in, and what is on the canvas stays as it is (the next Generate is a new result). */
  const goToTab = (t: PatternTab): void => {
    if (t === tabOf(gen)) return;
    leftOf = actions.found()?.gid ?? null;
    actions.end();
    started = false;
    gen = lastOf[t];
    values = kept.get(gen.id) ?? defaultValues(gen);
    build();
    q(`[data-tab="${t}"]`).focus();
  };

  const choose = (id: string): void => {
    gen = generatorById(id) ?? gen;
    values = kept.get(gen.id) ?? defaultValues(gen);
    build();
    again();
  };

  const render = (): void => {
    if (panel.hidden !== !editor.patternOpen) {
      panel.hidden = !editor.patternOpen;
      if (panel.hidden) {
        actions.end();
        started = false;
        loaded = null;
      } else fillThumbs();
    }
    if (panel.hidden) return;
    const f = actions.found();
    if (f?.gid !== leftOf) leftOf = null;
    // Only a change to what is stored (undo, redo) comes into the panel: settings ahead of it, not yet made, are not taken back.
    const stored = f ? JSON.stringify([f.id, f.seed, f.v]) : null, changed = stored !== seen;
    seen = stored;
    if (!f) loaded = null;
    else if (leftOf) { /* (left for the other tab) */ }
    // A pattern made earlier is picked, or undo or redo brought another version of it: its settings come into the panel, and changes replace it.
    else if (generatorById(f.id) && !queued && (f.gid !== loaded || (changed && (f.id !== gen.id || f.seed !== seed || JSON.stringify(cleanValues(gen, f.v)) !== JSON.stringify(cleanValues(gen, values)))))) {
      loaded = f.gid;
      gen = generatorById(f.id)!;
      values = cleanValues(gen, f.v);
      kept.set(gen.id, values);
      seed = f.seed;
      build();
      started = true;
    }
    if (started && !actions.live()) started = false; // (undone, or something else was done since: the next change does not replace anything)
    q("[data-pg-target]").textContent = actions.target();
    paintReadout();
    q("[data-pg-done]").toggleAttribute("disabled", !started);
  };
  let scheduled = false;
  editor.subscribe(() => {
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(() => { scheduled = false; render(); });
    }
  });
  build();
  render();

  // The Pattern panel's commands (ADR 0205): choosing a generator, making the pattern, its seed, saving it as a style, done.
  const newSeedNow = (): void => {
    const before = seed;
    seed = newSeed();
    seedBox.value = String(seed);
    again();
    // a pattern that is exact at these settings looks the same with any seed: say so, and where to change it
    if (JSON.stringify(generate(gen, values, before, 900, 600)) === JSON.stringify(generate(gen, values, seed, 900, 600))) {
      editor.message = `The seed changes nothing in ${gen.label} at these settings.${gen.sections.some((x) => x.items.some((i) => i.k === "jitter")) ? " Raise Looseness to let it." : ""}`;
      editor.changed();
    }
  };
  const randomNow = (): void => {
    seed = newSeed();
    const r = randomValues(gen, makeRng(seed), values);
    for (const k of locks()) if (k in values) r[k] = values[k]!; // (what is marked with a snowflake stays)
    values = r;
    kept.set(gen.id, values);
    build();
    run();
  };
  const pc = (id: string, title: string, hint: string, exec: NonNullable<Command["exec"]>, options: readonly OptionSpec[] = []): Command => ({ id, group: "Pattern", kind: "pattern", title, hint, risk: "edit", options, why: () => null, exec });
  commands.setProvider("pattern-panel", () => [
    pc("pattern.choose", "Choose a pattern generator", "Waves, blobs, tiles, guides and more", (o) => { if (!generatorById(String(o["generator"]))) return { ok: false, error: `No generator "${String(o["generator"])}".` }; choose(String(o["generator"])); return { ok: true }; }, [{ name: "generator", type: "text", doc: "the generator's id (read.patterns lists them, with their settings' keys)", required: true }]),
    pc("pattern.make", "Make the pattern", "On the canvas, at the view", (o) => {
      run();
      return o["live"] === true ? { ok: true, unseen: true } : { ok: true };
    }, [{ name: "live", type: "boolean", doc: "made again because a setting changed (not listed in the activity)" }]),
    pc("pattern.undo", "Undo in the pattern", "Its settings as they were", () => actions.history(false)),
    pc("pattern.redo", "Redo in the pattern", "The settings undone last", () => actions.history(true)),
    pc("pattern.seed", "Set the seed", "The same seed makes the same pattern", (o) => { seed = Math.min(SEED_MAX, Math.max(1, Math.round(Number(o["seed"])))); seedBox.value = String(seed); again(); }, [{ name: "seed", type: "number", doc: "1 or more", required: true, min: 1, max: SEED_MAX }]),
    pc("pattern.newSeed", "A new seed", "Another pattern with the same settings", () => newSeedNow()),
    pc("pattern.random", "Random settings", "And a new seed; locked settings stay", () => randomNow()),
    pc("pattern.resetSettings", "Reset the settings", "The generator's usual ones", () => { values = defaultValues(gen); kept.set(gen.id, values); build(); again(); }),
    pc("pattern.saveStyle", "Save as a style", "Kept in Styles", () => actions.saveStyle(gen, cleanValues(gen, values), seed)),
    pc("pattern.done", "Done with the pattern", "Keep it as it is", () => { actions.end(); started = false; seed = newSeed(); build(); editor.changed(); }),
  ]);
  seedBox.addEventListener("change", () => {
    const x = Math.round(Number(seedBox.value));
    pressCommand("pattern.seed", { seed: Number.isFinite(x) ? Math.min(SEED_MAX, Math.max(1, x)) : seed });
    seedBox.value = String(seed);
  });
  // commands: (the panel's buttons run its commands; the tabs and the generator list are what it shows)
  panel.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!t) return;
    if (t.hasAttribute("data-tab")) goToTab(t.dataset["tab"] as PatternTab);
    else if (t.hasAttribute("data-close")) pressCommand("panel.pattern");
    else if (t.hasAttribute("data-pg-pick")) { grid.hidden = !grid.hidden; pick.setAttribute("aria-expanded", String(!grid.hidden)); }
    else if (t.hasAttribute("data-gen")) { grid.hidden = true; pick.setAttribute("aria-expanded", "false"); pressCommand("pattern.choose", { generator: t.dataset["gen"]! }); }
    else if (t.hasAttribute("data-pg-make")) pressCommand("pattern.make");
    else if (t.hasAttribute("data-pg-style")) pressCommand("pattern.saveStyle");
    else if (t.hasAttribute("data-pg-done")) pressCommand("pattern.done");
    else if (t.hasAttribute("data-pg-newseed")) pressCommand("pattern.newSeed");
    else if (t.hasAttribute("data-pg-random")) pressCommand("pattern.random");
    else if (t.hasAttribute("data-pg-reset")) pressCommand("pattern.resetSettings");
  });
  panel.addEventListener("keydown", (e) => {
    const nextTab = tabFromKey(e, ["patterns", "guides"]);
    if (nextTab) {
      e.preventDefault();
      goToTab(nextTab as PatternTab);
      return;
    }
    if (!(e.target as HTMLElement).matches("input, select, textarea")) return;
    e.stopPropagation();
    // (undo here is the pattern's, not the field's: a number field would keep it to itself)
    if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) {
      e.preventDefault();
      settle(e.target as HTMLElement); // (the field takes the value brought back)
      pressCommand(e.key.toLowerCase() === "y" || e.shiftKey ? "pattern.redo" : "pattern.undo", {}, "key");
    }
  });
  return {
    current: () => ({ id: gen.id, v: cleanValues(gen, values), seed }),
    use(id, v, s) {
      const g = generatorById(id);
      if (!g) return;
      gen = g;
      values = cleanValues(g, v);
      kept.set(g.id, values);
      seed = s;
      started = false; // (a style is a new result, not a change of the last one)
      build();
      if (actions.hasTarget()) run();
    },
  };
}
