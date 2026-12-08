/**
 * The desktop build's canvas file built off the page: a large canvas's file is tens of megabytes of JSON, and building it on the page
 * held the canvas still for up to a second after each edit (B57). Same reading and the same bytes as on the page (`canvasJson`).
 */
import { canvasJson } from "./canvas-json";

let db: Promise<IDBDatabase> | null = null;
const open = (name: string): Promise<IDBDatabase> =>
  (db ??= new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open(name);
    r.onupgradeneeded = () => r.transaction?.abort(); // (never makes or changes the database: that is the page's)
    r.onsuccess = () => {
      const d = r.result;
      d.onversionchange = () => (d.close(), (db = null));
      ok(d);
    };
    r.onerror = () => ((db = null), no(r.error));
  }));

self.onmessage = async (e: MessageEvent<{ n: number; name: string; cid: string; head: Record<string, unknown> }>) => {
  const { n, name, cid, head } = e.data;
  try {
    const tx = (await open(name)).transaction(["objects", "frames", "bookmarks"], "readonly");
    const { json } = await canvasJson(tx, cid, head, false);
    const bytes = new Uint8Array(await new Blob(json).arrayBuffer());
    (self as unknown as Worker).postMessage({ n, bytes }, [bytes.buffer]);
  } catch (err) {
    (self as unknown as Worker).postMessage({ n, error: String(err) });
  }
};
