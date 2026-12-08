/**
 * A canvas's file bytes made by a worker (`canvas-file-worker.ts`), so the page keeps drawing while a large canvas is saved. Null when
 * there is no worker (or it failed): the caller builds the file on the page as before.
 */
type Waiting = { ok: (b: Uint8Array) => void; no: (e: Error) => void };
let worker: Promise<Worker> | null = null;
const waiting = new Map<number, Waiting>();
let next = 0;

const start = (): Promise<Worker> =>
  (worker ??= import("./canvas-file-inside").then(({ workerText }) => {
    const w = new Worker(URL.createObjectURL(new Blob([workerText], { type: "text/javascript" })));
    w.onmessage = (e: MessageEvent<{ n: number; bytes?: Uint8Array; error?: string }>) => {
      const job = waiting.get(e.data.n);
      waiting.delete(e.data.n);
      if (e.data.bytes) job?.ok(e.data.bytes);
      else job?.no(new Error(e.data.error ?? "canvas file worker failed"));
    };
    w.onerror = (e) => {
      for (const job of waiting.values()) job.no(new Error(e.message || "canvas file worker failed"));
      waiting.clear();
      worker = null;
      w.terminate();
    };
    return w;
  }));

export async function canvasFileOffPage(dbName: string, cid: string, head: Record<string, unknown>): Promise<Uint8Array | null> {
  if (typeof Worker === "undefined") return null;
  try {
    const w = await start();
    const n = next++;
    return await new Promise<Uint8Array>((ok, no) => {
      waiting.set(n, { ok, no });
      w.postMessage({ n, name: dbName, cid, head });
    });
  } catch {
    worker = null;
    return null;
  }
}
