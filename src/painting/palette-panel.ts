/**
 * The Palette panel, as the original's palette docker: the palette's swatches in their groups (the palette's own first, then each named
 * group under its heading, foldable), a list to find a swatch by its name, the palette's name ("* " and slanted while it has changes not
 * saved), and its action bar: Save, Add a new color swatch, Remove swatch or group, Edit swatch or group, Undo, Redo, Lock, Load a
 * palette and Edit current palette. A swatch pressed is the foreground colour; an empty place pressed takes the foreground colour.
 * The windows it opens are here too: a swatch's, the palette editor's, removing a group's and a new palette's.
 */
import type { PaintingAction } from "./actions";
import type { PaintMenuRow } from "./layers-panel";
import type { SettingRowsOptions } from "./tool-options";
import { MAX_PALETTE_COLUMNS, newGroupName, removeGroup, setColumns, setRows, swatchAt, swatchesOf, type PaletteDoc, type Swatch } from "./palette-file";

export interface PalettePlace {
  group: string;
  col: number;
  row: number;
}
export interface PaletteState {
  doc: PaletteDoc | null;
  selected: PalettePlace | null;
  modified: boolean;
  locked: boolean;
  canUndo: boolean;
  canRedo: boolean;
}
export interface PaletteWindowCtx {
  dialog(o: { className: string; testid: string; titleId: string; html: string; /** Left open beside the work (painting goes on under it); else it holds the rest until it is closed. */ free?: true }): HTMLDialogElement;
  rows(el: HTMLElement, o: SettingRowsOptions): { build(): void; sync(): void };
}
export interface PalettePanelCtx extends PaletteWindowCtx {
  el: HTMLElement;
  bar: HTMLElement;
  state(): PaletteState;
  actBtn(a: PaintingAction, extra?: string): string;
  run(a: PaintingAction, o?: Record<string, unknown>): void;
  menu(anchor: HTMLElement, title: string, rows: readonly PaintMenuRow[]): void;
}

const esc = (t: string): string => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const placeOfKey = (k: string): PalettePlace => {
  // (the group's name may hold "|": the place is its last two parts)
  const parts = k.split("|"), r = parts.pop()!, c = parts.pop()!;
  return { group: parts.join("|"), col: Number(c), row: Number(r) };
};
const placeOf = (el: HTMLElement): PalettePlace => placeOfKey(el.dataset["palCell"]!);
const cellKey = (p: PalettePlace): string => `${p.group}|${p.col}|${p.row}`;

