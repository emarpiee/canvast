/**
 * Integrations: other projects' apps that canvast carries inside it (PhotoCraft today). Each edition of the file says which it has
 * (`scripts/lib/editions.mjs`: the full edition every one, the lite edition none); the build writes the list into the app.
 * Everything an integration adds to the interface (a view's tab, a button, a menu row, a command, a Settings tab) asks `integrated(id)`,
 * so turning one off leaves nothing of it behind, and a new one is a row here, its id in the editions, and its parts asking this.
 */
declare const __CANVAST_INTEGRATIONS__: string;

export const INTEGRATIONS = {
  photocraft: { name: "PhotoCraft", what: "the photo editor of ArtCraft" },
} as const;

export type IntegrationId = keyof typeof INTEGRATIONS;

/** The integrations of this build (every one when the build did not say: a development run). */
const BUILT: readonly string[] = typeof __CANVAST_INTEGRATIONS__ === "string" ? __CANVAST_INTEGRATIONS__.split(",").filter(Boolean) : Object.keys(INTEGRATIONS);

/** Whether this build carries the integration `id`. */
export const integrated = (id: IntegrationId): boolean => BUILT.includes(id);

/** This build's edition: "lite" when it carries no integration. */
export const EDITION: "full" | "lite" = BUILT.length === 0 ? "lite" : "full";
