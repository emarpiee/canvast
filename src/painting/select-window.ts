import type { PaintingAction } from "./actions";
import type { PaintSetting, SettingRowsOptions } from "./tool-options";

/**
 * The Select menu's windows for Feather, Grow, Shrink and Border, as the original's: one size (1 to 100000 px), Shrink's "Shrink from
 * image border" and Border's "Anti-aliasing" (only for widths over 1), OK and Cancel. Each opens with what was last kept with OK in
 * this session, as the original's do.
 */
export interface SelectWindowCtx {
  dialog(o: { className: string; testid: string; titleId: string; html: string; /** Left open beside the work (painting goes on under it); else it holds the rest until it is closed. */ free?: true }): HTMLDialogElement;
  rows(el: HTMLElement, o: SettingRowsOptions): { build(): void; sync(): void };
  run(a: PaintingAction, o?: Record<string, unknown>): void;
}

export type SelectWindow = "selectFeather" | "selectGrow" | "selectShrink" | "selectBorder";

const WINDOWS: Record<SelectWindow, { title: string; label: string; extra?: PaintSetting }> = {
  selectFeather: { title: "Feather Selection", label: "Feather radius" },
  selectGrow: { title: "Grow Selection", label: "Grow by" },
  selectShrink: { title: "Shrink Selection", label: "Shrink by", extra: { k: "fromBorder", t: "toggle", label: "Shrink from image border", def: true } },
  selectBorder: { title: "Border Selection", label: "Border width", extra: { k: "antialiasing", t: "toggle", label: "Anti-aliasing", def: false } },
};

/** What each window last kept (this session). */
const kept = new Map<SelectWindow, Record<string, number | boolean>>();

export function openSelectWindow(ctx: SelectWindowCtx, a: SelectWindow): void {
  document.querySelector<HTMLDialogElement>("dialog.pt-selop-dlg")?.close();
  const w = WINDOWS[a];
  const v: Record<string, number | boolean> = { radius: 1, ...(w.extra ? { [w.extra.k]: w.extra.def as boolean } : {}), ...kept.get(a) };
  const dlg = ctx.dialog({
    className: "confirm pt-selop-dlg",
    testid: "painting-select-window",
    titleId: "pt-selop-title",
    html: `<h2 id="pt-selop-title">${w.title}</h2>
      <div data-s-rows></div>
      <div class="confirm-actions"><button type="button" value="cancel" data-s-cancel>Cancel</button><button type="button" class="is-primary" value="ok" data-s-ok>OK</button></div>`,
  });
  const items: PaintSetting[] = [{ k: "radius", t: "range", label: w.label, min: 1, max: 100000, step: 1, def: 1, usual: [1, 100], exp: 3 }];
  if (w.extra) items.push(w.extra);
  const rows = ctx.rows(dlg.querySelector<HTMLElement>("[data-s-rows]")!, {
    sections: () => [{ title: w.title, items }],
    noHeads: true,
    get: (k) => v[k] ?? 0,
    set: (k, x) => {
      v[k] = k === "radius" ? Math.max(1, Math.min(100000, Math.round(Number(x)))) : x === true;
      if (k === "radius") aa();
    },
    reset: (keys) => {
      for (const s of keys) v[s.k] = s.def as number | boolean;
      rows.sync();
    },
    bound: (r, s) => {
      if (s.k !== "antialiasing") return;
      aaBox = r.querySelector<HTMLInputElement>("input[type=checkbox]");
      aa();
    },
  });
  // (Anti-aliasing is only for a border wider than 1 px: off and unticked until then, its choice kept for when it is wider)
  let aaBox: HTMLInputElement | null = null;
  const aa = (): void => {
    if (!aaBox) return;
    const on = Number(v["radius"]) > 1;
    aaBox.disabled = !on;
    aaBox.checked = on && v["antialiasing"] === true;
  };
  rows.build();
  let settled = false;
  const close = (): void => {
    settled = true;
    dlg.close();
  };
  const ok = (): void => {
    close();
    kept.set(a, { ...v });
    ctx.run(a, { ...v, ...(a === "selectBorder" ? { antialiasing: v["antialiasing"] === true && Number(v["radius"]) > 1 } : {}) });
  };
  // commands: painting.selectFeather, painting.selectGrow, painting.selectShrink, painting.selectBorder (OK runs it with its settings)
  dlg.addEventListener("click", (e) => {
    const el = e.target as HTMLElement;
    if (el.closest("[data-s-cancel]")) close();
    else if (el.closest("[data-s-ok]")) ok();
  });
  // commands: (as the buttons: Escape cancels, Enter keeps)
  dlg.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Enter" && !(e.target as HTMLElement).closest("select, button")) {
      e.preventDefault();
      ok();
    }
  });
  // view-state: (closed by other means: as Cancel)
  dlg.addEventListener("close", () => void (settled = true));
  dlg.querySelector<HTMLInputElement>("input")?.focus();
}
