/**
 * Integrations: other projects' apps that canvast carries inside it (none today). The build says which it carries (`INTEGRATIONS` in
 * `scripts/build.mjs`) and writes the list into the app.
 * Everything an integration adds to the interface (a view's tab, a button, a menu row, a command, a Settings tab) asks `integrated(id)`,
 * so turning one off leaves nothing of it behind, and a new one is a row here, its id in the build, and its parts asking this.
 */
declare const __CANVAST_INTEGRATIONS__: string;

export const INTEGRATIONS: Readonly<Record<string, { name: string; what: string }>> = {};

export type IntegrationId = string;

/** The integrations of this build (every one when the build did not say: a development run). */
const BUILT: readonly string[] = typeof __CANVAST_INTEGRATIONS__ === "string" ? __CANVAST_INTEGRATIONS__.split(",").filter(Boolean) : Object.keys(INTEGRATIONS);

/** Whether this build carries the integration `id`. */
export const integrated = (id: IntegrationId): boolean => BUILT.includes(id);

