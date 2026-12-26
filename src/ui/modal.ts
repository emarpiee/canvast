import { resizeEdges, resized } from "./resize-edges";
/**
 * The one way a modal dialog is made: a native `<dialog>` (focus kept inside, the rest of the page inert, Escape closes), added to the page when it
 * is made and gone from it when it closes. `locked` keeps it open on Escape (a lock screen, a busy screen). A dialog brings only its contents.
 */
export interface ModalOptions {
  className: string;
  testid: string;
  /** The id of the element in `html` that names it. */
  titleId: string;
  html: string;
  locked?: boolean;
  /** A window over the page (shown with `show()`): moved by its title (its first `h2`), sized from every side and corner. */
  movable?: boolean;
  /** Where a movable window stays whole, moved or sized (the view it belongs to: the painting's); the window itself when left out. */
  within?: () => DOMRect;
}

export function makeModal(o: ModalOptions): HTMLDialogElement {
  const dlg = document.createElement("dialog");
  dlg.className = o.className;
  dlg.dataset["testid"] = o.testid;
  dlg.setAttribute("aria-labelledby", o.titleId);
  dlg.innerHTML = o.html;
  if (o.locked) {
    dlg.dataset["locked"] = "";
    dlg.addEventListener("cancel", (e) => e.preventDefault());
  }
  document.body.appendChild(dlg);
  markIconButtons(dlg);
  if (o.movable) {
    oneLayout(dlg);
    movable(dlg, o.within ?? (() => new DOMRect(0, 0, innerWidth, innerHeight)));
  }
  return dlg;
}

/** A floating window's one layout, as a list dialog's (listDialog): its title and its buttons stay, what is between them scrolls. A window
 *  that lays itself out so already (a list dialog: the brush editor) is left as it is. */
function oneLayout(dlg: HTMLDialogElement): void {
  if (dlg.classList.contains("list-dialog")) return;
  const kids = [...dlg.children], head = kids[0]?.matches("h2") ? kids[0] : null, foot = kids.at(-1)?.matches(".confirm-actions") ? kids.at(-1)! : null;
  const middle = kids.filter((k) => k !== head && k !== foot);
  if (!middle.length) return;
  const body = document.createElement("div");
  body.className = "modal-body";
  body.dataset["listBody"] = "";
  (foot ? foot.before(body) : dlg.append(body));
  body.append(...middle);
  dlg.classList.add("list-dialog", "is-form"); // (as wide as its rows need: not a list's width)
}

/** The least a movable window is sized to, px. */
const MIN = { w: 320, h: 200 };
function movable(dlg: HTMLDialogElement, within: () => DOMRect): void {
  dlg.classList.add("is-movable");
  const now = (): { x: number; y: number; w: number; h: number } => {
    const r = dlg.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  };
  // (placed by its corner from then on: the page's centring let go)
  const place = (r: { x: number; y: number; w: number; h: number }): void => {
    // (kept whole inside its view: never past its edges; a window bigger than the view is made to fit it)
    const v = within(), w = Math.min(r.w, v.width), h = Math.min(r.h, v.height);
    const x = Math.min(Math.max(r.x, v.left), v.right - w), y = Math.min(Math.max(r.y, v.top), v.bottom - h);
    Object.assign(dlg.style, { inset: "auto", margin: "0", left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, maxWidth: "none", maxHeight: "none" });
  };
  // view-state: (the window moved by its title)
  dlg.addEventListener("pointerdown", (e) => {
    const head = dlg.querySelector<HTMLElement>(":scope > h2");
    if (e.button !== 0 || !head?.contains(e.target as Node)) return;
    e.preventDefault();
    head.setPointerCapture(e.pointerId);
    const from = now(), x0 = e.clientX, y0 = e.clientY;
    const move = (m: PointerEvent): void => place({ ...from, x: from.x + m.clientX - x0, y: from.y + m.clientY - y0 });
    head.addEventListener("pointermove", move);
    // view-state: (the move ends)
    head.addEventListener("pointerup", () => head.removeEventListener("pointermove", move), { once: true });
  });
  let from = now();
  resizeEdges(dlg, { start: () => void (from = now()), move: (dx, dy, edge) => place(resized(from, edge, dx, dy, MIN)) });
}

/** A dialog's action buttons that hold an icon line it up with their words (`has-icon`): marked once, as the dialog is made or shown. */
function markIconButtons(dlg: HTMLElement): void {
  for (const b of dlg.querySelectorAll<HTMLElement>(".confirm-actions button")) b.classList.toggle("has-icon", !!b.querySelector("svg"));
}

/**
 * Where a menu or popover goes: into the newest open modal, whose page around it is inert (a popover put on the page could not be used), else
 * the page. Every menu and popover is put here.
 */
export const popHost = (): HTMLElement => [...document.querySelectorAll<HTMLDialogElement>("dialog[open]")].at(-1) ?? document.body;

const watchers = new Set<() => void>();
/** Told when a modal has opened or closed: what must stay above every modal moves into the newest (the window's row). */
export const onModalChange = (fn: () => void): void => void watchers.add(fn);
const modalChanged = (): void => watchers.forEach((fn) => fn());

/** Show it; `closed` runs once it has closed and left the page. */
export function showModal(dlg: HTMLDialogElement, closed?: () => void): void {
  markIconButtons(dlg);
  dlg.addEventListener("close", () => {
    dlg.remove();
    modalChanged();
    closed?.();
  });
  dlg.showModal();
  modalChanged();
}