export function createPalettePanel(ctx: PalettePanelCtx): { draw(): void } {
  const folded = new Set<string>();
  ctx.el.innerHTML = `<div class="pt-pal-view" data-pal-view role="grid" aria-label="Palette"></div>
    <div class="adj-row has-select pt-pal-find"><label class="adj-label" for="pt-pal-find">Swatch</label><select id="pt-pal-find" data-pal-find aria-label="Find a swatch by name"></select></div>
    <p class="pt-pal-name" data-pal-name aria-live="polite"></p>`;
  ctx.bar.innerHTML = `${ctx.actBtn("paletteSave")}${ctx.actBtn("paletteAdd")}${ctx.actBtn("paletteRemove")}${ctx.actBtn("paletteModify")}${ctx.actBtn("paletteUndo")}${ctx.actBtn("paletteRedo")}${ctx.actBtn("paletteLock", 'aria-pressed="false"')}<span class="pt-pal-gap"></span>${ctx.actBtn("paletteLoad", 'aria-haspopup="menu"')}${ctx.actBtn("paletteEdit")}`;
  const view = ctx.el.querySelector<HTMLElement>("[data-pal-view]")!, find = ctx.el.querySelector<HTMLSelectElement>("[data-pal-find]")!;
  const btn = (a: PaintingAction): HTMLButtonElement => ctx.bar.querySelector<HTMLButtonElement>(`[data-act="${a}"]`)!;

  function draw(): void {
    const st = ctx.state(), d = st.doc, sel = st.selected ? cellKey(st.selected) : "";
    if (!d) view.innerHTML = `<p class="op-note">No palette: load one with the palette button below.</p>`;
    else {
      view.style.setProperty("--pt-pal-cols", String(d.columns || 1));
      view.innerHTML = d.groups
        .map((g) => {
          const open = !folded.has(g.name);
          const head = g.name ? `<button type="button" class="pt-pal-head" data-pal-group="${esc(g.name)}" data-pal-cell="${esc(g.name)}|-1|-1" aria-expanded="${open}" aria-selected="${sel === `${g.name}|-1|-1`}">${esc(g.name)}</button>` : "";
          if (!open) return head;
          let cells = "";
          for (let row = 0; row < g.rows; row++)
            for (let col = 0; col < d.columns; col++) {
              const s = swatchAt(g, col, row), k = `${g.name}|${col}|${row}`, tip = s ? s.name || s.hex : "Empty: press to put the foreground colour here";
              cells += `<button type="button" role="gridcell" class="pt-swatch${s ? "" : " is-empty"}" data-pal-cell="${esc(k)}"${s ? ` style="--pt-sw:${s.hex}"` : ""} aria-label="${esc(tip)}" title="${esc(tip)}" aria-selected="${sel === k}"></button>`;
            }
          return `${head}<div class="pt-pal-grid" role="row">${cells}</div>`;
        })
        .join("");
    }
    const all = d ? swatchesOf(d) : [];
    find.innerHTML = `<option value="">${all.length ? "Find a swatch" : "No swatches"}</option>${all.map(({ group, col, row, s }) => `<option value="${esc(`${group}|${col}|${row}`)}"${sel === `${group}|${col}|${row}` ? " selected" : ""}>${esc(s.name || s.hex)}</option>`).join("")}`;
    find.disabled = !all.length;
    const name = ctx.el.querySelector<HTMLElement>("[data-pal-name]")!;
    name.textContent = d ? `${st.modified ? "* " : ""}${d.name}` : "";
    name.classList.toggle("is-modified", st.modified);
    // (as the original's: without a palette only Load; a locked palette is not changed)
    const can = !!d && !st.locked;
    for (const a of ["paletteSave", "paletteAdd", "paletteModify", "paletteEdit"] as const) btn(a).disabled = !can;
    btn("paletteRemove").disabled = !can || !st.selected;
    btn("paletteUndo").disabled = !d || st.locked || !st.canUndo;
    btn("paletteRedo").disabled = !d || st.locked || !st.canRedo;
    btn("paletteLock").disabled = !d;
    btn("paletteLock").setAttribute("aria-pressed", String(st.locked));
  }
  // commands: painting.paletteSwatch (a swatch pressed: the foreground colour; an empty place: the foreground colour put there)
  view.addEventListener("click", (e) => {
    const head = (e.target as HTMLElement).closest<HTMLElement>("[data-pal-group]");
    if (head) {
      // view-state: (a group's heading folds it; it is also picked, for Edit and Remove)
      const g = head.dataset["palGroup"]!;
      if (folded.has(g)) folded.delete(g);
      else folded.add(g);
      ctx.run("paletteSwatch", { group: g, column: -1, row: -1 });
      return;
    }
    const c = (e.target as HTMLElement).closest<HTMLElement>("[data-pal-cell]");
    if (c) ctx.run("paletteSwatch", { ...placeArgs(placeOf(c)) });
  });
  // commands: painting.paletteModify (a double-click edits the swatch, as the original's)
  view.addEventListener("dblclick", (e) => {
    const c = (e.target as HTMLElement).closest<HTMLElement>(".pt-swatch:not(.is-empty)");
    if (c) ctx.run("paletteModify", { ...placeArgs(placeOf(c)) });
  });
  // commands: painting.paletteModify, painting.paletteRemove (the right-click menu of a swatch or group, as the original's)
  view.addEventListener("contextmenu", (e) => {
    const c = (e.target as HTMLElement).closest<HTMLElement>("[data-pal-cell]");
    if (!c || c.classList.contains("is-empty") || ctx.state().locked) return;
    e.preventDefault();
    const at = placeArgs(placeOf(c));
    ctx.run("paletteSwatch", { ...at, pick: false });
    ctx.menu(c, "Swatch", [
      { name: "Edit swatch or group", icon: "pencil", hint: "Its name, id and colour", does: ["paletteModify", at] },
      { name: "Remove swatch or group", icon: "x", hint: "Out of the palette", does: ["paletteRemove", at] },
    ]);
  });
  // commands: painting.paletteSwatch (a name chosen in the list)
  find.addEventListener("change", () => {
    if (find.value) ctx.run("paletteSwatch", { ...placeArgs(placeOfKey(find.value)) });
  });
  return { draw };
}
const placeArgs = (p: PalettePlace): Record<string, unknown> => ({ group: p.group, column: p.col, row: p.row });

// ---- the windows

