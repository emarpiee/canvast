// The selectable-text audit's measure, run in the page (harness `selectableProblems`, at the end of every test and by tests/e2e/selectable.spec.ts;
// kept apart so it is one function the page can be given). ADR 0214: the interface's words are not text to select.
/**
 * Every part shown whose words could be selected by a drag, a double click or Select all although it is not a text field, an editor or a place
 * of SELECTABLE (src/ui/selectable.ts): an element with words of its own (a text node that is not blank) whose user-select, as the browser
 * computes it, is not `none`, and a tick box, radio, slider or button of the page's own (an <input> that takes no words) that is not `none`
 * either (a drag from it selects the words beside it). Open shadow roots are looked in too. The canvas, pictures and what is hidden are not.
 * Each problem names the part as a person finds it (testid, class, its words) and the surface it is on (a dialog, a menu, a panel).
 */
export const selectableAudit = ({ where, selectable }: { where: string; selectable: string }): string[] => {
  const out: string[] = [];
  const seen = new Set<string>();
  const inPlace = (el: Element): boolean => {
    // (closest across shadow roots: a part inside a host that is one of the places)
    for (let e: Element | null = el; e; e = e.parentElement ?? ((e.getRootNode() as ShadowRoot).host ?? null)) if (e.matches(selectable)) return true;
    return false;
  };
  const shown = (el: Element): boolean => {
    if (el.closest("canvas, svg, img, video, script, style, template, [hidden], [inert], .hud-dev")) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none";
  };
  const value = (el: Element): string => {
    const cs = getComputedStyle(el) as CSSStyleDeclaration & { webkitUserSelect?: string };
    return cs.userSelect || cs.webkitUserSelect || "";
  };
  const name = (el: Element): string => {
    const a = (k: string): string | null => el.getAttribute(k);
    const words = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? "").join(" ").trim().replace(/\s+/g, " ").slice(0, 30);
    const box = el.closest("dialog, [role=dialog], [role=menu], .pop-menu, .pt-panel, .pt-float, .vchip-pop, .colour-pop, [role=toolbar], [data-testid]");
    const on = box && box !== el ? ` on ${box.tagName.toLowerCase()}${box.getAttribute("data-testid") ? `[${box.getAttribute("data-testid")}]` : box.classList.length ? `.${[...box.classList].slice(0, 2).join(".")}` : ""}` : "";
    return `${el.tagName.toLowerCase()}${a("data-testid") ? `[${a("data-testid")}]` : ""}${el.classList.length ? `.${[...el.classList].slice(0, 2).join(".")}` : ""}${a("type") ? `[type=${a("type")}]` : ""}${words ? ` "${words}"` : a("aria-label") ? ` "${a("aria-label")!.slice(0, 30)}"` : ""}${on}`;
  };
  const look = (root: Document | ShadowRoot): void => {
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) look(el.shadowRoot);
      const ownWords = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim());
      const wordless = el instanceof HTMLInputElement && !el.matches(selectable);
      if (!ownWords && !wordless) continue;
      if (inPlace(el) || !shown(el)) continue;
      const v = value(el);
      if (v === "none") continue;
      const p = `${where}: ${name(el)} can be selected (user-select: ${v || "auto"})`;
      if (!seen.has(p)) seen.add(p), out.push(p);
      if (out.length >= 40) return;
    }
  };
  look(document);
  return out;
};
