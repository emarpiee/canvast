/**
 * Gamut masks, as the original keeps them: a zip (.kgm) of `gamutmask.svg`, whose shapes mark the colours of the wheel that may be used,
 * and `preview.png`. The SVG's title is the mask's name and its page the mask's size; a colour is clear when its place on the wheel
 * (hue round, saturation out from the middle), turned back by the mask's rotation, is inside one of the shapes. Over the wheel the mask is
 * a grey disc with the shapes cut out of it, and a thin light line round each shape.
 */

/** One shape of a mask: its outline in the mask's own units and how its inside is found. */
export interface MaskShape {
  path: Path2D;
  rule: CanvasFillRule;
}
export interface GamutMask {
  title: string;
  description: string;
  /** The mask's page: its shapes are in units of `size` across. */
  size: number;
  shapes: MaskShape[];
  /** The SVG it was read from (kept to save it again). */
  svg: string;
}

/** The mask's fill over the wheel and the line round its shapes, as the original's. */
export const MASK_FILL = "rgb(128,128,128)";
export const MASK_CLEAR = "rgb(200,200,200)";

/** An SVG transform attribute as a matrix [a, b, c, d, e, f]. */
export function svgTransform(t: string | null): DOMMatrix {
  let m = new DOMMatrix();
  for (const [, fn, args] of (t ?? "").matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g)) {
    const n = args!.split(/[\s,]+/).filter(Boolean).map(Number);
    const r = (deg: number): number => (deg * Math.PI) / 180;
    let k: DOMMatrix;
    if (fn === "matrix") k = new DOMMatrix([n[0] ?? 1, n[1] ?? 0, n[2] ?? 0, n[3] ?? 1, n[4] ?? 0, n[5] ?? 0]);
    else if (fn === "translate") k = new DOMMatrix().translate(n[0] ?? 0, n[1] ?? 0);
    else if (fn === "scale") k = new DOMMatrix().scale(n[0] ?? 1, n[1] ?? n[0] ?? 1);
    else if (fn === "rotate") k = new DOMMatrix().translate(n[1] ?? 0, n[2] ?? 0).rotate(n[0] ?? 0).translate(-(n[1] ?? 0), -(n[2] ?? 0));
    else if (fn === "skewX") k = new DOMMatrix([1, 0, Math.tan(r(n[0] ?? 0)), 1, 0, 0]);
    else k = new DOMMatrix([1, Math.tan(r(n[0] ?? 0)), 0, 1, 0, 0]);
    m = m.multiply(k);
  }
  return m;
}

