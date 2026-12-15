import { scrubNumbers } from "../colour-picker/scrub";
// The person's side of macros (ADR 0205, commands/macros.ts): the list of the workspace's macros (run, edit, rename, delete, make one of
// what was done lately) and a macro's editor, its steps as lines. Every button runs a macro command, as an AI agent does.
import { commands, pressCommand } from "../commands/registry";
import { RECENT_KEPT, type Macro, type Macros, type MacroStep } from "../commands/macros";
import { plural } from "../doc/plural";
import { fieldHtml, listDialog, promptDialog } from "./confirm";
import { esc } from "./format";
import { ICONS } from "./icons";
import { makeModal, showModal } from "./modal";

/** A step as its line in the editor: the command's id, then its options as JSON when it has some. */
export const stepLine = (s: MacroStep): string => (s.options && Object.keys(s.options).length ? `${s.id} ${JSON.stringify(s.options)}` : s.id);
/** A line of the editor as a step, or what is wrong with it. */
export function lineStep(line: string): MacroStep | string {
  const m = /^\s*([^\s{]+)\s*(\{.*\})?\s*$/.exec(line);
  if (!m) return `“${line.trim().slice(0, 60)}” is not a command id with its options`;
  if (!m[2]) return { id: m[1]! };
  try {
    const options = JSON.parse(m[2]) as unknown;
    if (!options || typeof options !== "object" || Array.isArray(options)) return `the options of ${m[1]} are not an object`;
    return { id: m[1]!, options: options as Record<string, unknown> };
  } catch {
    return `the options of ${m[1]} are not JSON`;
  }
}

/** The workspace's macros (set by mountMacroPanel): what the picker reads the recent actions from. */
let theMacros: Macros | null = null;

/**
 * Choose which of the actions done lately become a macro: every one listed (newest last) with a box to tick; "the last" N ticks the newest
 * N, and any can be ticked or not. Saved by the command macro.set (the steps chosen, in order).
 */
export async function saveRecentAsMacro(by: "any" | "person" | "agent", ticked = Infinity): Promise<void> {
  const recent = theMacros?.recent(RECENT_KEPT, by) ?? [];
  if (!recent.length) return;
  const n0 = Math.min(ticked, recent.length);
  const dlg = makeModal({
    className: "confirm macro-editor",
    testid: "macro-from-recent",
    titleId: "macro-recent-title",
    html: `
    <h2 id="macro-recent-title">Save actions as a macro</h2>
    <p>${by === "agent" ? "AI agent activity" : "What was done"} lately, oldest first: tick the steps to keep, to run them again or give them to an AI agent.</p>
    <label class="dlg-field is-inline"><span class="dlg-label">The last</span><input type="number" class="prompt-input is-short" data-recent-count min="1" max="${recent.length}" value="${n0}"><span class="dlg-label">of ${plural(recent.length, "action")}</span></label>
    <ul class="confirm-list agent-log macro-recent">${recent.map((r, i) => `<li><label><input type="checkbox" data-recent="${i}"${i >= recent.length - n0 ? " checked" : ""}> <time>${new Date(r.at).toLocaleTimeString()}</time> <span class="agent-log-what">${esc(r.title)} <small>${esc(r.id)}${r.by === "agent" ? " · AI agent" : ""}</small></span></label></li>`).join("")}</ul>
    ${fieldHtml("Name", `<input type="text" class="prompt-input" data-macro-name maxlength="120" spellcheck="false">`)}
    ${fieldHtml("What it does", `<input type="text" class="prompt-input" data-macro-description maxlength="300" placeholder="Optional">`)}
    <p class="macro-error" data-macro-error role="alert" hidden></p>
    <div class="confirm-actions"><button type="button" value="cancel">Cancel</button><button type="button" class="is-primary" value="ok" data-command="macro.set">${ICONS.save}<span>Save</span></button></div>`,
  });
  const q = <T extends HTMLElement>(sel: string): T => dlg.querySelector<T>(sel)!;
  scrubNumbers(dlg); // (its number is dragged as every other is)
  const boxes = [...dlg.querySelectorAll<HTMLInputElement>("[data-recent]")];
  const error = q<HTMLElement>("[data-macro-error]");
  // view-state: (the picker's own: "the last N" ticks the newest N)
  q<HTMLInputElement>("[data-recent-count]").addEventListener("input", (e) => {
    const n = Math.max(0, Math.min(recent.length, Math.round(Number((e.target as HTMLInputElement).value) || 0)));
    boxes.forEach((b, i) => void (b.checked = i >= recent.length - n));
  });
  return new Promise((resolve) => {
    // commands: macro.set (Save: the steps ticked, in order)
    dlg.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest("button");
      if (!b) return;
      if (b.value !== "ok") return void dlg.close();
      const steps = boxes.filter((x) => x.checked).map((x) => recent[Number(x.dataset["recent"])]!).map(({ id, options }) => (options ? { id, options } : { id }));
      if (!steps.length) return void ((error.textContent = "Tick at least one step."), (error.hidden = false));
      void commands.execute("macro.set", { name: q<HTMLInputElement>("[data-macro-name]").value.trim(), steps, description: q<HTMLInputElement>("[data-macro-description]").value }, { caller: "ui" }).then((r) => {
        if (!r.ok) return void ((error.textContent = r.error), (error.hidden = false));
        dlg.close();
      });
    });
    showModal(dlg, () => resolve());
    q<HTMLInputElement>("[data-macro-name]").focus();
  });
}