/** A window of the app's rows and text fields, with Cancel and OK; `ok` gets the values and whether to close. */
function formWindow(
  ctx: PaletteWindowCtx,
  o: { title: string; testid: string; texts?: ReadonlyArray<{ k: string; label: string; value: string }>; values: Record<string, number | string | boolean>; sections: SettingRowsOptions["sections"]; extra?: string; shown?(dlg: HTMLDialogElement, values: Record<string, number | string | boolean>): void; ok(values: Record<string, number | string | boolean>, texts: Record<string, string>): boolean | void; cancel?(): void },
): HTMLDialogElement {
  const id = `pt-${o.testid}`;
  const dlg = ctx.dialog({
    className: "confirm pt-selop-dlg",
    testid: o.testid,
    titleId: `${id}-title`,
    html: `<h2 id="${id}-title">${esc(o.title)}</h2>${(o.texts ?? []).map((t) => `<div class="adj-row has-select"><label class="adj-label" for="${id}-${t.k}">${esc(t.label)}</label><input type="text" class="prompt-input" id="${id}-${t.k}" data-text="${t.k}" autocomplete="off" spellcheck="false" maxlength="200" value="${esc(t.value)}"></div>`).join("")}<div data-f-rows></div>${o.extra ?? ""}
      <div class="confirm-actions"><button type="button" value="cancel" data-f-cancel>Cancel</button><button type="button" class="is-primary" value="ok" data-f-ok>OK</button></div>`,
  });
  const v = o.values;
  const rows = ctx.rows(dlg.querySelector<HTMLElement>("[data-f-rows]")!, {
    sections: o.sections,
    get: (k) => v[k] ?? 0,
    set: (k, x) => void (v[k] = x),
    reset: (keys) => {
      for (const s of keys) v[s.k] = s.def;
      rows.build();
    },
  });
  rows.build();
  o.shown?.(dlg, v);
  const texts = (): Record<string, string> => Object.fromEntries([...dlg.querySelectorAll<HTMLInputElement>("[data-text]")].map((i) => [i.dataset["text"]!, i.value]));
  // commands: (the window's own buttons: what OK does is the caller's command)
  dlg.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-f-cancel]")) {
      o.cancel?.();
      dlg.close();
    } else if (t.closest("[data-f-ok]") && o.ok(v, texts()) !== false) dlg.close();
  });
  // view-state: (Escape closes it as Cancel)
  dlg.addEventListener("cancel", () => o.cancel?.());
  return dlg;
}

/** The original's swatch window: Add a new Color Swatch (its group first) or the same for a swatch there (no group). */
export function openSwatchWindow(ctx: PaletteWindowCtx, groups: readonly string[] | null, s: Swatch, done: (s: Swatch, group: string) => void): void {
  const values: Record<string, number | string | boolean> = { colour: s.hex, spot: s.spot, group: groups?.[0] ?? "" };
  formWindow(ctx, {
    title: "Add a new Colour Swatch",
    testid: "painting-swatch",
    texts: [{ k: "id", label: "Swatch ID", value: s.id }, { k: "name", label: "Colour swatch name", value: s.name }],
    values,
    sections: () => [{ title: "", items: [...(groups ? [{ k: "group", t: "choice" as const, label: "Swatch Group", opts: groups.map((g) => [g, g || "Default"] as const), def: groups[0] ?? "", dropdown: true as const }] : []), { k: "colour", t: "colour", label: "Colour", def: s.hex }, { k: "spot", t: "toggle", label: "Spot colour", def: false, tip: "A spot colour is a colour that the printer is able to print without mixing the paints it has available to it. The opposite is called a process colour." }] }],
    ok: (v, t) => done({ hex: String(v["colour"]), spot: v["spot"] === true, id: t["id"] ?? "", name: t["name"] ?? "" }, String(v["group"] ?? "")),
  });
}

/** Removing Swatch Group: whether its colours are kept (moved into the palette's own group). */
export function openRemoveGroup(ctx: PaletteWindowCtx, done: (keep: boolean) => void): void {
  formWindow(ctx, { title: "Removing Swatch Group", testid: "painting-remove-group", values: { keep: false }, sections: () => [{ title: "", items: [{ k: "keep", t: "toggle", label: "Keep the Colours", def: false }] }], ok: (v) => done(v["keep"] === true) });
}

/** A new palette: its name and its kind of file, as the original asks. */
export function openNewPalette(ctx: PaletteWindowCtx, done: (name: string, gpl: boolean) => void): void {
  formWindow(ctx, {
    title: "New Palette",
    testid: "painting-new-palette",
    texts: [{ k: "name", label: "New palette name", value: "New Palette" }],
    values: { type: "kpl" },
    sections: () => [{ title: "", items: [{ k: "type", t: "choice", label: "File type", opts: [["kpl", "Palette (KPL)"], ["gpl", "GIMP Palette (GPL)"]], def: "kpl", dropdown: true }] }],
    ok: (v, t) => {
      if (!t["name"]?.trim()) return false;
      done(t["name"].trim(), v["type"] === "gpl");
    },
  });
}

/**
 * The Palette Editor, as the original's: the palette's name and columns of swatches; its groups (Add a swatch group, the group picked,
 * its rows, rename and remove); OK keeps every change as one step, Cancel none. A GIMP palette keeps only its own group.
 */
