import { placeMenu } from "./more-menu";

/**
 * Every dropdown of the app is this one list (ADR 0198), installed once for the whole page: a `<select>` stays the field (its value, its
 * events, its look in a bar), but a press on it or an arrow key opens this list instead of the browser's own.
 *
 * - The arrow keys move through the choices; one rested on for a moment is applied (the font, the order...) and the list stays open, so the
 *   next can be tried at once. Enter or a click applies it and closes the list; Escape closes it; typing jumps to a choice by its first letters.
 * - It is placed as every menu (`placeMenu`): by its field, inside the window and off the selected things; it is as tall as its room allows,
 *   at most a set number of rows, and scrolls.
 * - A field with `data-native` keeps the browser's own list (none does today).
 * - A field with `data-search` has a search field at the top of its list (its value is the placeholder): typed words keep the choices that
 *   have them all, in the name or the hint. With `data-keep-open` a click applies a choice and leaves the list open (a font tried, then
 *   the next); a choice the field does not keep (an action such as "Add font file") closes it.
 * - An option's `data-style` is its row's own look (a font in its own letters), its `data-hint` a quieter word after the name.
 * - An option with `data-font` is a font (ui/font-choice.ts): the select's `data-sample` (else its name) in its letters, its name after it,
 *   its `data-title` (the file) on hover, found by either.
 * - Any option's `data-title` shows when the pointer rests on its row (what it is for).
 */
const DWELL_MS = 900;

let open: {
  select: HTMLSelectElement; pop: HTMLElement; all: HTMLElement[]; items: HTMLElement[]; at: number; timer: number; typed: string; typedAt: number;
  search: HTMLInputElement | null;
} | null = null;

const usable = (s: EventTarget | null): s is HTMLSelectElement =>
  s instanceof HTMLSelectElement && !s.multiple && s.size <= 1 && !s.disabled && !s.hasAttribute("data-native");

/** Choose option `i` of the open list: the field takes it, with the events a choice by hand sends. Whether the field kept it. */
function apply(i: number): boolean {
  if (!open) return false;
  const item = open.items[i];
  if (!item) return false;
  const s = open.select;
  const index = Number(item.dataset["index"]);
  if (s.selectedIndex === index) return true;
  s.selectedIndex = index;
  s.dispatchEvent(new Event("input", { bubbles: true }));
  s.dispatchEvent(new Event("change", { bubbles: true }));
  for (const it of open?.all ?? []) it.setAttribute("aria-selected", String(Number(it.dataset["index"]) === s.selectedIndex));
  return s.selectedIndex === index;
}

function highlight(i: number, dwell: boolean): void {
  if (!open) return;
  const n = open.items.length;
  if (!n) return;
  open.at = Math.max(0, Math.min(n - 1, i));
  open.items.forEach((it, k) => it.classList.toggle("is-active", k === open!.at));
  // (within the list only: scrollIntoView also scrolls the panel or page around it, and a scroll outside the list closes it)
  const it = open.items[open.at]!;
  const pop = open.pop;
  const head = open.search?.parentElement?.offsetHeight ?? 0; // (the search field stays at the top, over the rows)
  if (it.offsetTop - head < pop.scrollTop) pop.scrollTop = it.offsetTop - head;
  else if (it.offsetTop + it.offsetHeight > pop.scrollTop + pop.clientHeight) pop.scrollTop = it.offsetTop + it.offsetHeight - pop.clientHeight;
  clearTimeout(open.timer);
  // (a choice the keys rest on is taken after a moment, the list staying open: a font tried without closing anything)
  if (dwell) open.timer = window.setTimeout(() => apply(open?.at ?? -1), DWELL_MS);
}

export function closeCombobox(): void {
  if (!open) return;
  clearTimeout(open.timer);
  if (open.search && document.activeElement === open.search) open.select.focus({ preventScroll: true }); // (the keys go back to the field)
  open.pop.remove();
  open.select.setAttribute("aria-expanded", "false");
  open = null;
}

/** Draw the open list of this field again from its options (they changed: a font was added), keeping what was searched. */
export function refreshCombobox(select: HTMLSelectElement): void {
  if (open?.select !== select) return;
  const q = open.search?.value ?? "";
  const typing = document.activeElement === open.search;
  const scroll = open.pop.scrollTop;
  openFor(select, q);
  open!.pop.scrollTop = scroll;
  if (typing) open!.search?.focus({ preventScroll: true });
}

