/**
 * Reference images as a set of their own (the original's reference images file): a zip of reference_images.xml and each picture as
 * reference_images/<n>.png. The original keeps sizes and places in points: a pixel is 72/ppi points.
 */
import type { M, RefImage } from "./ref-images";

/** The set's description. */
export const REFS_XML = "reference_images.xml";

const n = (v: number): string => String(Math.round(v * 1e6) / 1e6);
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** The set as the original writes it, bottom one first, each picture embedded: its xml, and which picture (key) each file holds. */
export function referencesXml(refs: readonly RefImage[], ppi: number): { xml: string; parts: Array<[string, string]> } {
  const k = ppi / 72, parts: Array<[string, string]> = [], out = ["<referenceimages>"];
  refs.forEach((r, id) => {
    const src = `reference_images/${id}.png`, m = r.m;
    parts.push([src, r.key]);
    const t = m[0] === 1 && m[1] === 0 && m[2] === 0 && m[3] === 1 ? (m[4] || m[5] ? `translate(${n(m[4] / k)}, ${n(m[5] / k)})` : "") : `matrix(${[m[0], m[1], m[2], m[3], m[4] / k, m[5] / k].map(n).join(" ")})`;
    out.push(` <referenceimage src="${esc(src)}" width="${n(r.w / k)}" height="${n(r.h / k)}" keepAspectRatio="${r.keepAspect}" transform="${t}" opacity="${n(r.opacity)}" saturation="${n(r.saturation)}"/>`);
  });
  out.push("</referenceimages>");
  return { xml: out.join("\n"), parts };
}

/** An SVG transform list (matrix, translate, scale, rotate, skewX, skewY) as one matrix; null when it cannot be read. */
export function svgTransform(s: string): M | null {
  let m: M = [1, 0, 0, 1, 0, 0];
  const mul = (b: M): void => {
    const a = m;
    m = [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  };
  const rest = s.replace(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g, (_, f: string, args: string) => {
    const v = args.split(/[\s,]+/).filter(Boolean).map(Number), r = (d: number): number => (d * Math.PI) / 180;
    if (v.some((x) => !Number.isFinite(x))) return "!";
    if (f === "matrix" && v.length === 6) mul(v as M);
    else if (f === "translate" && v.length >= 1) mul([1, 0, 0, 1, v[0]!, v[1] ?? 0]);
    else if (f === "scale" && v.length >= 1) mul([v[0]!, 0, 0, v[1] ?? v[0]!, 0, 0]);
    else if (f === "rotate" && v.length >= 1) {
      const [cx, cy] = [v[1] ?? 0, v[2] ?? 0];
      mul([1, 0, 0, 1, cx, cy]);
      mul([Math.cos(r(v[0]!)), Math.sin(r(v[0]!)), -Math.sin(r(v[0]!)), Math.cos(r(v[0]!)), 0, 0]);
      mul([1, 0, 0, 1, -cx, -cy]);
    } else if (f === "skewX" && v.length === 1) mul([1, 0, Math.tan(r(v[0]!)), 1, 0, 0]);
    else if (f === "skewY" && v.length === 1) mul([1, Math.tan(r(v[0]!)), 0, 1, 0, 0]);
    else return "!";
    return "";
  });
  return /[^\s,]/.test(rest) ? null : m;
}

/** One reference image of a set as read: the file its picture is in (null: linked to a file outside, which cannot be read here). */
export interface ReadRef {
  src: string;
  embedded: boolean;
  w: number;
  h: number;
  m: M;
  opacity: number;
  saturation: number;
  keepAspect: boolean;
}

/** The set's xml read as the original reads it, its defaults where a value is missing; sizes and places from points to pixels. */
export function readReferencesXml(xml: string, ppi: number): ReadRef[] | string {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) return "This is not a reference images file.";
  const k = ppi / 72, out: ReadRef[] = [];
  for (const e of Array.from(doc.documentElement.children).filter((c) => c.nodeName === "referenceimage")) {
    const num = (name: string, def: number): number => {
      const v = Number(e.getAttribute(name) ?? def);
      return Number.isFinite(v) ? v : def;
    };
    const src = e.getAttribute("src") ?? "", t = svgTransform(e.getAttribute("transform") ?? "") ?? [1, 0, 0, 1, 0, 0];
    out.push({
      src: src.startsWith("file://") ? src.slice(7) : src,
      embedded: !src.startsWith("file://"),
      w: num("width", 100) * k,
      h: num("height", 100) * k,
      m: [t[0], t[1], t[2], t[3], t[4] * k, t[5] * k],
      opacity: Math.max(0, Math.min(1, num("opacity", 1))),
      saturation: Math.max(0, Math.min(1, num("saturation", 1))),
      keepAspect: (e.getAttribute("keepAspectRatio") ?? "true").toLowerCase() === "true",
    });
  }
  return out;
}
