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

const LOUPE_PX = 11; // (pixels across the magnifier)
const LOUPE_ZOOM = 12;

/** Pick a colour from `picture` laid over the window. */
export function pickFromPicture(picture: ScreenPicture, from?: HTMLElement): Promise<string | null> {
  const w = picture.width, h = picture.height;
  const src = document.createElement("canvas");
  src.width = w;
  src.height = h;
  const sg = src.getContext("2d", { willReadFrequently: true })!;
  sg.drawImage(picture, 0, 0, w, h);
  const sx = w / window.innerWidth, sy = h / window.innerHeight;
  const pxAt = (x: number, y: number): [number, number] => [Math.min(w - 1, Math.max(0, Math.floor(x * sx))), Math.min(h - 1, Math.max(0, Math.floor(y * sy)))];
  const hexAt = (x: number, y: number): string => {
    const [px, py] = pxAt(x, y);
    const d = sg.getImageData(px, py, 1, 1).data;
    return `#${[d[0]!, d[1]!, d[2]!].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  };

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
    const hex = hexAt(x, y);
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
    const finish = (hex: string | null, pressed = false): void => {
      if (done) return;
      done = true;
      layer.remove();
      resolve(hex);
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
      swallow(e);
      finish(p.button === 0 ? hexAt(p.clientX, p.clientY) : null, true);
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
