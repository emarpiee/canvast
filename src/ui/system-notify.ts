import { desktopBridge } from "../storage/desktop-bridge";

/**
 * The system's notification: the desktop app's own, else the browser's once allowed. `stay`: the app waits for the person, so it stays
 * until it is seen to, and the app's window asks for attention (the desktop app).
 */
export async function systemNotify(title: string, body: string, stay = false): Promise<void> {
  const bridge = desktopBridge();
  if (bridge?.notify) return void (await bridge.notify(title, body, stay).catch(() => false));
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    const n = new Notification(title, { body, tag: title, requireInteraction: stay });
    // view-state: (a click on the notification only brings the window forward)
    n.onclick = () => window.focus();
  } catch {
    // (a browser that only shows them from a service worker: the app's own card or dialog is enough)
  }
}