function openFor(select: HTMLSelectElement, query = ""): void {
  closeCombobox();
  const pop = document.createElement("div");
  pop.className = "pop-menu combo-pop"; // (the look of every menu, and what treats a press in a menu as inside it treats this one so too)
  pop.setAttribute("role", "listbox");
  pop.setAttribute("aria-label", select.getAttribute("aria-label") ?? select.title ?? "Choices");
  const all: HTMLElement[] = [];
  let search: HTMLInputElement | null = null;
  if (select.hasAttribute("data-search")) {
    const head = document.createElement("div");
    head.className = "layers-filter combo-search";
    search = document.createElement("input");
    search.type = "search";
    search.autocomplete = "off";
    search.spellcheck = false;
    search.placeholder = select.dataset["search"] || "Search";
    search.setAttribute("aria-label", search.placeholder);
    search.value = query;
    head.append(search);
    pop.append(head);
  }
  const row = (o: HTMLOptionElement, index: number): HTMLElement => {
    const it = document.createElement("div");
    it.setAttribute("role", "option");
    it.className = "combo-item";
    it.dataset["index"] = String(index);
    it.textContent = o.textContent;
    if (o.hasAttribute("data-font")) {
      // (a font: the words in its own letters, its name after them, its file on hover; found by its name or its file)
      const name = o.textContent ?? "";
      const sample = document.createElement("span");
      sample.className = "combo-sample";
      sample.textContent = select.dataset["sample"] || name;
      if (o.dataset["style"]) sample.style.cssText = o.dataset["style"];
      const h = document.createElement("span");
      h.className = "combo-hint";
      h.textContent = name;
      it.replaceChildren(sample, h);
      it.classList.add("has-hint");
      it.classList.add("is-font");
      pop.classList.add("is-fonts");
      it.dataset["find"] = `${name} ${o.dataset["title"] ?? ""}`;
    } else if (o.dataset["style"]) it.style.cssText = o.dataset["style"]; // (a font shown in its own letters)
    // (what the choice is, on hover: a font's file, a colour model's use)
    if (o.dataset["title"]) it.title = o.dataset["title"];
    if (o.dataset["hint"]) {
      const h = document.createElement("span");
      h.className = "combo-hint";
      h.textContent = o.dataset["hint"];
      it.append(h);
      it.classList.add("has-hint");
    }
    it.setAttribute("aria-selected", String(index === select.selectedIndex));
    if (o.disabled) it.setAttribute("aria-disabled", "true");
    all.push(it);
    return it;
  };
  let index = 0;
  for (const child of select.children) {
    if (child instanceof HTMLOptGroupElement) {
      if (!child.children.length) continue;
      const head = document.createElement("div");
      head.className = "combo-group";
      head.textContent = child.label;
      pop.append(head);
      for (const o of child.querySelectorAll("option")) {
        if (!o.hidden) pop.append(row(o, index));
        index++;
      }
    } else if (child instanceof HTMLOptionElement) {
      if (!child.hidden) pop.append(row(child, index)); // (an option the app hides is no choice: its place is kept, so the index stays the field's)
      index++;
    }
  }
  const none = document.createElement("div");
  none.className = "combo-group";
  none.textContent = "Nothing matches";
  none.hidden = true;
  pop.append(none);
  pop.style.minWidth = `${select.getBoundingClientRect().width}px`;
  // (inside a modal dialog the list belongs to it: what is outside a modal cannot be used)
  (select.closest("dialog") ?? document.body).append(pop);
  // shortcut: a group's heading stays when none of its choices match; hide it once a searched list has groups.
  const filter = (q: string): void => {
    if (!open) return;
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    for (const it of all) it.hidden = !words.every((w) => (it.dataset["find"] ?? it.textContent ?? "").toLowerCase().includes(w));
    open.items = all.filter((it) => !it.hidden && it.getAttribute("aria-disabled") !== "true");
    none.hidden = all.some((it) => !it.hidden);
    const now = open.items.findIndex((it) => Number(it.dataset["index"]) === select.selectedIndex);
    highlight(words.length ? 0 : Math.max(0, now), false);
  };
  open = { select, pop, all, items: [], at: 0, timer: 0, typed: "", typedAt: 0, search };
  select.setAttribute("aria-expanded", "true");
  filter(query);
  placeMenu(pop, select);
  highlight(open.at, false); // (in view now that the list has its size)
  search?.addEventListener("input", () => filter(search!.value)); // view-state: (what the list shows)
  if (search && !query) search.focus({ preventScroll: true });
  pop.addEventListener("pointermove", (e) => {
    const it = (e.target as HTMLElement).closest<HTMLElement>(".combo-item");
    const i = it && open ? open.items.indexOf(it) : -1;
    if (i >= 0 && i !== open?.at) highlight(i, false);
  });
}