/** Keep the steps chosen (a list's rows) as a macro: its name and what it does asked first, then the command macro.set. */
export async function saveStepsAsMacro(steps: readonly MacroStep[], what: string): Promise<void> {
  if (!steps.length) return;
  const name = await promptDialog({ title: `Save ${plural(steps.length, "step")} as a macro`, lines: [`${what}, to run again or to give an AI agent. Its steps can be edited in Macros.`], value: "", confirmLabel: "Save" });
  if (name?.trim()) pressCommand("macro.set", { name: name.trim(), steps: [...steps], description: what });
}

/** A macro's editor: its name, what it does, and its steps, one a line. Save runs macro.set (which checks every step). */
function editMacro(m: Macro | null): Promise<void> {
  const dlg = makeModal({
    className: "confirm macro-editor",
    testid: "macro-editor",
    titleId: "macro-editor-title",
    html: `
    <h2 id="macro-editor-title">${m ? `Edit the macro “${esc(m.name)}”` : "New macro"}</h2>
    <p>One step a line: a command's id, then its options as JSON (as <code>macro.get</code> gives them). The palette and <em>List the commands</em> give the ids.</p>
    ${fieldHtml("Name", `<input type="text" class="prompt-input" data-macro-name value="${esc(m?.name ?? "")}" maxlength="120" spellcheck="false">`)}
    ${fieldHtml("What it does", `<input type="text" class="prompt-input" data-macro-description value="${esc(m?.description ?? "")}" maxlength="300" placeholder="Optional">`)}
    ${fieldHtml("Steps", `<textarea class="prompt-input is-code" data-macro-steps rows="10" spellcheck="false" placeholder="view.home&#10;edit.selectAll">${esc((m?.steps ?? []).map(stepLine).join("\n"))}</textarea>`)}
    <p class="macro-error" data-macro-error role="alert" hidden></p>
    <div class="confirm-actions">
      <button type="button" value="cancel">Cancel</button>
      <button type="button" class="is-primary" value="ok" data-command="macro.set">${ICONS.save}<span>Save</span></button>
    </div>`,
  });
  const q = <T extends HTMLElement>(s: string): T => dlg.querySelector<T>(s)!;
  const error = q<HTMLElement>("[data-macro-error]");
  return new Promise((resolve) => {
    // commands: macro.set (Save), macro.delete when renamed (the old name goes)
    dlg.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest("button");
      if (!b) return;
      if (b.value !== "ok") return void dlg.close();
      const lines = q<HTMLTextAreaElement>("[data-macro-steps]").value.split("\n").filter((l) => l.trim());
      const steps: MacroStep[] = [];
      for (const [i, l] of lines.entries()) {
        const s = lineStep(l);
        if (typeof s === "string") return void ((error.textContent = `Line ${i + 1}: ${s}.`), (error.hidden = false));
        steps.push(s);
      }
      const name = q<HTMLInputElement>("[data-macro-name]").value.trim();
      void commands.execute("macro.set", { name, steps, description: q<HTMLInputElement>("[data-macro-description]").value }, { caller: "ui" }).then(async (r) => {
        if (!r.ok) return void ((error.textContent = r.error), (error.hidden = false));
        if (m && m.name !== name) await commands.execute("macro.delete", { name: m.name }, { caller: "ui" });
        dlg.close();
      });
    });
    showModal(dlg, () => resolve());
    q<HTMLInputElement>(m ? "[data-macro-steps]" : "[data-macro-name]").focus();
  });
}

