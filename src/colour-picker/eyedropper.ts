/**
 * The picker's own eyedropper: no browser or system colour picker (some desktops have none). It takes a picture of the window (the host's, or
 * one made here from the page's canvases, pictures and videos), shows a crosshair and the colour under it, a magnifier while Ctrl is held,
 * and gives the colour clicked ("#rrggbb"), or null on Escape or a right click.
 */

/** A picture of the window as it is now, at any scale (it is stretched over the window). */
export type ScreenPicture = { readonly width: number; readonly height: number } & CanvasImageSource;

/** The page's own picture: its background, then every canvas, picture and video shown, where it is shown. */
export function pagePicture(): ScreenPicture {
  const dpr = window.devicePixelRatio || 1;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(window.innerWidth * dpr));
  c.height = Math.max(1, Math.round(window.innerHeight * dpr));
  const g = c.getContext("2d")!;
  g.fillStyle = getComputedStyle(document.body).backgroundColor || "#000";
  g.fillRect(0, 0, c.width, c.height);
  g.scale(dpr, dpr);
  // shortcut: a picture shown with object-fit is drawn stretched to its box; read the host's window picture (the desktop build) for exact colours
  for (const el of document.querySelectorAll<HTMLCanvasElement | HTMLImageElement | HTMLVideoElement>("canvas, img, video")) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.right < 0 || r.top > window.innerHeight || r.left > window.innerWidth) continue;
    if (typeof el.checkVisibility === "function" && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    try {
      g.drawImage(el, r.left, r.top, r.width, r.height);
    } catch {
      // (not drawable: an image not loaded yet)
    }
  }
  return c;
}

/** A colour as sampled: red, green, blue and alpha, 0 to 255. */
export type Rgba = readonly [number, number, number, number];

/**
 * The colour of the pixels within `radius` of (x, y), as the original's colour sampler mixes them: each pixel weighed by its alpha, the
 * alpha their mean (radius 1: the one pixel).
 */
export function sampleCircle(d: Uint8ClampedArray, w: number, h: number, x: number, y: number, radius: number): Rgba {
  const r = Math.max(0, Math.round(radius) - 1), rr = r * r;
  let sr = 0, sg = 0, sb = 0, sa = 0, n = 0;
  for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++)
    for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) {
      if (r > 0 && (i - x) ** 2 + (j - y) ** 2 >= rr) continue;
      const k = (j * w + i) * 4, a = d[k + 3]!;
      sr += d[k]! * a;
      sg += d[k + 1]! * a;
      sb += d[k + 2]! * a;
      sa += a;
      n++;
    }
  return !n || !sa ? [0, 0, 0, 0] : [Math.round(sr / sa), Math.round(sg / sa), Math.round(sb / sa), Math.round(sa / n)];
}

/** A sampled colour mixed into `current` ("#rrggbb") as the original's sampler does: `blend` % of it (100: the sample alone), by its alpha. */
export function blendSample(current: string, c: Rgba, blend: number): string {
  const b = Math.trunc(blend * 2.55), fg = [1, 3, 5].map((i) => parseInt(current.slice(i, i + 2), 16) || 0);
  const wf = blend >= 100 ? 0 : 255 * (255 - b), ws = c[3] * (blend >= 100 ? 1 : b), w = wf + ws;
  return `#${[0, 1, 2].map((i) => Math.round(w ? (fg[i]! * wf + c[i]! * ws) / w : c[i]!).toString(16).padStart(2, "0")).join("")}`;
}

export interface PickOptions {
  /** The pixels within this radius are mixed (default 1: one pixel). */
  radius?: number;
  /** The host's own picture under a point of the window (a painting there): its colour, or null to read the window's picture. */
  sample?: (x: number, y: number, radius: number) => Rgba | null;
  /** The colour shown beside the pointer for a sample (default its own): the colour it would give. */
  show?: (c: Rgba) => string;
}

const LOUPE_PX = 11; // (pixels across the magnifier)
const LOUPE_ZOOM = 12;

