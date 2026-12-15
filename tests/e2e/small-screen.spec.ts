import type { Page } from "@playwright/test";
import { expect, test, command } from "./harness";

/**
 * The app on a phone's screen (390 × 844): every view is usable. In each place a person can go (the canvas, the Library and an item
 * open in it, the Notes view's four pages, Settings), nothing they can press is cut off at the window's edge or by a panel, covered by
 * another part, or so wide that the page scrolls sideways. A list that scrolls on purpose (a row of chips, a kanban's columns) is fine.
 */

const PHONE = { width: 390, height: 844 };

/** What is wrong here at this size: one line each, named so the part is found. */
const problems = (p: Page, where: string): Promise<string[]> =>
  p.evaluate((where) => {
    const W = innerWidth, H = innerHeight, out = new Set<string>();
    const name = (e: Element): string => (e.getAttribute("aria-label") || e.getAttribute("title") || e.textContent || e.getAttribute("data-testid") || e.className.toString()).replace(/\s+/g, " ").trim().slice(0, 40);
    if (document.documentElement.scrollWidth > W + 1) out.add(`${where}: the page scrolls sideways (${document.documentElement.scrollWidth}px wide)`);
    const scrolls = (x: Element, axis: "x" | "y"): boolean => {
      const o = getComputedStyle(x)[axis === "x" ? "overflowX" : "overflowY"];
      return (o === "auto" || o === "scroll") && (axis === "x" ? x.scrollWidth > x.clientWidth : x.scrollHeight > x.clientHeight);
    };
    for (const e of document.querySelectorAll<HTMLElement>("button, input:not([type=hidden]), select, textarea, [role=tab], a[href]")) {
      const r = e.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || getComputedStyle(e).visibility === "hidden" || e.closest("[hidden], [inert], .is-closed")) continue;
      // (inside a list that scrolls, out of sight is where it is meant to be)
      let inScroller = false;
      let cut = "";
      for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
        if (scrolls(a, "x") || scrolls(a, "y")) {
          inScroller = true;
          break;
        }
        const st = getComputedStyle(a);
        if (st.overflowX !== "visible" || st.overflowY !== "visible") {
          const ar = a.getBoundingClientRect();
          if (r.right > ar.right + 1 || r.left < ar.left - 1) cut = `cut off by ${a.className.toString().split(" ")[0] || a.tagName.toLowerCase()}`;
        }
      }
      if (inScroller) continue;
      if (r.right > W + 1 || r.left < -1) out.add(`${where}: “${name(e)}” goes past the window's edge`);
      else if (r.bottom > H + 1) out.add(`${where}: “${name(e)}” is below the window, where nothing scrolls to it`);
      else if (cut) out.add(`${where}: “${name(e)}” is ${cut}`);
      else {
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        // (a notice goes by itself, and the sidebar opened over a page on a phone covers that page on purpose, until it is closed)
        const over = hit?.closest("#notices, .pl-view.is-side-open .pl-side");
        if (hit && hit !== e && !e.contains(hit) && !hit.contains(e) && !hit.closest("label")?.contains(e) && !(over && !over.contains(e))) out.add(`${where}: “${name(e)}” is covered by ${hit.className.toString().split(" ")[0] || hit.tagName.toLowerCase()}`);
      }
    }
    return [...out];
  }, where);

test("on a phone's screen every view is usable: nothing to press is cut off, covered or off the side, and the page never scrolls sideways", async ({ app }) => {
  const p = app.page;
  await p.setViewportSize(PHONE);
  const found: string[] = [];
  const look = async (where: string): Promise<void> => {
    await p.waitForTimeout(300); // (layout and the bars settle after a view changes)
    found.push(...(await problems(p, where)));
  };
  await look("canvas");
  await command(p, "go.library");
  await p.getByTestId("assets-import-input").setInputFiles({ name: "plan.md", mimeType: "text/markdown", buffer: Buffer.from("---\ntags: [comic]\n---\n# Plan\n\n- [ ] Ink page 4\n") });
  await expect(p.locator('[data-testid="asset-card"][data-name="plan.md"]')).toHaveCount(1);
  await look("library");
  await p.locator('[data-testid="asset-card"][data-name="plan.md"]').dblclick();
  await expect(p.locator('.me[data-testid="note-editor"]')).toBeVisible();
  await look("library viewer");
  await command(p, "go.notes", { tab: "notes" });
  await look("notes view: notes");
  await p.locator(".pl-side-btn").click();
  await look("notes view: sidebar");
  await p.locator(".pl-side-btn").click();
  await p.locator(".pl-note").first().click();
  await look("notes view: a note open");
  // (the list is one press away from the open note, which stays open; a note picked there shows it again)
  await p.locator(".pl-list-btn").click();
  await expect(p.locator(".pl-note").first()).toBeVisible();
  await look("notes view: back to the list");
  await p.locator(".pl-note").first().click();
  await expect(p.locator(".pl-list-btn")).toBeVisible();
  await expect(p.locator(".pl-note").first()).toBeHidden();
  for (const tab of ["tasks", "boards", "calendar"]) {
    await command(p, "go.notes", { tab });
    await look(`notes view: ${tab}`);
  }
  await p.getByTestId("view-settings").click();
  for (const tab of await p.getByRole("tablist", { name: "Settings" }).getByRole("tab").all()) {
    await tab.click();
    await look(`settings: ${(await tab.textContent())?.trim()}`);
  }
  expect(found, "what is not usable on a phone").toEqual([]);
});
