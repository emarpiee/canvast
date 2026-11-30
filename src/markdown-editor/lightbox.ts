// A picture full size over the page, as notes apps show it: fitted to the window, then zoomed (the buttons, + and −, the wheel), fitted
// again or at its own size (0 / 1), dragged to pan; the arrows go to the note's other pictures; Escape, the close button or a press beside
// it closes. A drawn thing (a diagram) is shown the same way: its own element, copied, instead of a picture's address.
export interface LightboxPicture {
  /** The picture's address; or `node`, a drawn element shown as it is (a diagram's SVG). */
  src?: string;
  node?: Element;
  alt: string;
}
export interface LightboxWords {
  close: string;
  zoomIn: string;
  zoomOut: string;
  fit: string;
  actualSize: string;
}

const ICON = (d: string): string => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export function openLightbox(pictures: readonly LightboxPicture[], index: number, words: LightboxWords): void {
  if (!pictures.length) return;
  const restore = document.activeElement as HTMLElement | null;
  const box = document.createElement("div");
  box.className = "me-lightbox";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.tabIndex = -1;
  // (what is shown: a picture, or a drawn element in a box of its own; both are zoomed and panned the same way)
  let img: HTMLElement = document.createElement("img");
  const bar = document.createElement("div");
  bar.className = "me-lightbox-bar";
  const button = (cls: string, label: string, inner: string, run: () => void): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `me-btn ${cls}`;
    b.title = label;
    b.setAttribute("aria-label", label);
    b.innerHTML = inner;
    // view-state: (the full-size view's own controls change nothing in the note)
    b.addEventListener("click", (e) => (e.stopPropagation(), run()));
    return b;
  };
  const level = document.createElement("output");
  level.className = "me-lightbox-level";
  let at = index, scale = 1, fit = 1, x = 0, y = 0;
  const place = (): void => {
    // (centred by its own middle, whatever its size: a grid cannot centre what is larger than the window)
    img.style.transform = `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) scale(${scale})`;
    level.textContent = `${Math.round(scale * 100)}%`;
    img.classList.toggle("is-zoomed", scale > fit + 1e-6);
  };
  /** Zoom to `k` round the point (cx, cy) of the window (its middle by default). */
  const zoomTo = (k: number, cx = innerWidth / 2, cy = innerHeight / 2): void => {
    const next = Math.min(16, Math.max(0.05, k));
    const ox = cx - innerWidth / 2 - x, oy = cy - innerHeight / 2 - y;
    x -= ox * (next / scale - 1);
    y -= oy * (next / scale - 1);
    scale = next;
    if (scale <= fit) x = y = 0;
    place();
  };
  const toFit = (): void => void ((scale = fit), (x = y = 0), place());
  bar.append(
    button("me-lightbox-out", words.zoomOut, ICON('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M8 11h6"/>'), () => zoomTo(scale / 1.25)),
    level,
    button("me-lightbox-in", words.zoomIn, ICON('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M11 8v6M8 11h6"/>'), () => zoomTo(scale * 1.25)),
    button("me-lightbox-fit", words.fit, ICON('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'), toFit),
    button("me-lightbox-actual", words.actualSize, '<span class="me-lightbox-ratio">1:1</span>', () => zoomTo(1)), // (written, not drawn: a drawn 1:1 read as "11")
    button("me-lightbox-close", words.close, ICON('<path d="M18 6 6 18M6 6l12 12"/>'), () => done()),
  );
  box.append(img, bar);
  /** Fitted: the whole picture in the window, never larger than its own size. */
  const fitTo = (w: number, h: number): void => {
    fit = w && h ? Math.min(1, (innerWidth * 0.92) / w, (innerHeight * 0.86) / h) : 1;
    toFit();
  };
  const show = (i: number): void => {
    at = (i + pictures.length) % pictures.length;
    const p = pictures[at]!;
    box.setAttribute("aria-label", p.alt);
    const next = p.node ? document.createElement("div") : document.createElement("img");
    next.className = p.node ? "me-lightbox-drawn" : "";
    if (next instanceof HTMLImageElement) next.draggable = false;
    img.replaceWith(next);
    img = next;
    if (p.node) {
      const copy = p.node.cloneNode(true) as Element;
      img.setAttribute("role", "img");
      img.setAttribute("aria-label", p.alt);
      img.append(copy);
      // (its own size: an SVG's viewBox, else the size it is drawn at)
      const vb = copy instanceof SVGSVGElement && copy.viewBox.baseVal;
      const w = vb && vb.width ? vb.width : p.node.getBoundingClientRect().width;
      const h = vb && vb.height ? vb.height : p.node.getBoundingClientRect().height;
      if (copy instanceof SVGSVGElement) Object.assign(copy.style, { width: `${w}px`, height: `${h}px`, maxWidth: "none" }); // (its own style keeps the rest: a diagram's colours are there)
      fitTo(w, h);
    } else if (next instanceof HTMLImageElement) {
      next.alt = p.alt;
      next.onload = () => fitTo(next.naturalWidth, next.naturalHeight);
      next.src = p.src ?? "";
    }
  };
  const done = (): void => {
    box.remove();
    document.removeEventListener("keydown", keys, true);
    restore?.focus?.();
  };
  const keys = (e: KeyboardEvent): void => {
    if (e.key === "Escape") done();
    else if (e.key === "ArrowRight" || e.key === "ArrowDown") show(at + 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") show(at - 1);
    else if (e.key === "+" || e.key === "=") zoomTo(scale * 1.25);
    else if (e.key === "-" || e.key === "_") zoomTo(scale / 1.25);
    else if (e.key === "0") toFit();
    else if (e.key === "1") zoomTo(1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  // view-state: (the wheel zooms round the pointer)
  box.addEventListener("wheel", (e) => {
    e.preventDefault();
    zoomTo(scale * Math.pow(1.0015, -e.deltaY), e.clientX, e.clientY);
  }, { passive: false });
  // view-state: (a press beside the picture closes; on it, a drag pans and a click toggles fitted and its own size)
  box.addEventListener("pointerdown", (e) => {
    if (bar.contains(e.target as Node)) return;
    if (!img.contains(e.target as Node)) return void done();
    e.preventDefault();
    const x0 = e.clientX - x, y0 = e.clientY - y, sx = e.clientX, sy = e.clientY;
    let moved = false;
    img.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent): void => {
      moved ||= Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > 3;
      if (!moved) return;
      x = ev.clientX - x0;
      y = ev.clientY - y0;
      place();
    };
    img.addEventListener("pointermove", move);
    // view-state: (the full-size view's pan and zoom)
    img.addEventListener("pointerup", (ev) => {
      img.removeEventListener("pointermove", move);
      if (!moved) (scale > fit + 1e-6 ? toFit() : zoomTo(1, ev.clientX, ev.clientY));
    }, { once: true });
  });
  // view-state: (the full-size view's keys: zoom, the next picture, close)
  document.addEventListener("keydown", keys, true);
  document.body.append(box);
  show(index);
  box.focus();
}
