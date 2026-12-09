/** A canvas to draw on apart: the page's, or an offscreen one where there is no page (the picture drawn off the page, scene-worker.ts). */
export const newCanvas = (): HTMLCanvasElement =>
  typeof document !== "undefined" ? document.createElement("canvas") : (new OffscreenCanvas(1, 1) as unknown as HTMLCanvasElement);
