/**
 * Which display server the desktop app draws through on Linux: X11 when it can, Wayland when there is no X server.
 *
 * Under a Wayland session Electron talks to Wayland itself, where a drawing tablet's pen has a cursor of its own and Chromium does not
 * put the page's own cursor pictures on it: over the painting the pen showed the system's arrow, without the brush outline or the quick
 * pick's pipette. Through X11 (XWayland under a Wayland session) the pen and the mouse share one cursor, the page's. Chromium chooses its
 * display server before the app's own code runs, so a choice made here is a new start of the app with `--ozone-platform=x11`.
 *
 * Nothing changes when the app was told which to use (`--ozone-platform=…`, `--ozone-platform-hint=…`, or `CANVAST_DISPLAY=wayland`
 * or `x11`), when the session is not Wayland (X11 is chosen already), when there is no X server to reach (Wayland, as before), or when a
 * debugger or a test drives it (a new start would lose it).
 */

/** What the choice reads: the process's arguments, its environment, the platform, and whether a path exists. */
export interface DisplayFacts {
  argv: readonly string[];
  env: Readonly<Record<string, string | undefined>>;
  platform: string;
  exists: (path: string) => boolean;
}

/** The local X server's socket for a `DISPLAY` (`:0`, `:1.0`, `unix:0`), or `""` for one reached over the network (`host:10.0`), or
 *  null when `DISPLAY` names none. */
export function xSocket(display: string | undefined): string | null {
  const m = /^(unix)?:(\d+)(\.\d+)?$/.exec(display ?? "");
  if (m) return `/tmp/.X11-unix/X${m[2]}`;
  return /^[^:\s]+:\d+(\.\d+)?$/.test(display ?? "") ? "" : null;
}

/** `x11` when the app should start again through X11; null when it goes on as it is. */
export function displayServer(f: DisplayFacts): "x11" | null {
  if (f.platform !== "linux") return null;
  const has = (name: string): boolean => f.argv.some((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (has("ozone-platform") || has("ozone-platform-hint")) return null;
  // (a debugger or a test holds this process: started again, it would lose it)
  if (has("remote-debugging-port") || has("remote-debugging-pipe") || f.argv.some((a) => /^--inspect(-brk)?(=|$)/.test(a))) return null;
  const asked = (f.env["CANVAST_DISPLAY"] ?? "").toLowerCase();
  if (asked === "wayland") return null;
  const wayland = !!f.env["WAYLAND_DISPLAY"] || f.env["XDG_SESSION_TYPE"] === "wayland";
  if (!wayland && asked !== "x11") return null;
  const socket = xSocket(f.env["DISPLAY"]);
  if (socket === null || (socket !== "" && !f.exists(socket))) return null;
  return "x11";
}

/** The new start: the same arguments with the choice added, through the AppImage itself when the app runs from one (its files are
 *  gone once this process ends). */
export function restartWith(choice: "x11", f: Pick<DisplayFacts, "argv" | "env" | "exists">, execPath: string): { execPath: string; args: string[] } {
  const appImage = f.env["APPIMAGE"];
  return { execPath: appImage && f.exists(appImage) ? appImage : execPath, args: [...f.argv.slice(1), `--ozone-platform=${choice}`] };
}
