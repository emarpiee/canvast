/**
 * One canvas read from IndexedDB as JSON, in slices: what backups and the desktop build's canvas files are made of. A module of its own,
 * with nothing of the page in it, so a worker can build a canvas file off the page (`canvas-file-job.ts`).
 */
import { req } from "./idb";
import { readBookmarks } from "./bookmarks";
import type { FrameRecord } from "../core/frames";
import type { FrameStoreRecord, ObjectRecord, StoredView } from "./workspace-repo";

export const range = (canvasId: string): IDBKeyRange => IDBKeyRange.bound([canvasId, ""], [canvasId, "￿"]);
const SLICE = 2000;
/**
 * A canvas's objects in slices: each slice arrives in a task of its own, so the browser draws between them and a big
 * canvas never blocks a frame for its whole read (the library index is written in the background while one works).
 */
export async function eachObjects(tx: IDBTransaction, canvasId: string, fn: (records: ObjectRecord[]) => void): Promise<number> {
  let n = 0;
  let after: string | null = null;
  for (;;) {
    const keys: IDBKeyRange = after === null ? range(canvasId) : IDBKeyRange.bound([canvasId, after], [canvasId, "￿"], true);
    const records = await req(tx.objectStore("objects").getAll(keys, SLICE) as IDBRequest<ObjectRecord[]>);
    if (records.length) fn(records);
    n += records.length;
    if (records.length < SLICE) return n;
    after = records[records.length - 1]!.id;
  }
}

/**
 * One canvas as JSON (`{...head, "objects": [...], "frames": [...], "view"?: ..., "bookmarks"?: [...]}`), shared by backups
 * (`canvases/<id>.json`) and the desktop build's canvas files (`.cvst`, ADR 0177). It is made of parts, one per slice, never
 * as one string: each slice is encoded into a Blob as it comes (joining Blobs copies nothing), so no single step encodes the
 * whole canvas. `withView`: the camera goes in too (a backup; a canvas file leaves it to the device). `tx` reads "objects",
 * "frames", "bookmarks" and, with the view, "canvasViews".
 */
export async function canvasJson(tx: IDBTransaction, cid: string, head: Record<string, unknown>, withView: boolean, onRecords?: (records: ObjectRecord[]) => void): Promise<{ json: BlobPart[]; count: number }> {
  const start = JSON.stringify(head);
  const json: BlobPart[] = [`${start.slice(0, -1)}${start.length > 2 ? "," : ""}"objects":[`];
  const count = await eachObjects(tx, cid, (records) => {
    onRecords?.(records);
    const part = JSON.stringify(records.map((r) => r.data));
    json.push(new Blob([json.length > 1 ? "," : "", part.slice(1, -1)]));
  });
  const view = withView ? ((await req(tx.objectStore("canvasViews").get(cid) as IDBRequest<StoredView | undefined>)) ?? null) : undefined;
  const frames = (await req(tx.objectStore("frames").getAll(range(cid)) as IDBRequest<FrameStoreRecord[]>)).map(({ canvasId: _c, ...f }): FrameRecord => f);
  const marks = readBookmarks(((await req(tx.objectStore("bookmarks").get(cid) as IDBRequest<{ items?: unknown } | undefined>)) ?? {}).items);
  json.push("],", JSON.stringify({ frames, ...(withView ? { view } : {}), ...(marks.length ? { bookmarks: marks } : {}) }).slice(1));
  return { json, count };
}

