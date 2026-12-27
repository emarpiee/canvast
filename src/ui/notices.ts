import type { EditorState } from "../app/editor-state";
import { ICONS } from "./icons";
import { esc } from "./format";

/**
 * Notices (ADR 0053): what the app tells the user, where it can be seen. A stack at the bottom centre of the window, above every view,
 * replaces the small line that used to appear in the toolbar for a few seconds. A notice has an icon and a colour by kind, a progress
 * bar when it reports work in progress (importing, indexing), a close button, and a live region so it is read out. Each notice fades after a time
 * worked out from its words (`lifetimeOf`), errors stay longer, and a progress notice stays while it is being updated.
 *
 * Code anywhere still sets `editor.message`; this module takes it, works out the kind from the wording and the progress from
 * "3 of 10" or "45%", and replaces the earlier notice of the same activity instead of stacking a new one.
 */
export type NoticeKind = "info" | "progress" | "success" | "warning" | "error";

export interface Notice {
  readonly text: string;
  readonly kind: NoticeKind;
  /** 0 to 1, or null for work of unknown length. Only for `progress`. */
  readonly progress?: number | null;
  /** Stays while the work reports (a watchdog closes it only if the work never says it ended): set by app/progress.ts. */
  readonly sticky?: boolean;
  /** Notices with the same channel replace each other (all importing messages, say). */
  readonly channel?: string;
  /** A button on the notice (e.g. View); it runs and the notice goes. */
  readonly action?: { readonly label: string; /** The command it runs (ADR 0205). */ readonly command?: string; run(): void };
  /** More buttons (an alarm's Snooze, Done, Open): `run` gets its button (a menu opens from it); the notice goes unless it says "keep". */
  readonly actions?: ReadonlyArray<{ readonly label: string; readonly command?: string; readonly title?: string; readonly menu?: boolean; run(button: HTMLElement): void | "keep" }>;
  /** A second line under the text. */
  readonly detail?: string;
  /** Its own icon (an alarm's bell). */
  readonly icon?: string;
  /** Stays until it is answered (no timer, never pushed out by newer ones): an alarm. */
  readonly stay?: boolean;
  /** Its name, to close it with `close`. */
  readonly id?: string;
  /** Run when its × is pressed (in place of only closing it). */
  readonly dismiss?: { readonly command?: string; run(): void };
}

/** The kind, progress and channel a plain message means. */
export function classify(text: string): Notice {
  const of = /^Importing (\d+) of (\d+)/.exec(text);
  if (of) return { text, kind: "progress", progress: Number(of[1]) / Number(of[2]), channel: "import" };
  if (/^Importing\b/.test(text)) return { text, kind: "progress", progress: null, channel: "import" };
  const pct = /^Indexing .*?(\d+)%/.exec(text);
  if (pct) return { text, kind: "progress", progress: Number(pct[1]) / 100, channel: "index" };
  // (a place or size read out while something is dragged: each one replaces the last, never a stack)
  if (/^(X|Y|Width): -?\d/.test(text)) return { text, kind: "info", channel: "readout" };
  if (/^(Could not|Not saved|Save failed|Storage unavailable|Upgrade could not|The browser reset|Text is too long|That bookmark)/i.test(text) || /failed|error/i.test(text)) return { text, kind: "error" };
  if (/^(Read-only|Skipped|Upgrading|canvast was upgraded|Select at least|Pasted in place)/i.test(text)) return { text, kind: "warning" };
  if (/^(Imported|Deleted|Copied|Showed|Unlocked|Saved|Upgraded|Exported)/i.test(text) || /^\d+ new file/.test(text)) return { text, kind: "success" };
  return { text, kind: "info" };
}

/** How long a notice stays: a little to notice it plus time to read it (about 55 ms a character, more with a button to press), at least this much for its kind and at most the cap. */
const MIN_MS: Record<NoticeKind, number> = { info: 2500, success: 2200, warning: 4000, error: 6000, progress: 2500 };
const MAX_MS: Record<NoticeKind, number> = { info: 10_000, success: 8000, warning: 12_000, error: 16_000, progress: 6000 };
export const lifetimeOf = (n: Notice): number => Math.min(MAX_MS[n.kind], Math.max(MIN_MS[n.kind], 1500 + 55 * n.text.length + (n.action ? 2500 : 0)));
const MAX_SHOWN = 3;
/** A sticky progress notice that has not been updated for this long is closed: the work must have ended without saying so. */
const WATCHDOG_MS = 120_000;

interface Shown {
  readonly el: HTMLElement;
  readonly notice: Notice;
  timer: ReturnType<typeof setTimeout> | null;
}

export interface Notices {
  push(n: Notice): void;
  /** Close the notice of this id (`Notice.id`). */
  close(id: string): void;
  subscribe(fn: (text: string) => void): void;
}