export function openPaletteEditor(ctx: PaletteWindowCtx & { askText(title: string, label: string, value: string): Promise<string | null> }, doc: PaletteDoc, done: (d: PaletteDoc) => void): void {
  const d: PaletteDoc = JSON.parse(JSON.stringify(doc)) as PaletteDoc;
  const rowsOf = new Map<object, number>();
  const values: Record<string, number | string | boolean> = { columns: d.columns, group: "", rows: d.groups[0]?.rows ?? 0 };
  const groupOpts = (): Array<readonly [string, string]> => d.groups.map((g) => [g.name, g.name || "Default"] as const);
  let dlg: HTMLDialogElement | null = null;
  const draw = (): void => {
    const sel = dlg!.querySelector<HTMLSelectElement>('[data-k="group"] select');
    if (sel) sel.innerHTML = groupOpts().map(([k, l]) => `<option value="${esc(k)}"${k === values["group"] ? " selected" : ""}>${esc(l)}</option>`).join("");
    const own = values["group"] === "";
    for (const b of dlg!.querySelectorAll<HTMLButtonElement>("[data-pe-rename], [data-pe-remove]")) b.disabled = own;
    dlg!.querySelector<HTMLButtonElement>("[data-pe-add]")!.disabled = d.gpl;
  };
  dlg = formWindow(ctx, {
    title: "Palette Editor",
    testid: "painting-palette-editor",
    texts: [{ k: "name", label: "Palette name", value: d.name }],
    values,
    sections: () => [
      { title: "Palette options", items: [{ k: "columns", t: "range", label: "Columns of swatches", min: 1, max: MAX_PALETTE_COLUMNS, step: 1, def: 16, usual: [1, 32] }] },
      { title: "Swatch Group options", items: [{ k: "group", t: "choice", label: "Swatch group", opts: groupOpts(), def: "", dropdown: true }, { k: "rows", t: "range", label: "Rows of swatches in group", min: 0, max: 1000, step: 1, def: 20, usual: [0, 40] }] },
    ],
    extra: `<div class="pt-levels-btns pt-pe-btns"><button type="button" data-pe-add>Add swatch group</button><button type="button" data-pe-rename>Rename group</button><button type="button" data-pe-remove>Remove group</button></div>`,
    shown: (el, v) => {
      // view-state: (the group picked shows its rows; a change of rows or columns waits for OK)
      el.addEventListener("change", () => {
        const g = d.groups.find((x) => x.name === v["group"]);
        if (g && (el.querySelector('[data-k="group"] select') as HTMLSelectElement | null)?.matches(":focus")) {
          v["rows"] = rowsOf.get(g) ?? g.rows;
          (el.querySelector('[data-k="rows"] input[type=number]') as HTMLInputElement).value = String(v["rows"]);
          (el.querySelector('[data-k="rows"] input[type=range]') as HTMLInputElement).value = String(v["rows"]);
        } else if (g) rowsOf.set(g, Number(v["rows"]));
        draw();
      });
      // commands: (the editor's group buttons change its own copy; OK runs the command)
      el.addEventListener("click", async (e) => {
        const t = e.target as HTMLElement;
        if (t.closest("[data-pe-add]")) {
          const name = await ctx.askText("New swatch group", "New swatch group name:", newGroupName(d));
          if (!name?.trim() || d.groups.some((g) => g.name === name.trim())) return;
          d.groups.push({ name: name.trim(), rows: 20, cells: {} });
          v["group"] = name.trim();
          v["rows"] = 20;
        } else if (t.closest("[data-pe-rename]")) {
          const g = d.groups.find((x) => x.name === v["group"]);
          const name = g ? await ctx.askText("Rename swatch group", "New swatch group name:", g.name) : null;
          if (!g || !name?.trim() || d.groups.some((x) => x !== g && x.name === name.trim())) return;
          g.name = name.trim();
          v["group"] = g.name;
        } else if (t.closest("[data-pe-remove]")) {
          const name = String(v["group"]);
          if (!name) return;
          openRemoveGroup(ctx, (keep) => {
            removeGroup(d, name, keep);
            v["group"] = "";
            v["rows"] = d.groups[0]?.rows ?? 0;
            draw();
          });
          return;
        } else return;
        draw();
      });
    },
    ok: (v, t) => {
      const name = t["name"]?.trim();
      if (name) d.name = name;
      for (const [g, rows] of rowsOf) if (d.groups.includes(g as PaletteDoc["groups"][number])) setRows(g as PaletteDoc["groups"][number], rows);
      setColumns(d, Number(v["columns"]));
      done(d);
    },
  });
  draw();
}
