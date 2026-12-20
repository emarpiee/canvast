import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { PLYLoader } from "three/examples/jsm/loaders/PLYLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { BufferAttribute, BufferGeometry } from "three";
import type { Mesh } from "three";
import { readBlend, unpackBlend } from "./blend";
import { traceLines } from "./model-lines";
import type { TraceInput } from "./model-lines";
import { EdgeModel } from "./model-edges";
import type { Drawing, EdgeMesh, InkSpec } from "./model-edges";

// Reads a model's file off the page: a large one takes seconds, and the page must not stop for them. What it makes goes back as plain arrays.

interface Part {
  position: Float32Array;
  normal: Float32Array;
  color?: Float32Array;
  index?: Uint32Array | Uint16Array;
}

const partOf = (g: BufferGeometry): Part => {
  if (!g.getAttribute("normal")) g.computeVertexNormals();
  const color = g.getAttribute("color")?.array as Float32Array | undefined;
  const index = g.index?.array as Uint32Array | Uint16Array | undefined;
  return { position: g.getAttribute("position")!.array as Float32Array, normal: g.getAttribute("normal")!.array as Float32Array, ...(color ? { color } : {}), ...(index ? { index } : {}) };
};

/** The model whose edges are drawn, kept between views. */
let edges: EdgeModel | null = null;

self.onmessage = (e: MessageEvent<{ data: ArrayBuffer; ext: string } | { lines: TraceInput } | { mesh: EdgeMesh } | { ink: InkSpec; id: number }>) => {
  const post = (m: unknown, transfer: Transferable[] = []): void => (self as unknown as Worker).postMessage(m, transfer);
  if ("mesh" in e.data) {
    edges = new EdgeModel(e.data.mesh);
    return;
  }
  if ("ink" in e.data) {
    const id = e.data.id;
    try {
      if (!edges) throw new Error("no model");
      const d: Drawing = edges.draw(e.data.ink);
      post({ drawing: d, id }, [d.dots.buffer, d.fill.buffer, ...d.groups.flatMap((g) => [g.pts.buffer, g.ends.buffer])] as Transferable[]);
    } catch (err) {
      post({ error: (err as Error).message || "its lines could not be drawn", id });
    }
    return;
  }
  if ("lines" in e.data) {
    try {
      (self as unknown as Worker).postMessage({ result: traceLines(e.data.lines) });
    } catch (err) {
      (self as unknown as Worker).postMessage({ error: (err as Error).message || "its lines could not be read" });
    }
    return;
  }
  const { data, ext } = e.data;
  if (ext === "BLEND") {
    // (a Blender file: its mesh objects, as placed in its scene; a packed one is unpacked first)
    void unpackBlend(new Uint8Array(data)).then((bytes) => {
      const read = readBlend(bytes);
      if (!read.meshes.length) throw new Error("it has no meshes to show (curves, text and what modifiers make are drawn only in Blender)");
      const parts = read.meshes.map((m) => {
        const g = new BufferGeometry();
        g.setAttribute("position", new BufferAttribute(m.position, 3));
        g.setIndex(new BufferAttribute(m.index, 1));
        // (each triangle's own normal, so flat faces look flat: their corners are not shared between faces)
        return partOf(g.toNonIndexed());
      });
      const transfer = parts.flatMap((p) => [p.position.buffer, p.normal.buffer]);
      (self as unknown as Worker).postMessage({ parts }, transfer as Transferable[]);
    }).catch((err: unknown) => (self as unknown as Worker).postMessage({ error: (err as Error).message || "it could not be read" }));
    return;
  }
  try {
    let parts: Part[];
    if (ext === "STL") parts = [partOf(new STLLoader().parse(data))];
    else if (ext === "PLY") parts = [partOf(new PLYLoader().parse(data))];
    else {
      const meshes: Mesh[] = [];
      new OBJLoader().parse(new TextDecoder().decode(data)).traverse((o) => void ((o as Mesh).isMesh && meshes.push(o as Mesh)));
      parts = meshes.map((m) => partOf(m.geometry));
    }
    const transfer = parts.flatMap((p) => [p.position.buffer, p.normal.buffer, ...(p.color ? [p.color.buffer] : []), ...(p.index ? [p.index.buffer] : [])]);
    (self as unknown as Worker).postMessage({ parts }, transfer as Transferable[]);
  } catch (err) {
    (self as unknown as Worker).postMessage({ error: (err as Error).message || "it could not be read" });
  }
};
