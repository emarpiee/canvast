// canvast's painting tool: a package that imports nothing of the app (scripts/check-painting.mjs). The app's link is src/ui/painting-host.ts.
export { PAINTING_ACTIONS, ACTION_IDS } from "./actions";
export type { ActionKind, ActionOption, ActionSpec, PaintingAction } from "./actions";
export { createPainting, PANELS } from "./app";
export { keyList } from "./keys";
export type { PaintKey } from "./keys";
export type { PaintingApp, PaintingHost, PanelId, Tool } from "./app";
export { Painting, BLEND_MODES, MAX_SIDE } from "./engine";
export { STARTER_BRUSHES, addBrushes, extraBrushes, makeBrush } from "./brushes";
export { pngWithText, presetXml } from "./preset";
export { RESOURCE_KINDS, resourceKindOf, indexResources, indexedPresets, indexedGradients, loadIndexedBrush, emptyIndex } from "./brush-file";
export type { BundleReader, ResourceFile, ResourceIndex, ResourceSource } from "./brush-file";
export type { Brush } from "./brushes";
export { oraParts, fromOra } from "./file";
export type { Part } from "./file";
export { ORA_MIME } from "./ora";
export type { PaintMenuRow } from "./layers-panel";
export { Dock, AREAS } from "./dock";
export type { Area, DockPanel, Layout } from "./dock";