let installed = false;
/** Make every dropdown of the page this list (once, at start: it works by events, for dropdowns made later too). */
export function installCombobox(): void {
  if (installed) return;
  installed = true;
  installSuggest(); // (text fields' suggestions, in the same list)
  // A press in the list is the list's alone, before anything else hears it: it lies outside the popover, menu or picker its field is in,
  // whose "a press outside closes me" would close it (choosing the colour picker's kind closed the picker).
  for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "touchstart", "touchend"]) {
    // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
    window.addEventListener(type, (e) => {
      if (!open || !open.pop.contains(e.target as Node)) return;
      e.stopPropagation();
      // (the field keeps the focus, and with it the keys; the search field takes it)
      if ((type === "pointerdown" || type === "mousedown") && e.target !== open.search) e.preventDefault();
      if (type !== "click") return;
      const it = (e.target as HTMLElement).closest<HTMLElement>(".combo-item");
      const i = it ? open.items.indexOf(it) : -1;
      if (i < 0) return;
      const keep = open.select.hasAttribute("data-keep-open");
      if (!apply(i) || !keep || !open) return closeCombobox();
      highlight(i, false);
      (open.search ?? open.select).focus({ preventScroll: true }); // (a choice may have moved the focus: the keys stay the list's)
    }, true);
  }
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  document.addEventListener("pointerdown", (e) => {
    const t = e.target as HTMLElement;
    if (open && !open.pop.contains(t) && t !== open.select) closeCombobox();
    if (e.button !== 0 || !usable(t)) return;
    e.preventDefault(); // (no list of the browser's own)
    t.focus({ preventScroll: true });
    if (open?.select === t) closeCombobox();
    else openFor(t);
  }, true);
  // (a press may still open the browser's list on a platform that does so on mousedown only)
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  document.addEventListener("mousedown", (e) => {
    if (e.button === 0 && usable(e.target)) e.preventDefault();
  }, true);
  // (before anything else hears them, and alone: Escape or Enter in the list is not also the popover's or the picker's around it)
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  window.addEventListener("keydown", (e) => {
    const inSearch = !!open?.search && e.target === open.search;
    const s = inSearch ? open!.select : e.target;
    if (!usable(s)) return;
    const k = e.key;
    // (the search field types its words: letters, a space, Home and End are its own)
    if (inSearch && (k.length === 1 || k === "Home" || k === "End" || k === "Backspace" || k === "Delete")) return;
    if (!open || open.select !== s) {
      if (k === "ArrowDown" || k === "ArrowUp" || k === " " || k === "Enter" || k === "F4") {
        e.preventDefault();
        e.stopImmediatePropagation();
        openFor(s);
      }
      return;
    }
    const step: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 };
    if (k in step) highlight(open.at + step[k]!, true);
    else if (k === "Home") highlight(0, true);
    else if (k === "End") highlight(open.items.length - 1, true);
    else if (k === "Enter" || k === " ") {
      apply(open.at);
      closeCombobox();
    } else if (k === "Escape") closeCombobox();
    else if (k === "Tab") {
      closeCombobox();
      return; // (Tab moves on as usual)
    } else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // typed letters: the first choice that starts with them
      const now = performance.now();
      open.typed = (now - open.typedAt < 700 ? open.typed : "") + k.toLowerCase();
      open.typedAt = now;
      const i = open.items.findIndex((it) => (it.dataset["find"] ?? it.textContent ?? "").toLowerCase().startsWith(open!.typed));
      if (i >= 0) highlight(i, true);
    } else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  window.addEventListener("resize", () => closeCombobox());
  document.addEventListener("scroll", (e) => {
    if (open && !open.pop.contains(e.target as Node)) closeCombobox();
  }, true);
}