export function mountNotices(host: HTMLElement, editor: EditorState): Notices {
  const stack = document.createElement("div");
  stack.id = "notices";
  stack.dataset["testid"] = "toast";
  // The container is the live region; each notice carries its own role (status, or alert for an error).
  stack.setAttribute("aria-live", "polite");
  stack.hidden = true;
  host.appendChild(stack);
  const shown: Shown[] = [];
  const mirrors: Array<(text: string) => void> = [];

  const icon = (n: Notice): string => n.icon ?? (n.kind === "progress" ? `<span class="notice-spin">${ICONS.loader}</span>` : n.kind === "success" ? ICONS.circleCheck : n.kind === "error" ? ICONS.circleAlert : n.kind === "warning" ? ICONS.triangleAlert : ICONS.info);
  const fill = (s: Shown, n: Notice): void => {
    const bar = n.kind === "progress" ? `<span class="notice-bar${n.progress == null ? " is-unknown" : ""}"><span style="width:${Math.round((n.progress ?? 0) * 100)}%"></span></span>` : "";
    s.el.className = `notice is-${n.kind}`;
    s.el.setAttribute("role", n.kind === "error" ? "alert" : "status");
    if (n.id) s.el.dataset["notice"] = n.id;
    const more = n.actions?.length ? `<span class="notice-actions">${n.actions.map((a, i) => `<button type="button" class="notice-action" data-act="${i}"${a.command ? ` data-command="${esc(a.command)}"` : ""}${a.menu ? ' aria-haspopup="menu"' : ""}${a.title ? ` title="${esc(a.title)}"` : ""}>${esc(a.label)}</button>`).join("")}</span>` : "";
    s.el.innerHTML = `<span class="notice-icon">${icon(n)}</span><span class="notice-body"><span class="notice-text">${esc(n.text)}</span>${n.detail ? `<span class="notice-detail">${esc(n.detail)}</span>` : ""}${bar}${more}</span>${n.action ? `<button type="button" class="notice-action">${esc(n.action.label)}</button>` : ""}<button type="button" class="notice-close"${n.dismiss?.command ? ` data-command="${esc(n.dismiss.command)}"` : ""} aria-label="Dismiss" title="Dismiss">${ICONS.x}</button>`;
  };
  const remove = (s: Shown): void => {
    if (s.timer) clearTimeout(s.timer);
    s.el.remove();
    shown.splice(shown.indexOf(s), 1);
    stack.hidden = shown.length === 0;
  };
  const arm = (s: Shown): void => {
    if (s.timer) clearTimeout(s.timer);
    if (s.notice.stay) return;
    s.timer = setTimeout(() => remove(s), s.notice.sticky ? WATCHDOG_MS : lifetimeOf(s.notice));
  };

  const push = (n: Notice): void => {
    for (const fn of mirrors) fn(n.text);
    // The same activity replaces its earlier notice; an identical text only renews its time.
    const same = shown.find((s) => (n.id ? s.notice.id === n.id : (n.channel && s.notice.channel === n.channel) || s.notice.text === n.text));
    if (same) {
      (same as { notice: Notice }).notice = n;
      fill(same, n);
      arm(same);
      return;
    }
    // Work that has ended (a result arrives) replaces the progress notice that reported it.
    if (n.kind !== "progress") for (const s of [...shown]) if (s.notice.kind === "progress" && !s.notice.sticky) remove(s); // (a sticky one ends by its own channel)
    const el = document.createElement("div");
    const s: Shown = { el, notice: n, timer: null };
    fill(s, n);
    // commands: (a notice's button runs its action's command)
    el.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      const act = t.closest<HTMLElement>("[data-act]");
      if (t.closest(".notice-close")) {
        s.notice.dismiss?.run();
        remove(s);
      } else if (act) {
        if (s.notice.actions?.[Number(act.dataset["act"])]?.run(act) !== "keep") remove(s);
      } else if (t.closest(".notice-action")) {
        s.notice.action?.run();
        remove(s);
      }
    });
    el.addEventListener("pointerenter", () => s.timer && clearTimeout(s.timer));
    el.addEventListener("pointerleave", () => arm(s));
    stack.appendChild(el);
    shown.push(s);
    for (let over = shown.length - MAX_SHOWN, i = 0; over > 0 && i < shown.length; ) if (shown[i]!.notice.stay) i++; else (remove(shown[i]!), over--);
    stack.hidden = false;
    arm(s);
  };

  editor.subscribe(() => {
    if (editor.progressDone.size) {
      for (const channel of editor.progressDone) for (const s of [...shown]) if (s.notice.channel === channel && s.notice.kind === "progress") remove(s);
      editor.progressDone.clear();
    }
    if (editor.progressNow) {
      const p = editor.progressNow;
      editor.progressNow = null;
      push({ text: p.text, kind: "progress", progress: p.fraction, channel: p.channel, sticky: true, ...(p.cancel ? { actions: [{ label: p.cancel.label, command: p.cancel.command, run: () => p.cancel!.run() }] } : {}) });
    }
    if (!editor.message) return;
    const text = editor.message;
    const action = editor.messageAction;
    editor.message = "";
    editor.messageAction = null;
    push(action ? { ...classify(text), action } : classify(text));
  });
  return {
    push,
    close: (id) => {
      const s = shown.find((x) => x.notice.id === id);
      if (s) remove(s);
    },
    subscribe: (fn) => void mirrors.push(fn),
  };
}