/** Pick a colour from `picture` laid over the window (or the host's own picture, `o.sample`): the sample, or null on Escape or a right click. */
export function pickFromPicture(picture: ScreenPicture, from?: HTMLElement, o: PickOptions = {}): Promise<Rgba | null> {
  const w = picture.width, h = picture.height;
  const src = document.createElement("canvas");
  src.width = w;
  src.height = h;
  const sg = src.getContext("2d", { willReadFrequently: true })!;
  sg.drawImage(picture, 0, 0, w, h);
  const sx = w / window.innerWidth, sy = h / window.innerHeight;
  const pxAt = (x: number, y: number): [number, number] => [Math.min(w - 1, Math.max(0, Math.floor(x * sx))), Math.min(h - 1, Math.max(0, Math.floor(y * sy)))];
  const radius = Math.max(1, o.radius ?? 1);
  const at = (x: number, y: number): Rgba => {
    const own = o.sample?.(x, y, radius);
    if (own) return own;
    // (the window's picture: the radius in the window's px, read at the picture's scale)
    const [px, py] = pxAt(x, y), r = Math.ceil((radius - 1) * sx) + 1, x0 = Math.max(0, px - r), y0 = Math.max(0, py - r);
    const bw = Math.min(w, px + r + 1) - x0, bh = Math.min(h, py + r + 1) - y0;
    return sampleCircle(sg.getImageData(x0, y0, bw, bh).data, bw, bh, px - x0, py - y0, Math.round((radius - 1) * sx) + 1);
  };
  const hexOf = (c: Rgba): string => o.show?.(c) ?? `#${[c[0], c[1], c[2]].map((v) => v.toString(16).padStart(2, "0")).join("")}`;

  const layer = document.createElement("div");
  layer.className = "cp cp-eye-layer"; // (the picker's look and theme: a host's --cp-* on .cp reach it too)
  const theme = from?.closest<HTMLElement>("[data-cp-theme]")?.dataset["cpTheme"];
  if (theme) layer.dataset["cpTheme"] = theme;
  layer.innerHTML = `<div class="cp-eye-tag" hidden><canvas class="cp-eye-loupe" width="${LOUPE_PX * LOUPE_ZOOM}" height="${LOUPE_PX * LOUPE_ZOOM}" hidden></canvas><div class="cp-eye-row"><span class="cp-eye-dot"></span><span class="cp-eye-hex"></span></div></div>`;
  const tag = layer.querySelector<HTMLElement>(".cp-eye-tag")!, dot = layer.querySelector<HTMLElement>(".cp-eye-dot")!, hexEl = layer.querySelector<HTMLElement>(".cp-eye-hex")!;
  const loupe = layer.querySelector<HTMLCanvasElement>(".cp-eye-loupe")!, lg = loupe.getContext("2d")!;
  document.body.append(layer);

  let x = -1, y = -1, magnify = false;
  const draw = (): void => {
    if (x < 0) return;
    tag.hidden = false;
    const hex = hexOf(at(x, y));
    dot.style.background = hex;
    hexEl.textContent = hex.toUpperCase();
    loupe.hidden = !magnify;
    if (magnify) {
      const [px, py] = pxAt(x, y), half = (LOUPE_PX - 1) / 2, size = LOUPE_PX * LOUPE_ZOOM;
      lg.imageSmoothingEnabled = false;
      lg.fillStyle = "#000";
      lg.fillRect(0, 0, size, size);
      lg.drawImage(src, px - half, py - half, LOUPE_PX, LOUPE_PX, 0, 0, size, size);
      lg.strokeStyle = "rgba(127,127,127,0.35)";
      lg.lineWidth = 1;
      lg.beginPath();
      for (let i = 1; i < LOUPE_PX; i++) {
        lg.moveTo(i * LOUPE_ZOOM + 0.5, 0);
        lg.lineTo(i * LOUPE_ZOOM + 0.5, size);
        lg.moveTo(0, i * LOUPE_ZOOM + 0.5);
        lg.lineTo(size, i * LOUPE_ZOOM + 0.5);
      }
      lg.stroke();
      lg.strokeStyle = "#fff";
      lg.strokeRect(half * LOUPE_ZOOM + 0.5, half * LOUPE_ZOOM + 0.5, LOUPE_ZOOM - 1, LOUPE_ZOOM - 1);
      lg.strokeStyle = "#000";
      lg.strokeRect(half * LOUPE_ZOOM - 0.5, half * LOUPE_ZOOM - 0.5, LOUPE_ZOOM + 1, LOUPE_ZOOM + 1);
    }
    // (beside the pointer, turned back inside the window near its right and bottom edges)
    const tw = tag.offsetWidth, th = tag.offsetHeight, off = 16;
    tag.style.left = `${x + off + tw > window.innerWidth ? x - off - tw : x + off}px`;
    tag.style.top = `${y + off + th > window.innerHeight ? y - off - th : y + off}px`;
  };

  return new Promise((resolve) => {
    // (on the window, before anything else hears it: the press that picks never closes the popover it came from, nor reaches the canvas)
    const opts = { capture: true } as const;
    const swallow = (e: Event): void => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    let done = false;
    const stop = (): void => {
      for (const [t, f] of handlers) window.removeEventListener(t, f, opts);
    };
    const finish = (c: Rgba | null, pressed = false): void => {
      if (done) return;
      done = true;
      layer.remove();
      resolve(c);
      // (the rest of the press that picked (its release and click) is swallowed too, so it never draws or picks on what is under it)
      if (pressed) setTimeout(stop, 600);
      else stop();
    };
    const move = (e: Event): void => {
      const p = e as PointerEvent;
      swallow(e);
      if (done) return;
      x = p.clientX;
      y = p.clientY;
      magnify = p.ctrlKey;
      draw();
    };
    const down = (e: Event): void => {
      const p = e as PointerEvent;
      // (a new press after the one that picked is the person's next: heard again at once. Where the picking press gave no click, the wait
      // below ate the next one)
      if (done) return stop();
      swallow(e);
      finish(p.button === 0 ? at(p.clientX, p.clientY) : null, true);
    };
    const key = (e: Event): void => {
      const k = e as KeyboardEvent;
      if (done) return;
      swallow(e);
      if (k.type === "keydown" && k.key === "Escape") return finish(null);
      magnify = k.ctrlKey;
      draw();
    };
    const handlers: Array<[string, (e: Event) => void]> = [
      ["pointermove", move], ["pointerdown", down], ["pointerup", swallow], ["mousedown", swallow], ["mouseup", swallow], ["click", (e) => { swallow(e); if (done) stop(); }],
      ["contextmenu", swallow], ["keydown", key], ["keyup", key], ["wheel", swallow],
    ];
    // view-state: (the eyedropper's own pointer and keys: the colour it gives goes to the command of what opened the picker)
    for (const [t, f] of handlers) window.addEventListener(t, f, { ...opts, passive: false });
  });
}