/**
 * A text field with `data-suggest="<id of a datalist>"` (a folder setting: the library's folders) shows that list's values that have what is
 * typed, in the same list as every dropdown, under it while it is typed in: the arrows move through them, Enter or a click puts one in the
 * field (with its input and change events) and closes the list, Escape closes it, and anything else typed stays the field's own words. It is
 * not the browser's own list: a field with `list` would show that one too.
 */
let sug: { input: HTMLInputElement; pop: HTMLElement; items: HTMLElement[]; at: number } | null = null;

const suggesting = (t: EventTarget | null): t is HTMLInputElement => t instanceof HTMLInputElement && !!t.dataset["suggest"] && !t.disabled && !t.readOnly;

function closeSuggest(): void {
  sug?.pop.remove();
  sug?.input.setAttribute("aria-expanded", "false");
  sug = null;
}

function markSuggest(i: number): void {
  if (!sug) return;
  sug.at = Math.max(-1, Math.min(sug.items.length - 1, i));
  sug.items.forEach((it, k) => it.classList.toggle("is-active", k === sug!.at));
  sug.items[sug.at]?.scrollIntoView({ block: "nearest" });
}

function takeSuggest(i: number): void {
  const it = sug?.items[i];
  if (!sug || !it) return;
  const input = sug.input;
  closeSuggest();
  input.value = it.dataset["value"] ?? "";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function openSuggest(input: HTMLInputElement): void {
  const list = document.getElementById(input.dataset["suggest"]!);
  const typed = input.value.trim().toLowerCase();
  const values = list instanceof HTMLDataListElement ? [...list.options].map((o) => o.value).filter((v) => v.toLowerCase().includes(typed) && v.toLowerCase() !== typed) : [];
  if (!values.length) return closeSuggest();
  const pop = sug?.input === input ? sug.pop : document.createElement("div");
  pop.className = "pop-menu combo-pop";
  pop.setAttribute("role", "listbox");
  pop.setAttribute("aria-label", "Suggestions");
  const items = values.map((v) => {
    const it = document.createElement("div");
    it.setAttribute("role", "option");
    it.className = "combo-item";
    it.dataset["value"] = v;
    it.textContent = v;
    return it;
  });
  pop.replaceChildren(...items);
  pop.style.minWidth = `${input.getBoundingClientRect().width}px`;
  if (!pop.isConnected) (input.closest("dialog") ?? document.body).append(pop);
  sug = { input, pop, items, at: -1 };
  input.setAttribute("aria-expanded", "true");
  placeMenu(pop, input);
}

let suggestInstalled = false;
/** Text fields with `data-suggest` show their suggestions (once, by `installCombobox`: it works by events). */
function installSuggest(): void {
  if (suggestInstalled) return;
  suggestInstalled = true;
  // view-state: (what the list shows: a choice goes to the field, whose own change saves it)
  document.addEventListener("focusin", (e) => void (suggesting(e.target) && openSuggest(e.target)));
  // view-state: (the list follows the words typed; they are the field's own)
  document.addEventListener("input", (e) => void (suggesting(e.target) && openSuggest(e.target)));
  // view-state: (the list goes when the field is left)
  document.addEventListener("focusout", (e) => void (sug && e.target === sug.input && closeSuggest()));
  // view-state: (a press in the list keeps the focus in the field; the click chooses)
  window.addEventListener("pointerdown", (e) => {
    if (sug?.pop.contains(e.target as Node)) e.preventDefault(), e.stopPropagation();
  }, true);
  // view-state: (a chooser's own control: what it picks goes to the field, whose change saves it)
  window.addEventListener("click", (e) => {
    if (!sug?.pop.contains(e.target as Node)) return;
    e.stopPropagation();
    const it = (e.target as HTMLElement).closest<HTMLElement>(".combo-item");
    if (it) takeSuggest(sug.items.indexOf(it));
  }, true);
  // view-state: (the arrows, Enter and Escape are the list's while it is open; other keys type in the field)
  window.addEventListener("keydown", (e) => {
    if (!sug || e.target !== sug.input) return;
    if (e.key === "ArrowDown") markSuggest(sug.at + 1);
    else if (e.key === "ArrowUp") markSuggest(sug.at - 1);
    else if (e.key === "Enter" && sug.at >= 0) takeSuggest(sug.at);
    else if (e.key === "Escape") closeSuggest();
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  window.addEventListener("resize", () => closeSuggest());
}