/** The macros' list and editor as commands (macro.manage, macro.edit). */
export function mountMacroPanel(macros: Macros): void {
  theMacros = macros;
  const row = (m: Macro): string => `<li><span class="agent-log-what"><strong>${esc(m.name)}</strong> · ${plural(m.steps.length, "step")}${m.description ? `<br><small>${esc(m.description)}</small>` : ""}</span>
    <button type="button" class="set-done" data-macro-act="run" data-macro="${esc(m.name)}" data-command="macro.run">Run</button>
    <button type="button" class="set-done" data-macro-act="edit" data-macro="${esc(m.name)}" data-command="macro.edit">Edit</button>
    <button type="button" class="set-done" data-macro-act="rename" data-macro="${esc(m.name)}" data-command="macro.rename">Rename</button>
    <button type="button" class="set-done" data-macro-act="delete" data-macro="${esc(m.name)}" data-command="macro.delete">${ICONS.trash2}<span>Delete</span></button></li>`;
  const open = (): void => {
    listDialog({
      title: "Macros",
      testid: "macro-list-dialog",
      lines: ["Lists of commands this workspace keeps: run one again, or give it to an AI agent (it reads them with macro.list and macro.get)."],
      body: () => `<div class="confirm-actions"><button type="button" class="set-done" data-macro-act="new" data-command="macro.edit">New macro…</button><button type="button" class="set-done" data-macro-act="recent" data-command="macro.set" title="A macro of what was done lately">Save recent actions…</button></div><ul class="confirm-list agent-log">${macros.macros.map(row).join("") || "<li>None yet.</li>"}</ul>`,
      onClick: (t, refresh) => {
        const b = t.closest<HTMLElement>("[data-macro-act]");
        if (!b) return;
        const name = b.dataset["macro"] ?? "";
        const act = b.dataset["macroAct"];
        if (act === "run") pressCommand("macro.run", { name });
        else if (act === "edit") pressCommand("macro.edit", { name });
        else if (act === "new") pressCommand("macro.edit", {});
        else if (act === "recent") void saveRecentAsMacro("any").then(refresh);
        else if (act === "delete") void commands.execute("macro.delete", { name }, { caller: "ui" }).then(refresh);
        else if (act === "rename")
          void promptDialog({ title: `Rename the macro “${name}”`, lines: [], value: name, confirmLabel: "Rename" }).then((to) => (to?.trim() ? commands.execute("macro.rename", { name, to: to.trim() }, { caller: "ui" }) : null)).then(refresh);
      },
    });
  };
  commands.setProvider("macro-panel", () => [
    { id: "macro.manage", group: "Macro", kind: "macro", title: "Macros", hint: "Run, edit or save lists of commands", icon: ICONS.play, risk: "read", words: "recipes saved actions history", exec: () => void open() },
    { id: "macro.edit", group: "Macro", kind: "macro", title: "Edit a macro", hint: "Its steps, one a line; no name: a new one", icon: ICONS.play, risk: "edit", record: false,
      options: [{ name: "name", type: "text", doc: "the macro (none: a new one)" }],
      exec: async (o) => {
        const m = o["name"] === undefined ? null : macros.macros.find((x) => x.name === String(o["name"]));
        if (o["name"] !== undefined && !m) return { ok: false, error: `There is no macro "${String(o["name"])}".` };
        await editMacro(m ?? null);
      } },
  ]);
}
