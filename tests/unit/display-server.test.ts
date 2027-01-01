import { describe, expect, it } from "vitest";
import { displayServer, restartWith, xSocket } from "../../desktop/display-server";

const X0 = "/tmp/.X11-unix/X0";
const facts = (over: { argv?: string[]; env?: Record<string, string>; platform?: string; sockets?: string[] } = {}) => ({
  argv: over.argv ?? ["/opt/canvast/canvast"],
  env: over.env ?? { WAYLAND_DISPLAY: "wayland-0", XDG_SESSION_TYPE: "wayland", DISPLAY: ":0" },
  platform: over.platform ?? "linux",
  exists: (p: string) => (over.sockets ?? [X0]).includes(p),
});

describe("the display server the desktop app starts on (Linux)", () => {
  it("a Wayland session with an X server: X11; with none, or no DISPLAY: Wayland as before", () => {
    expect(displayServer(facts())).toBe("x11");
    expect(displayServer(facts({ sockets: [] }))).toBeNull();
    expect(displayServer(facts({ env: { WAYLAND_DISPLAY: "wayland-0" } }))).toBeNull();
    // (only XDG_SESSION_TYPE, or only WAYLAND_DISPLAY, says Wayland)
    expect(displayServer(facts({ env: { XDG_SESSION_TYPE: "wayland", DISPLAY: ":0" } }))).toBe("x11");
    expect(displayServer(facts({ env: { WAYLAND_DISPLAY: "wayland-1", DISPLAY: ":1.0" }, sockets: ["/tmp/.X11-unix/X1"] }))).toBe("x11");
  });

  it("an X11 session, or another system: nothing to change", () => {
    expect(displayServer(facts({ env: { XDG_SESSION_TYPE: "x11", DISPLAY: ":0" } }))).toBeNull();
    for (const platform of ["win32", "darwin"]) expect(displayServer(facts({ platform })), platform).toBeNull();
  });

  it("told which to use: Wayland or X11 as told, never started again", () => {
    for (const a of ["--ozone-platform=wayland", "--ozone-platform=x11", "--ozone-platform-hint=auto"]) expect(displayServer(facts({ argv: ["canvast", a] })), a).toBeNull();
    expect(displayServer(facts({ env: { WAYLAND_DISPLAY: "w", DISPLAY: ":0", CANVAST_DISPLAY: "wayland" } }))).toBeNull();
    expect(displayServer(facts({ env: { WAYLAND_DISPLAY: "w", DISPLAY: ":0", CANVAST_DISPLAY: "Wayland" } }))).toBeNull();
  });

  it("a debugger or a test driving it: left as it is (a new start would lose it)", () => {
    for (const a of ["--remote-debugging-port=0", "--remote-debugging-pipe", "--inspect=0", "--inspect", "--inspect-brk=9229"]) expect(displayServer(facts({ argv: ["electron", "dist-desktop", a] })), a).toBeNull();
    expect(displayServer(facts({ argv: ["electron", "--inspector-off"] }))).toBe("x11");
  });

  it("DISPLAY: a local server by its socket, one over the network as given, anything else none", () => {
    expect(xSocket(":0")).toBe(X0);
    expect(xSocket(":1.0")).toBe("/tmp/.X11-unix/X1");
    expect(xSocket("unix:2")).toBe("/tmp/.X11-unix/X2");
    expect(xSocket("localhost:10.0")).toBe("");
    for (const d of [undefined, "", "wayland-0", ":x"]) expect(xSocket(d), String(d)).toBeNull();
  });

  it("started again with the same arguments and the choice; through the AppImage itself when there is one", () => {
    const argv = ["/tmp/.mount_canvaXY/canvast", "--workspace=/w", "picture.png"];
    expect(restartWith("x11", { argv, env: {}, exists: () => true }, argv[0]!)).toEqual({ execPath: argv[0], args: ["--workspace=/w", "picture.png", "--ozone-platform=x11"] });
    expect(restartWith("x11", { argv, env: { APPIMAGE: "/home/a/canvast.AppImage" }, exists: () => true }, argv[0]!).execPath).toBe("/home/a/canvast.AppImage");
    expect(restartWith("x11", { argv, env: { APPIMAGE: "/gone.AppImage" }, exists: () => false }, argv[0]!).execPath).toBe(argv[0]);
    // (a run from the source keeps the app's folder, its first argument)
    expect(restartWith("x11", { argv: ["electron", "dist-desktop"], env: {}, exists: () => true }, "electron").args).toEqual(["dist-desktop", "--ozone-platform=x11"]);
  });
});
