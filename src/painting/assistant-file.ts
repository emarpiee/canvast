/**
 * The assistants as a file of their own (the original's .paintingassistant): its handles once each, its side handles, and each
 * assistant by its type, its colour and its own values, referring to them. Written and read as the original's Save and Load do.
 */
import { type AssistantKind, type AssistFile, type AssistLayout, type AssistShared, type Pt, SHARED_DEFAULTS } from "./assistants";

/** The original's type names. */
const TYPES: Readonly<Record<AssistantKind, string>> = {
  twoPoint: "two point",
  concentricEllipse: "concentric ellipse",
  curvilinear: "curvilinear-perspective",
  ellipse: "ellipse",
  fisheyePoint: "fisheye-point",
  infiniteRuler: "infinite ruler",
  parallelRuler: "parallel ruler",
  perspective: "perspective",
  perspectiveEllipse: "perspective ellipse",
  ruler: "ruler",
  spline: "spline",
  vanishingPoint: "vanishing point",
};
const KINDS = new Map(Object.entries(TYPES).map(([k, t]) => [t, k as AssistantKind]));

const num = (v: number): string => String(Math.round(v * 1000) / 1000);
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
/** "#rrggbbaa" as the original's "r,g,b,a", and back. */
const rgba = (hex: string): string => [1, 3, 5, 7].map((i) => parseInt(hex.slice(i, i + 2) || "ff", 16)).join(",");
const hexOf = (s: string): string | null => {
  const c = s.split(",").map((x) => Number(x));
  return c.length === 4 && c.every((x) => Number.isInteger(x) && x >= 0 && x <= 255) ? `#${c.map((x) => x.toString(16).padStart(2, "0")).join("")}` : null;
};
const el = (name: string, attrs: ReadonlyArray<readonly [string, string]>): string => `<${name}${attrs.map(([k, v]) => ` ${k}="${esc(v)}"`).join("")}/>`;

/** Each kind's own values, as the original writes them. */
function customXml(k: AssistantKind, sh: AssistShared): string {
  const v = (name: string, value: string | number | boolean): string => el(name, [["value", typeof value === "boolean" ? String(+value) : String(value)]]);
  if (k === "vanishingPoint") return v("angleDensity", sh.density) + v("isLocal", sh.local);
  if (k === "twoPoint") return v("gridDensity", sh.gridDensity) + v("useVertical", sh.vertical) + v("isLocal", sh.local);
  if (k === "parallelRuler") return v("isLocal", sh.local);
  if (k === "perspective") return v("subdivisions", sh.subdivisions);
  if (k === "ruler") return v("subdivisions", sh.subdivisions) + v("minorSubdivisions", sh.minorSubdivisions) + el("fixedLength", [["value", String(sh.fixedLength)], ["enabled", String(+sh.fixed)], ["unit", "px"]]);
  return "";
}

/** The assistants as the original's file; null when there are none (its Save does nothing then). `colour` is the global one, #rrggbbaa. */
export function assistantsXml(l: AssistLayout, shared: ReadonlyMap<string, AssistShared>, colour: string): string | null {
  if (!l.list.length) return null;
  const hid = new Map<number, number>(), sid = new Map<number, number>();
  for (const a of l.list) for (const i of a.h) if (!hid.has(i)) hid.set(i, hid.size);
  for (const a of l.list) for (const i of a.side) if (!sid.has(i)) sid.set(i, sid.size);
  const pt = (i: number): Pt => l.points[i] ?? [0, 0];
  const out = ['<?xml version="1.0"?>', `<paintingassistant color="${rgba(colour)}">`, "<handles>"];
  for (const [i, id] of hid) out.push(el("handle", [["id", String(id)], ["x", num(pt(i)[0])], ["y", num(pt(i)[1])]]));
  out.push("</handles>", "<sidehandles>");
  for (const [i, id] of sid) out.push(el("sidehandle", [["id", String(id)], ["x", num(pt(i)[0])], ["y", num(pt(i)[1])]]));
  out.push("</sidehandles>", "<assistants>");
  for (const a of l.list) {
    const sh = shared.get(a.id) ?? SHARED_DEFAULTS;
    out.push(`<assistant type="${TYPES[a.kind]}" useCustomColor="${+sh.custom}" customColor="${rgba(sh.customColour)}">`, customXml(a.kind, sh), "<handles>");
    for (const i of a.h) out.push(el("handle", [["ref", String(hid.get(i))]]));
    out.push("</handles>");
    if (a.side.length) out.push("<sidehandles>", ...a.side.map((i) => el("sidehandle", [["ref", String(sid.get(i))]])), "</sidehandles>");
    out.push("</assistant>");
  }
  out.push("</assistants>", "</paintingassistant>");
  return out.join("\n");
}

