import { makeModal, showModal } from "./modal";
import { logoSvg } from "./brand";
import { secretFieldHtml, wireSecretFields } from "./confirm";
import { desktopBridge } from "../storage/desktop-bridge";
import { ICONS } from "./icons";
import { pressCommand } from "../commands/registry";

/**
 * The screen in front of a workspace that has a password: nothing is read or drawn until the right one is typed. It cannot be closed (Escape does
 * nothing). A gate, not encryption.
 */
export function openLockScreen(check: (typed: string) => Promise<boolean>): Promise<void> {
  const dlg = makeModal({
    className: "confirm lock-screen",
    testid: "lock-screen",
    locked: true,
    titleId: "lock-title",
    html: `
    <div class="lock-brand"><span class="lock-logo">${logoSvg()}</span><span class="lock-name">canvast</span></div>
    <h2 id="lock-title">This workspace is locked</h2>
    <p class="lock-text">Enter the password to open it.</p>
    ${secretFieldHtml(`data-testid="lock-input" aria-labelledby="lock-title" autocomplete="current-password" spellcheck="false"`)}
    <p class="lock-error" data-lock-error role="alert" hidden>That is not the password.</p>
    <div class="confirm-actions"><button type="button" class="is-primary" data-testid="lock-ok">Open</button></div>
    ${desktopBridge() ? `<div class="lock-other"><button type="button" class="assets-btn" data-go="open" data-testid="lock-open-folder">${ICONS.folderOpen}<span>Open another folder…</span></button><button type="button" class="assets-btn" data-go="new" data-testid="lock-new-workspace">${ICONS.folderRoot}<span>New workspace…</span></button></div>` : ""}`,
  });
  const input = dlg.querySelector<HTMLInputElement>(".prompt-input")!;
  const error = dlg.querySelector<HTMLElement>("[data-lock-error]")!;
  const openButton = dlg.querySelector<HTMLButtonElement>("[data-testid=lock-ok]")!;
  wireSecretFields(dlg);
  // (the desktop app: another workspace, as the workspace switcher goes there; this one stays locked)
  dlg.querySelector(".lock-other")?.addEventListener("click", (e) => {
    const to = (e.target as HTMLElement).closest<HTMLElement>("[data-go]")?.dataset["go"];
    if (to) pressCommand("workspace.open", { path: to });
  });
  return new Promise((resolve) => {
    let busy = false;
    const submit = async (): Promise<void> => {
      if (busy) return;
      busy = true;
      openButton.disabled = true;
      openButton.textContent = "Checking…";
      error.hidden = true;
      const ok = await check(input.value).catch(() => false);
      busy = false;
      openButton.disabled = false;
      openButton.textContent = "Open";
      if (ok) {
        dlg.close();
        dlg.remove();
        resolve();
        return;
      }
      error.hidden = false;
      input.value = "";
      input.focus();
    };
    // view-state: (the gate's own Open: the password goes to what opened it; it is the person's alone, never a command's option)
    openButton.addEventListener("click", () => void submit());
    // view-state: (the gate's own Enter, as its Open)
    input.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      void submit();
    });
    showModal(dlg);
    input.focus();
  });
}
