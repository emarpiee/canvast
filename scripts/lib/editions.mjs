// The editions of the single file: which integrations (other projects' apps inside canvast, src/integrations/) each carries.
// An integration is added to an edition by its id here and in src/integrations/index.ts; nothing else decides it.
export const EDITIONS = {
  /** canvast with every integration. */
  full: { file: "canvast.html", integrations: ["photocraft"] },
  /** canvast without integrations: the same app, a much smaller file. */
  lite: { file: "canvast-lite.html", integrations: [] },
};

/** The edition named by `--edition <name>` in `argv` (full when none). */
export function editionOf(argv) {
  const i = argv.indexOf("--edition");
  const name = i < 0 ? "full" : argv[i + 1];
  const e = EDITIONS[name];
  if (!e) throw new Error(`no edition "${name}" (there are: ${Object.keys(EDITIONS).join(", ")})`);
  return { name, ...e };
}