/**
 * The original's file read as its Load reads it: handles by id, each assistant by its type with its values and its handles by ref.
 * One of an unknown type or with a missing handle is left out and counted; a vanishing point saved without side handles gets four,
 * 70 and 140 px either side, as the original's. Gives the assistants found (handlesOf and the rest are checked by readAssistants).
 */
export function readAssistantsXml(text: string): { file: AssistFile; errors: number } | string {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.querySelector("parsererror") || doc.documentElement.nodeName !== "paintingassistant") return "This is not an assistants file.";
  const points: Pt[] = [], handles = new Map<string, number>(), sides = new Map<string, number>();
  const at = (e: Element): Pt | null => {
    const x = Number(e.getAttribute("x")), y = Number(e.getAttribute("y"));
    return e.getAttribute("x") !== null && e.getAttribute("y") !== null && Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
  };
  let errors = 0;
  for (const e of Array.from(doc.getElementsByTagName("handle"))) {
    const id = e.getAttribute("id");
    if (id === null) continue;
    const p = at(e);
    if (!p || handles.has(id)) {
      errors++;
      continue;
    }
    handles.set(id, points.push(p) - 1);
  }
  for (const e of Array.from(doc.getElementsByTagName("sidehandle"))) {
    const id = e.getAttribute("id"), p = id === null ? null : at(e);
    if (id !== null && p && !sides.has(id)) sides.set(id, points.push(p) - 1);
  }
  const list: AssistFile["list"] = [];
  for (const a of Array.from(doc.getElementsByTagName("assistant"))) {
    const kind = KINDS.get(a.getAttribute("type") ?? "");
    if (!kind) {
      errors++;
      continue;
    }
    const value = (name: string): string | null => a.querySelector(`:scope > ${name}`)?.getAttribute("value") ?? null;
    const n = (name: string): number | undefined => (value(name) === null || !Number.isFinite(Number(value(name))) ? undefined : Number(value(name)));
    const refs = (wrap: string, tag: string, from: Map<string, number>): Array<number | undefined> => Array.from(a.querySelectorAll(`:scope > ${wrap} > ${tag}`)).map((h) => from.get(h.getAttribute("ref") ?? ""));
    const h = refs("handles", "handle", handles), side = refs("sidehandles", "sidehandle", sides);
    if (h.some((i) => i === undefined) || side.some((i) => i === undefined)) {
      errors++;
      continue;
    }
    const sh: Partial<AssistShared> = { custom: a.getAttribute("useCustomColor") === "1" };
    const cc = hexOf(a.getAttribute("customColor") ?? "");
    if (cc) sh.customColour = cc;
    if (n("isLocal") !== undefined) sh.local = n("isLocal") !== 0;
    if (n("angleDensity") !== undefined) sh.density = n("angleDensity")!;
    if (n("gridDensity") !== undefined) sh.gridDensity = n("gridDensity")!;
    if (n("useVertical") !== undefined) sh.vertical = n("useVertical") !== 0;
    if (n("subdivisions") !== undefined) sh.subdivisions = n("subdivisions")!;
    if (n("minorSubdivisions") !== undefined) sh.minorSubdivisions = n("minorSubdivisions")!;
    const fl = a.querySelector(":scope > fixedLength");
    // shortcut: a fixed length saved in another unit than px is read as px; convert it when rulers keep a unit here
    if (fl && Number.isFinite(Number(fl.getAttribute("value")))) (sh.fixedLength = Number(fl.getAttribute("value"))), (sh.fixed = fl.getAttribute("enabled") === "1");
    const item = { kind, h: h as number[], side: side as number[], ...sh };
    if (kind === "vanishingPoint" && !sides.size && item.h.length) {
      const [x, y] = points[item.h[0]!]!;
      item.side = [-70, -140, 70, 140].map((dx) => points.push([x + dx, y]) - 1);
    }
    list.push(item as AssistFile["list"][number]);
  }
  return { file: { points, list }, errors };
}
