import { makeModal, showModal } from "./modal";
import { scrubNumbers } from "../colour-picker/scrub";
import { MAX_NAME, applyRule, ruleProblem, splitName } from "../doc/rename-rules";
import { numberedName, sameOnDisk } from "../doc/file-names";
import type { RenameMode, RenameRule } from "../doc/rename-rules";
import { esc } from "./format";
import { dateRowHtml, patternChipsHtml, wireDateRow, wirePatternChips, type DateChoice } from "./name-pattern-ui";

/**
 * The rename dialog (ADR 0085), for one thing or many, in the manner of a file manager's batch rename: *How to rename* (enumerate,
 * replace text, add text, change the extension), the fields of that way, and a preview of the new names before anything changes. One item
 * is just a name to edit. It knows nothing about what is renamed: give it names, get names back, so assets, layers, bookmarks or boards can
 * all use it. The rules themselves are in `doc/rename-rules.ts`.
 */
export interface RenameItem {
  id: string;
  name: string;
  /** Its own date (ms; a library item's date added), for `{date}` as each one's own. */
  date?: number;
  /** Where its name must be its own (a folder's things, with `RenameOptions.taken`): a new name another has there is numbered. */
  place?: string;
  /** A name with no extension (a folder's), compared as folders on a disk are. */
  whole?: boolean;
}

export interface RenameOptions {
  /** What is being renamed, for the title ("3 assets"). Default: "items". */
  noun?: string;
  /** Names have file extensions (the default): offers "Keep the file extension" and "Change the extension". */
  extensions?: boolean;
  /** The way to rename it opens with (one name too: then it shows the ways, not one name to edit). */
  mode?: RenameMode;
  /** The names others not in the list have in each `place`: a new name that one has (or another new one) gets `-2`, `-3`… in the preview. */
  taken?: ReadonlyMap<string, readonly string[]>;
  /** The title, a line under it and the Cancel button's words (the Library's name check: "Not now"). */
  title?: string;
  intro?: string;
  cancel?: string;
}

const MODES: ReadonlyArray<[RenameMode, string]> = [
  ["enumerate", "Enumerate"],
  ["replace", "Replace text"],
  ["add", "Add text"],
  ["extension", "Change the extension"],
  ["tidy", "Tidy names"],
  ["safe", "Characters others refuse"],
];

let lastMode: RenameMode = "enumerate";
const SWAP_KEY = "canvast.rename.swap";
/** What stands in for the characters other systems refuse, kept from one time to the next on this device (as a file dialog keeps its folder). */
function lastSwap(): { pick: string; other: string } {
  try {
    const v = JSON.parse(localStorage.getItem(SWAP_KEY) ?? "{}") as { pick?: unknown; other?: unknown };
    return { pick: v.pick === "_" || v.pick === "other" ? v.pick : "-", other: typeof v.other === "string" ? v.other.slice(0, 2) : "" };
  } catch {
    return { pick: "-", other: "" };
  }
}
/** Which date `{date}` is, kept from one rename to the next. */
const lastDate: DateChoice = { source: "today", fixed: "" };

