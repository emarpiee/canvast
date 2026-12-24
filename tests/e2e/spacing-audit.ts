// The spacing audit's measure, run in the page (harness `spacingProblems`; kept apart so it can be run on its own page too).
/**
 * Room to breathe: what is shown has room between, inside and around it, by the Density's own spacing (`--s-2` at least, a dialog's edge
 * `--s-6`), measured as drawn:
 *   between  two fields (sliders too), a field and its label or a button, two text buttons of one row, or two rows of a tick box or
 *            a radio (its box and its words), less than --s-2 apart
 *   inside   a field's or a text button's room between its edge and its words (padding) less than --s-2
 *   around   a dialog's room between a dialog's edge and what is drawn in it less than --s-6
 * Choices side by side (`.seg`, tabs) are measured too: the one chosen never touches the next. Not measured: the canvas, a frame
 * (PhotoCraft), a note's own page, the developer panel, and a group joined on purpose (`[data-joined]`). Each problem names both parts as a
 * person finds them (testid, name or class) and how far apart they are.
 */
export const spacingAudit = (where: string): string[] => {
    const out: string[] = [];
    const px = (v: string): number => {
      const probe = document.createElement("div");
      probe.style.width = v;
      document.body.appendChild(probe);
      const w = probe.getBoundingClientRect().width;
      probe.remove();
      return w;
    };
    const min = px("var(--s-2)");
    const edge = px("var(--s-6)");
    const skip = (el: Element): boolean => !!el.closest("canvas, iframe, .cm-content, [hidden], [inert], [data-spacing-ok], [data-joined], .hud-dev");
    const shown = (el: Element): boolean => {
      if (skip(el)) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) return false;
      const cs = getComputedStyle(el);
      return cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
    };
    const name = (el: Element): string => {
      const a = (k: string): string | null => el.getAttribute(k);
      const t = el.textContent?.trim().replace(/\s+/g, " ").slice(0, 24);
      return `${el.tagName.toLowerCase()}${a("data-testid") ? `[${a("data-testid")}]` : ""}${el.classList.length ? `.${[...el.classList].slice(0, 2).join(".")}` : ""}${a("aria-label") ? ` "${a("aria-label")!.slice(0, 30)}"` : t ? ` "${t}"` : ""}`;
    };
    const FIELD = "input:not([type=checkbox]):not([type=radio]):not([type=color]):not([type=file]):not([type=hidden]), textarea, select";
    // (a tick box or a radio with its words: the label holding both is one part)
    const ticks = [...document.querySelectorAll("label")].filter((l) => l.querySelector(":scope > input[type=checkbox], :scope > input[type=radio]") && shown(l) && !l.querySelector(FIELD));
    const fields = [...[...document.querySelectorAll(FIELD)].filter(shown), ...ticks];
    // (a text button: one with words of its own, not an icon alone)
    // (a text button: words of its own shown, not an icon alone, and not a picture's card)
    const textButtons: Element[] = [...document.querySelectorAll("button")].filter((b) => shown(b) && b.innerText.trim().length > 1 && !b.querySelector("img, canvas, video") && !b.closest("[role=menu], .pop-menu, [role=listbox]"));
    // (a field's name: the words of a label beside it)
    const labels = [...document.querySelectorAll("label > span, .dlg-label, .set-label, legend")].filter((l) => shown(l) && (l as HTMLElement).innerText.trim() && !l.querySelector(FIELD));
    // (the panel, dialog or popover a part is drawn in)
    const surface = (el: Element): Element | null => el.closest("dialog, .pt-panel, .pt-float, .pop-menu, .vchip-pop, .colour-pop, [role=dialog], [role=toolbar]");
    const parts = [...new Set([...fields, ...textButtons, ...labels])];
    const box = new Map(parts.map((e) => [e, e.getBoundingClientRect()]));
    const seen = new Set<string>();
    for (const a of fields.concat(textButtons)) {
      const ra = box.get(a)!;
      for (const b of parts) {
        if (a === b || a.contains(b) || b.contains(a)) continue;
        if (textButtons.includes(a) && textButtons.includes(b) && a.parentElement !== b.parentElement) continue; // (buttons: only those of one row)
        if (surface(a) !== surface(b)) continue; // (two panels side by side: each keeps its own room, measured inside it)
        const rb = box.get(b)!;
        const xOver = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const yOver = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        const gap = xOver > 1 ? Math.max(rb.top - ra.bottom, ra.top - rb.bottom) : yOver > 1 ? Math.max(rb.left - ra.right, ra.left - rb.right) : Infinity;
        if (gap < -0.5 || gap >= min - 0.5) continue; // (one inside the other, as a button in a field's end, is not two parts side by side)
        const key = [name(a), name(b)].sort().join(" | ");
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(`${where}: between ${name(a)} and ${name(b)}: ${Math.round(gap * 10) / 10} px, needs ${Math.round(min * 10) / 10}`);
      }
    }
    for (const el of fields.concat(textButtons)) {
      if (el.tagName === "SELECT" || el.tagName === "LABEL" || (el as HTMLInputElement).type === "range") continue; // (no words of its own to keep from its edge) // (the list's arrow and its words are the browser's: the app's own list is ui/combobox.ts)
      const cs = getComputedStyle(el);
      const pad = Math.min(parseFloat(cs.paddingLeft), parseFloat(cs.paddingRight));
      if (pad < min - 0.5) out.push(`${where}: inside ${name(el)}: ${Math.round(pad * 10) / 10} px from its edge to its words, needs ${Math.round(min * 10) / 10}`);
    }
    // around: from a dialog's edge to what is drawn in it (its own padding or its sections'), at the sides, and at the top and bottom
    // unless it scrolls (then what is cut at its edge is meant to be)
    for (const d of document.querySelectorAll<HTMLElement>("dialog[open]")) {
      const inner = [...d.querySelectorAll<HTMLElement>(`${FIELD}, button, h1, h2, h3, p, label, legend, img, ul, table`)].filter((e) => shown(e) && (/^(INPUT|SELECT|TEXTAREA|BUTTON|IMG)$/.test(e.tagName) || e.innerText.trim() !== "")); // (an empty line shows nothing)
      if (!inner.length) continue;
      const r = d.getBoundingClientRect();
      const cs = getComputedStyle(d);
      const b = (k: string): number => parseFloat(cs.getPropertyValue(`border-${k}-width`)) || 0;
      const boxes = inner.map((e) => e.getBoundingClientRect());
      const scrolls = d.scrollHeight > d.clientHeight + 1;
      const room = [Math.min(...boxes.map((x) => x.left)) - r.left - b("left"), r.right - b("right") - Math.max(...boxes.map((x) => x.right)), ...(scrolls ? [] : [Math.min(...boxes.map((x) => x.top)) - r.top - b("top"), r.bottom - b("bottom") - Math.max(...boxes.map((x) => x.bottom))])];
      const pad = Math.min(...room);
      if (pad < edge - 0.5) out.push(`${where}: around ${name(d)}: ${Math.round(pad * 10) / 10} px from its edge, needs ${Math.round(edge * 10) / 10}`);
    }
    return out;
  };
