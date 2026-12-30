/**
 * The original's colour pop-ups at the pointer: the MyPaint shade selector, the minimal shade selector and the colour history, each a
 * small window centred on the pointer (280 px wide, as the original's), gone once the pointer leaves it. A press on a colour takes it as
 * the paint colour (the right button: the second colour), as the original's selectors do.
 *
 * The two shade selectors draw as the original's (ported from it): the MyPaint one around the colour in HSV, its stripes of value and
 * saturation, its circle of hue, its background of hue and darkness; the minimal one as one row of ten patches round the colour's hue.
 */

/** The original's pop-up size, px. */
export const POPUP_SIZE = 280;

type Hsv = [number, number, number];
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
/** int, as the original's C++ ints keep them (cut toward zero). */
const int = (v: number): number => Math.trunc(v);

export function hexToHsv(hex: string): Hsv {
  const n = parseInt(hex.slice(1), 16), r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, max ? d / max : 0, max];
}
export function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const i = Math.floor(h * 6) % 6, f = h * 6 - Math.floor(h * 6), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const [r, g, b] = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][(i + 6) % 6]!;
  return [Math.round(r! * 255), Math.round(g! * 255), Math.round(b! * 255)];
}
export const rgbHex = (r: number, g: number, b: number): string => `#${[r, g, b].map((c) => clamp(Math.round(c), 0, 255).toString(16).padStart(2, "0")).join("")}`;

const sqr = (x: number): number => x * x;
const sqr2 = (x: number): number => (x * x) / 2 + x / 2;
const signedSqr = (x: number): number => x * x * (x > 0 ? 1 : -1);

/**
 * The MyPaint shade selector's colour at (x, y) of a `size` px square, round the colour (h, s, v), as the original's (ported from MyPaint):
 * its stripes give value (across) and saturation (down), its diagonals both, the circle the hue, the rest hue and darkness.
 */
export function myPaintShadeAt(x: number, y: number, size: number, [ch, cs, cv]: Hsv): [number, number, number] {
  const sizeHD = size, sRadius = sizeHD / 2.6;
  const vFactor = 0.6, sFactor = 0.6, vFactor2 = 0.013, sFactor2 = 0.013;
  const stripe = int((15 * sizeHD) / 255);
  let h = 0, s = 0, v = 0;
  let dx = int(x - size / 2), dy = int(y - size / 2);
  const diag = int((Math.SQRT2 * sizeHD) / 2);
  const dxs = dx > 0 ? dx - stripe : dx + stripe, dys = dy > 0 ? dy - stripe : dy + stripe;
  const r = Math.sqrt(sqr(dxs) + sqr(dys));
  if (Math.min(Math.abs(dx), Math.abs(dy)) < stripe) {
    // (the horizontal and vertical stripes: value across, saturation down, but not both at once)
    const horizontal = Math.abs(dx) > Math.abs(dy);
    dx = int((dx / sizeHD) * 255);
    dy = int((dy / sizeHD) * 255);
    v = dx * vFactor + signedSqr(dx) * vFactor2;
    s = -(dy * sFactor + signedSqr(dy) * sFactor2);
    if (horizontal) s = 0;
    else v = 0;
  } else if (Math.min(Math.abs(dx - dy), Math.abs(dx + dy)) < stripe) {
    dx = int((dx / sizeHD) * 255);
    dy = int((dy / sizeHD) * 255);
    v = dx * vFactor + signedSqr(dx) * vFactor2;
    s = -(dy * sFactor + signedSqr(dy) * sFactor2);
  } else if (r < sRadius + 1) {
    // (the circle: the hue, the saturation round it)
    h = dx > 0 ? 90 * sqr2(r / sRadius) : 360 - 90 * sqr2(r / sRadius);
    s = 256 * (Math.atan2(Math.abs(dxs), dys) / Math.PI) - 128;
    if (r > sRadius) {
      // (its outer pixel: the circle's colour over the background's, by how much of the pixel it covers, as the original's border)
      const aa = 1 - (r - Math.floor(r)), inner = shade(h, s, v);
      h = 180 + (180 * Math.atan2(dys, -dxs)) / Math.PI;
      v = (255 * (r - sRadius)) / (diag - sRadius) - 128;
      const back = shade(h, 0, v);
      return [0, 1, 2].map((k) => Math.round(inner[k]! * aa + back[k]! * (1 - aa))) as [number, number, number];
    }
  } else {
    // (the background: hue and darkness)
    h = 180 + (180 * Math.atan2(dys, -dxs)) / Math.PI;
    v = (255 * (r - sRadius)) / (diag - sRadius) - 128;
  }
  return shade(h, s, v);
  function shade(hh: number, ss: number, vv: number): [number, number, number] {
    let fh = ch + hh / 360;
    fh -= Math.floor(fh);
    return hsvToRgb(fh, clamp(cs + ss / 255, 0, 1), clamp(cv + vv / 255, 0.01, 1));
  }
}

