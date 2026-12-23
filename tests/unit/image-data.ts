/** The browser's ImageData, for tests that run without one (Node): just its size and pixels. */
export function withImageData(): void {
  const g = globalThis as unknown as { ImageData?: unknown };
  g.ImageData ??= class {
    data: Uint8ClampedArray;
    constructor(readonly width: number, readonly height: number) {
      this.data = new Uint8ClampedArray(width * height * 4);
    }
  };
}
