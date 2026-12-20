/**
 * canvast's own packages that a developer can switch off in the code, for maintenance or while one has a problem: set its line to
 * `false` and build. The app then runs without it, as if it had never been there: no tab, view, panel, command or Settings page of it,
 * and its code is never loaded. Its files stay in the library. There is no switch for the person using the app.
 * A package's parts ask `packageOn(id)`; a new package is a line here and its parts asking it (ADR 0211).
 */
export const PACKAGES = {
  /** The painting tool: src/painting/, its host src/ui/painting-host.ts. */
  painting: true,
} as const;

export type PackageId = keyof typeof PACKAGES;

/**
 * Whether the package `id` is on: its line above. For the tests only, an address with `#debug` and `no-<id>` (`#debug-no-painting`)
 * runs the app once without it, to check that the rest works without it.
 */
export const packageOn = (id: PackageId): boolean =>
  PACKAGES[id] && !(typeof location !== "undefined" && location.hash.includes("debug") && location.hash.includes(`no-${id}`));