/** Resolves with the items whose name changed (id and new name), or null when cancelled or nothing changed. */
export function openBatchRename(items: readonly RenameItem[], opts: RenameOptions = {}): Promise<RenameItem[] | null> {
  const ext = opts.extensions !== false;
  const one = items.length === 1 && !opts.mode;
  const noun = opts.noun ?? "items";
    // One name: only the part before the extension is edited (the extension stays, so it cannot be changed by accident); "Change extension" opens the whole name.
  const one0 = one ? splitName(items[0]!.name) : { stem: "", ext: "" };
  const oneExt = one && ext && one0.ext !== "";
  let whole = !oneExt;
  // (Characters others refuse is the Library's name check's own way: only it opens the dialog with it, and nothing else is offered then)
  const safe = opts.mode === "safe";
  const modes = MODES.filter(([m]) => (ext || m !== "extension") && (m !== "safe" || safe));
  const swap = lastSwap();
  const dlg = makeModal({
    className: "confirm rename-dialog",
    testid: "rename-dialog",
    titleId: "rn-title",
    html: `
    <h2 id="rn-title">${opts.title ? esc(opts.title) : one ? "Rename" : `Rename ${items.length} ${esc(noun)}`}</h2>
    ${opts.intro ? `<p class="rn-help rn-intro">${esc(opts.intro)}</p>` : ""}
    ${
      one
        ? `<label class="rn-field"><span>New name</span><span class="rn-name"><input type="text" class="rn-input" data-rn="one" value="${esc(oneExt ? one0.stem : items[0]!.name)}" aria-label="New name" maxlength="${MAX_NAME}" autocomplete="off" spellcheck="false">${oneExt ? `<span class="rn-ext" data-rn="ext-fixed">${esc(one0.ext)}</span>` : ""}</span></label>
           ${oneExt ? `<button type="button" class="rn-link" data-rn="full" title="The extension can be edited too">Change extension</button>` : ""}`
        : `<div class="rn-row"${safe ? " hidden" : ""}><label for="rn-mode">How to rename:</label>
             <select id="rn-mode" data-rn="mode">${modes.map(([m, l]) => `<option value="${m}">${esc(l)}</option>`).join("")}</select></div>
           <div class="rn-fields" data-for="enumerate">
             <label class="rn-field"><span>Rename the ${items.length} selected ${esc(noun)} to</span><input type="text" class="rn-input" data-rn="pattern" value="New name #" aria-label="Name pattern" maxlength="${MAX_NAME}" autocomplete="off" spellcheck="false"></label>
             ${patternChipsHtml()}
             <label class="rn-inline"><span># is replaced by ascending numbers, starting with</span><input type="number" class="rn-num" data-rn="start" value="1" min="0" step="1" aria-label="First number"></label>
             ${dateRowHtml(lastDate, items.some((i) => i.date !== undefined) ? "Date added" : undefined)}
           </div>
           <div class="rn-fields" data-for="replace" hidden>
             <label class="rn-field"><span>Replace</span><input type="text" class="rn-input" data-rn="find" aria-label="Text to find" autocomplete="off" spellcheck="false"></label>
             <label class="rn-field"><span>with</span><input type="text" class="rn-input" data-rn="with" aria-label="Replace with" autocomplete="off" spellcheck="false"></label>
             <div class="rn-checks"><label><input type="checkbox" data-rn="case"> Match the case</label><label><input type="checkbox" data-rn="regex"> Regular expression</label></div>
           </div>
           <div class="rn-fields" data-for="add" hidden>
             <label class="rn-field"><span>Text to add</span><input type="text" class="rn-input" data-rn="text" aria-label="Text to add" autocomplete="off" spellcheck="false"></label>
             <div class="rn-checks"><label><input type="radio" name="rn-where" value="before" data-rn="where"> Before the name</label><label><input type="radio" name="rn-where" value="after" data-rn="where" checked> After the name</label></div>
           </div>
           <div class="rn-fields" data-for="tidy" hidden>
             <p class="rn-help">Lowercase, _ between words, - between parts: Hand Study (Side).png becomes hand_study-side.png.</p>
           </div>
           <div class="rn-fields" data-for="safe" hidden>
             <div class="rn-checks" role="radiogroup" aria-label="Use instead"><span>Use instead:</span>
               <label><input type="radio" name="rn-swap" value="-" data-rn="swap"${swap.pick === "-" ? " checked" : ""}> Dash</label>
               <label><input type="radio" name="rn-swap" value="_" data-rn="swap"${swap.pick === "_" ? " checked" : ""}> Underscore</label>
               <label><input type="radio" name="rn-swap" value="other" data-rn="swap"${swap.pick === "other" ? " checked" : ""}> Other</label>
               <input type="text" class="rn-input rn-swap" data-rn="other" value="${esc(swap.other)}" aria-label="Other character" title="One character; a space counts" maxlength="2" autocomplete="off" spellcheck="false">
             </div>
           </div>
           <div class="rn-fields" data-for="extension" hidden>
             <label class="rn-field"><span>New extension (empty removes it)</span><input type="text" class="rn-input" data-rn="ext" aria-label="New extension" maxlength="8" autocomplete="off" spellcheck="false" placeholder="png"></label>
           </div>
           ${ext ? `<label class="rn-keep"><input type="checkbox" data-rn="keep" checked> Keep the file extension</label>` : ""}
           <h3 class="rn-h">Preview</h3>
           <ul class="rn-preview" data-testid="rename-preview" aria-live="polite"></ul>`
    }
    <p class="rn-error" role="alert" data-testid="rename-error"></p>
    <div class="confirm-actions">
      <button type="button" value="cancel" data-testid="rename-cancel">${esc(opts.cancel ?? "Cancel")}</button>
      <button type="button" class="is-primary" value="ok" data-testid="rename-ok">Rename</button>
    </div>`,
  });
  scrubNumbers(dlg);
  document.body.appendChild(dlg);
  const q = <T extends HTMLElement>(sel: string): T => dlg.querySelector<T>(sel)!;
  const field = (k: string): HTMLInputElement => q<HTMLInputElement>(`[data-rn="${k}"]`);
  const modeSel = one ? null : q<HTMLSelectElement>('[data-rn="mode"]');
  if (modeSel) modeSel.value = opts.mode ?? (modes.some(([m]) => m === lastMode) ? lastMode : "enumerate");
  const ok = q<HTMLButtonElement>('[value="ok"]');
  const err = q<HTMLElement>(".rn-error");

  const rule = (): RenameRule => {
    const mode = (modeSel?.value ?? "enumerate") as RenameMode;
    const keepExt = ext ? field("keep").checked : false;
    if (mode === "enumerate") return { mode, pattern: field("pattern").value, start: Math.floor(Number(field("start").value)), keepExt, dateSource: lastDate.source, fixedDate: lastDate.fixed };
    if (mode === "replace") return { mode, find: field("find").value, with: field("with").value, matchCase: field("case").checked, regex: field("regex").checked, keepExt };
    if (mode === "add") return { mode, text: field("text").value, where: (dlg.querySelector<HTMLInputElement>('[data-rn="where"]:checked')?.value ?? "after") as "before" | "after", keepExt };
    if (mode === "tidy") return { mode, keepExt };
    if (mode === "safe") {
      const pick = dlg.querySelector<HTMLInputElement>('[data-rn="swap"]:checked')?.value ?? "-";
      return { mode, with: pick === "other" ? field("other").value : pick };
    }
    return { mode: "extension", ext: field("ext").value };
  };
  /** The names unticked in the preview: they keep their names. */
  const kept = new Set<number>();
  const newNames = (): string[] => {
    if (one) {
      const v = field("one").value.trim();
      return [v ? (whole ? v : v + one0.ext) : items[0]!.name];
    }
    return ownNames(applyRule(items.map((i) => i.name), rule(), items.map((i) => i.date ?? Number.NaN)).map((n, i) => (kept.has(i) ? items[i]!.name : n)));
  };
  /** With `taken`: a new name another has in its place (one not renamed, or a new one before it) numbered, as the files on a disk are. */
  const ownNames = (next: string[]): string[] => {
    if (!opts.taken) return next;
    const used = new Map<string, string[]>();
    const at = (place: string): string[] => used.get(place) ?? used.set(place, [...(opts.taken!.get(place) ?? [])]).get(place)!;
    items.forEach((it, i) => void (next[i] === it.name && at(it.place ?? "").push(it.name)));
    return next.map((n, i) => {
      const it = items[i]!;
      if (n === it.name) return n;
      const names = at(it.place ?? "");
      const same = (a: string, b: string): boolean => (it.whole ? sameOnDisk(a, b) : a.toLowerCase() === b.toLowerCase());
      const { stem, ext: e } = it.whole ? { stem: n, ext: "" } : splitName(n);
      let c = n;
      for (let k = 2; names.some((x) => same(x, c)); k++) c = numberedName(stem, k, e);
      names.push(c);
      return c;
    });
  };
  /** What the rule gives each name, unticked ones too (the preview shows them, struck through). */
  const ruled = (): string[] => (one ? newNames() : applyRule(items.map((i) => i.name), rule(), items.map((i) => i.date ?? Number.NaN)));
  const showDate = one ? () => undefined : wireDateRow(dlg, lastDate, () => refresh());
  if (!one) wirePatternChips(dlg, field("pattern"));
  const refresh = (): void => {
    if (!one) showDate(field("pattern").value);
    if (modeSel) {
      for (const f of dlg.querySelectorAll<HTMLElement>(".rn-fields")) f.hidden = f.dataset["for"] !== modeSel.value;
      const keep = dlg.querySelector<HTMLElement>(".rn-keep");
      if (keep) keep.hidden = modeSel.value === "extension" || modeSel.value === "safe";
    }
    const problem = one ? null : ruleProblem(rule());
    err.textContent = problem ?? "";
    const next = newNames();
    const changed = next.filter((n, i) => n !== items[i]!.name).length;
    ok.disabled = !!problem || changed === 0;
    if (!one) {
      // Every name, whole: the old one, then the new one under it (long names wrap); the list scrolls. A name that changes has a tick:
      // untick it to keep that one as it is.
      const would = ruled();
      q<HTMLElement>(".rn-preview").innerHTML = items
        .map((it, i) => {
          const moves = would[i] !== it.name;
          const tick = moves ? `<input type="checkbox" class="rn-tick" data-rn-item="${i}"${kept.has(i) ? "" : " checked"} aria-label="Rename ${esc(it.name)}">` : "";
          return `<li class="${moves && !kept.has(i) ? "" : "is-same"}${moves ? " has-tick" : ""}">${tick}<span class="rn-old">${esc(it.name)}</span><span class="rn-new"><span class="rn-arrow" aria-hidden="true">→</span> ${esc(kept.has(i) ? it.name : next[i]!)}</span></li>`;
        })
        .join("");
      q<HTMLElement>(".rn-h").textContent = `Preview (${changed === items.length ? `all ${items.length} change` : `${changed} of ${items.length} change`})`;
    }
  };
  // view-state: (a dialog's own control: what it gives goes to the command that opened it)
  dlg.querySelector<HTMLElement>('[data-rn="full"]')?.addEventListener("click", (e) => {
    whole = true;
    field("one").value += one0.ext;
    q<HTMLElement>('[data-rn="ext-fixed"]').hidden = true;
    (e.currentTarget as HTMLElement).hidden = true;
    field("one").focus();
    refresh();
  });
  // view-state: (a dialog's own control: what it gives goes to the command that opened it)
  dlg.addEventListener("input", (e) => {
    if ((e.target as HTMLElement).closest("[data-rn-item]")) return; // (a tick: its change, below)
    // (typing the other character picks Other)
    if ((e.target as HTMLElement).dataset["rn"] === "other") dlg.querySelector<HTMLInputElement>('[data-rn="swap"][value="other"]')!.checked = true;
    refresh();
  });
  // view-state: (a dialog's own control: what it gives goes to the command that opened it)
  dlg.addEventListener("change", (e) => {
    const tick = (e.target as HTMLElement).closest<HTMLInputElement>("[data-rn-item]");
    if (tick) (tick.checked ? kept.delete(Number(tick.dataset["rnItem"])) : kept.add(Number(tick.dataset["rnItem"])));
    refresh();
  });

  return new Promise((resolve) => {
    let answer: RenameItem[] | null = null;
    const finish = (): void => {
      const next = newNames();
      const out = items.flatMap((it, i) => (next[i] && next[i] !== it.name ? [{ id: it.id, name: next[i]! }] : []));
      if (modeSel && !opts.mode) lastMode = modeSel.value as RenameMode;
      if (safe) {
        const r = rule() as { with: string };
        const pick = dlg.querySelector<HTMLInputElement>('[data-rn="swap"]:checked')?.value ?? "-";
        try {
          localStorage.setItem(SWAP_KEY, JSON.stringify({ pick, other: pick === "other" ? r.with : field("other").value }));
        } catch { /* (no storage: Dash next time) */ }
      }
      answer = out.length ? out : null;
      dlg.close();
    };
    // view-state: (a dialog's own control: what it gives goes to the command that opened it)
    dlg.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest("button");
      if (!b) return;
      if (b.value === "ok" && !b.disabled) finish();
      else if (b.value === "cancel") dlg.close();
    });
    // view-state: (a dialog's own key: its answer goes to the command that opened it)
    dlg.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT" && !ok.disabled) {
        e.preventDefault();
        finish();
      }
    });
        refresh();
    showModal(dlg, () => resolve(answer));
    // The name to edit gets the focus, all of it selected (the extension is not in the field).
    const first = one ? field("one") : (modeSel as HTMLElement);
    first.focus();
    if (one) {
      const v = field("one").value;
      field("one").setSelectionRange(0, v.length);
    }
  });
}