/** The minimal shade selector's patches (one row, as the original's default: ten patches, the hue a fifth round either way). */
export function minimalShades([bh, bs, bv]: Hsv, patches = 10, hueDelta = 0.2, satDelta = 0, valDelta = 0): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  const hStep = hueDelta / patches, sStep = satDelta / patches, vStep = valDelta / patches;
  for (let i = -int(patches / 2); i <= int(patches / 2); i++) {
    if (i === 0 && patches % 2 === 0) continue;
    let h = bh + i * hStep;
    while (h < 0) h += 1;
    while (h > 1) h -= 1;
    out.push(hsvToRgb(h, clamp(bs + i * sStep, 0, 1), clamp(bv + i * vStep, 0, 1)));
  }
  return out;
}

export type ColourPopupKind = "mypaint" | "minimal" | "history";

/**
 * A colour pop-up centred at (x, y) (client px) inside `root`: `pick` is told the colour pressed and whether it was the right button
 * (the second colour). It goes once the pointer has been in it and leaves, or on Escape or a press outside.
 */
export function openColourPopup(root: HTMLElement, kind: ColourPopupKind, x: number, y: number, colour: string, recent: readonly string[], pick: (hex: string, second: boolean) => void): HTMLElement {
  root.querySelector(".pt-colour-pop")?.remove();
  const el = document.createElement("div");
  el.className = "pt-colour-pop";
  el.dataset["testid"] = `painting-colour-pop-${kind}`;
  el.dataset["kind"] = kind;
  const size = POPUP_SIZE;
  const hsv = hexToHsv(colour);
  let body: HTMLElement;
  if (kind === "history") {
    body = document.createElement("div");
    body.className = "pt-colour-pop-cells";
    for (const c of recent.length ? recent : [colour]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "pt-colour-pop-cell";
      b.style.setProperty("--pt-swatch", c);
      b.dataset["hex"] = c;
      b.title = c;
      b.setAttribute("aria-label", c);
      body.append(b);
    }
  } else {
    const cv = document.createElement("canvas");
    const dpr = window.devicePixelRatio || 1;
    const w = size, h = kind === "mypaint" ? size : 20;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    cv.style.width = `${w}px`;
    cv.style.height = `${h}px`;
    const g = cv.getContext("2d")!;
    const img = g.createImageData(cv.width, cv.height);
    if (kind === "mypaint") {
      const s = cv.width;
      for (let j = 0; j < cv.height; j++)
        for (let i = 0; i < cv.width; i++) {
          const [r, gg, b] = myPaintShadeAt(i, j, s, hsv), o = (j * cv.width + i) * 4;
          img.data[o] = r;
          img.data[o + 1] = gg;
          img.data[o + 2] = b;
          img.data[o + 3] = 255;
        }
      g.putImageData(img, 0, 0);
    } else {
      // (patches 3 px apart, as the original's)
      const shades = minimalShades(hsv), gap = 3 * dpr, pw = Math.round((cv.width - gap * shades.length) / shades.length);
      shades.forEach(([r, gg, b], k) => {
        g.fillStyle = rgbHex(r, gg, b);
        g.fillRect(k * (pw + gap), 0, pw, cv.height);
      });
    }
    cv.className = "pt-colour-pop-canvas";
    body = cv;
  }
  el.append(body);
  root.append(el);
  const rr = root.getBoundingClientRect(), r = el.getBoundingClientRect();
  el.style.left = `${clamp(x - rr.left - r.width / 2, 0, Math.max(0, rr.width - r.width))}px`;
  el.style.top = `${clamp(y - rr.top - r.height / 2, 0, Math.max(0, rr.height - r.height))}px`;
  let entered = false, timer = 0;
  const close = (): void => {
    el.remove();
    root.ownerDocument.removeEventListener("pointerdown", outside, true);
    root.ownerDocument.removeEventListener("keydown", esc, true);
  };
  // view-state: (a press outside closes the pop-up, as a menu's)
  const outside = (e: PointerEvent): void => void (!el.contains(e.target as Node) && close());
  // view-state: (Escape closes it)
  const esc = (e: KeyboardEvent): void => void (e.key === "Escape" && close());
  // view-state: (a press outside closes the pop-up, as a menu's)
  root.ownerDocument.addEventListener("pointerdown", outside, true);
  // view-state: (Escape closes the pop-up)
  root.ownerDocument.addEventListener("keydown", esc, true);
  // view-state: (the pointer in it keeps it; once it has been in and leaves, it goes a moment later, as the original's)
  el.addEventListener("pointerenter", () => ((entered = true), clearTimeout(timer)));
  el.addEventListener("pointerleave", () => void (entered && (timer = window.setTimeout(close, 200))));
  // view-state: (a right button on a colour picks the second colour, not the browser's menu)
  el.addEventListener("contextmenu", (e) => e.preventDefault());
  // commands: painting.colour (the colour pressed: the paint colour, or with the right button the second colour)
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const t = e.target as HTMLElement;
    let hex: string | undefined;
    if (t.dataset["hex"]) hex = t.dataset["hex"];
    else if (t instanceof HTMLCanvasElement) {
      const b = t.getBoundingClientRect(), px = Math.floor(((e.clientX - b.left) / b.width) * t.width), py = Math.floor(((e.clientY - b.top) / b.height) * t.height);
      const d = t.getContext("2d")!.getImageData(clamp(px, 0, t.width - 1), clamp(py, 0, t.height - 1), 1, 1).data;
      hex = rgbHex(d[0]!, d[1]!, d[2]!);
    }
    if (hex) pick(hex, e.button === 2);
  });
  return el;
}