/** The shapes of a mask's SVG (paths, rectangles, circles, ellipses, polygons, polylines, inside groups), in the page's units. */
export function readMaskSvg(svg: string): GamutMask | null {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml"), root = doc.documentElement;
  if (root.nodeName !== "svg" || doc.querySelector("parsererror")) return null;
  const vb = (root.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
  // (the page: its viewBox, else its width; the shapes are in the same units)
  const size = vb.length === 4 && vb[2]! > 0 ? vb[2]! : parseFloat(root.getAttribute("width") ?? "") || 144;
  const shapes: MaskShape[] = [];
  const num = (e: Element, a: string): number => parseFloat(e.getAttribute(a) ?? "") || 0;
  const style = (e: Element, k: string): string | null => {
    for (let n: Element | null = e; n && n !== root.parentElement; n = n.parentElement) {
      const v = n.getAttribute(k) ?? new RegExp(`(?:^|;)\\s*${k}\\s*:\\s*([^;]+)`).exec(n.getAttribute("style") ?? "")?.[1]?.trim();
      if (v) return v;
    }
    return null;
  };
  const walk = (e: Element, m: DOMMatrix): void => {
    for (const c of e.children) {
      const name = c.localName, cm = m.multiply(svgTransform(c.getAttribute("transform")));
      if (name === "g" || name === "a") { walk(c, cm); continue; }
      const p = new Path2D();
      if (name === "path") p.addPath(new Path2D(c.getAttribute("d") ?? ""));
      else if (name === "rect") {
        const w = num(c, "width"), h = num(c, "height");
        if (!(w > 0 && h > 0)) continue;
        const rx = Math.min(w / 2, c.hasAttribute("rx") ? num(c, "rx") : num(c, "ry")), ry = Math.min(h / 2, c.hasAttribute("ry") ? num(c, "ry") : rx);
        if (rx > 0 || ry > 0) p.roundRect(num(c, "x"), num(c, "y"), w, h, [{ x: rx, y: ry }]);
        else p.rect(num(c, "x"), num(c, "y"), w, h);
      } else if (name === "circle") p.arc(num(c, "cx"), num(c, "cy"), num(c, "r"), 0, Math.PI * 2);
      else if (name === "ellipse") p.ellipse(num(c, "cx"), num(c, "cy"), num(c, "rx"), num(c, "ry"), 0, 0, Math.PI * 2);
      else if (name === "polygon" || name === "polyline") {
        const n = (c.getAttribute("points") ?? "").split(/[\s,]+/).filter(Boolean).map(Number);
        for (let i = 0; i + 1 < n.length; i += 2) (i ? p.lineTo : p.moveTo).call(p, n[i]!, n[i + 1]!);
        p.closePath();
      } else continue;
      const whole = new Path2D();
      whole.addPath(p, cm);
      shapes.push({ path: whole, rule: style(c, "fill-rule") === "evenodd" ? "evenodd" : "nonzero" });
    }
  };
  walk(root, new DOMMatrix());
  const text = (tag: string): string => root.querySelector(`:scope > ${tag}`)?.textContent?.trim() ?? "";
  return { title: text("title"), description: text("desc"), size, shapes, svg };
}

let probe: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;
/**
 * Whether a point of the wheel is inside the mask: (ux, uy) from -1 to 1 across the wheel, turned back by the mask's rotation
 * (degrees, clockwise) about the middle, then in the mask's units.
 */
export function maskClear(mask: GamutMask, rotation: number, ux: number, uy: number, shapes = mask.shapes): boolean {
  const a = (-rotation * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const x = ((ux * c - uy * s + 1) * mask.size) / 2, y = ((ux * s + uy * c + 1) * mask.size) / 2;
  probe ??= typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(1, 1).getContext("2d") : document.createElement("canvas").getContext("2d");
  return shapes.some((sh) => probe!.isPointInPath(sh.path, x, y, sh.rule));
}

/**
 * The mask over a wheel of `unit` radius at (cx, cy): a grey disc with the shapes cut out, then their thin light line. Drawn on its own
 * layer so the cut leaves the wheel under it.
 */
export function drawMask(g: CanvasRenderingContext2D, mask: GamutMask, rotation: number, cx: number, cy: number, unit: number, shapes = mask.shapes): void {
  const w = g.canvas.width, h = g.canvas.height, layer = document.createElement("canvas");
  layer.width = w;
  layer.height = h;
  const m = layer.getContext("2d")!;
  m.setTransform(g.getTransform());
  m.fillStyle = MASK_FILL;
  m.beginPath();
  m.arc(cx, cy, unit, 0, Math.PI * 2);
  m.fill();
  // (the mask's units on the wheel: its page across the wheel, turned about the middle)
  m.translate(cx, cy);
  m.rotate((rotation * Math.PI) / 180);
  m.scale((unit * 2) / mask.size, (unit * 2) / mask.size);
  m.translate(-mask.size / 2, -mask.size / 2);
  m.globalCompositeOperation = "destination-out";
  for (const sh of shapes) m.fill(sh.path, sh.rule);
  m.globalCompositeOperation = "source-over";
  m.strokeStyle = "#fff";
  m.lineWidth = 0.5;
  for (const sh of shapes) m.stroke(sh.path);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(layer, 0, 0);
  g.restore();
}

/** The SVG of a mask as the original writes it: the page, its title and description, and each shape clear inside with a thin light line. */
export function maskSvg(title: string, description: string, size: number, shapesSvg: string): string {
  const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<?xml version="1.0" standalone="no"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${size}pt" height="${size}pt" viewBox="0 0 ${size} ${size}">\n<title>${esc(title)}</title>\n<desc>${esc(description)}</desc>\n${shapesSvg}\n</svg>\n`;
}

/** The shapes of an SVG page (a vector layer saved as SVG) restyled as a mask's: clear inside, a thin light line round. */
export function maskShapesOf(svg: string): string {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  if (doc.querySelector("parsererror")) return "";
  const out: string[] = [];
  for (const e of doc.documentElement.querySelectorAll("path, rect, circle, ellipse, polygon, polyline")) {
    if (e.closest("defs, clipPath, mask, pattern")) continue;
    // (the shape where it is on the page: its groups' transforms with its own)
    let m = new DOMMatrix();
    for (let n: Element | null = e; n && n !== doc.documentElement; n = n.parentElement) m = svgTransform(n.getAttribute("transform")).multiply(m);
    const c = e.cloneNode(true) as Element;
    for (const a of [...c.attributes]) if (!/^(d|x|y|width|height|rx|ry|cx|cy|r|points|fill-rule)$/.test(a.name)) c.removeAttribute(a.name);
    if (!m.isIdentity) c.setAttribute("transform", `matrix(${[m.a, m.b, m.c, m.d, m.e, m.f].map((v) => +v.toFixed(6)).join(" ")})`);
    c.setAttribute("fill", "#ffffff");
    c.setAttribute("fill-opacity", "0");
    c.setAttribute("stroke", "#ffffff");
    c.setAttribute("stroke-width", "0.5");
    out.push(new XMLSerializer().serializeToString(c).replace(/ xmlns="[^"]*"/, ""));
  }
  return out.join("\n");
}
