// Temporary probe for B24 (removed after the measurement): where a page's writes go when a reload loses them.
import { test } from "./harness";

const idbPut = (v: number) => new Promise<void>((res, rej) => {
  const r = indexedDB.open("probe", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("s");
  r.onsuccess = () => {
    const tx = r.result.transaction("s", "readwrite");
    tx.objectStore("s").put(v, "k");
    tx.oncomplete = () => (r.result.close(), res());
    tx.onerror = () => rej(tx.error);
  };
  r.onerror = () => rej(r.error);
});
const idbGet = () => new Promise<unknown>((res) => {
  const r = indexedDB.open("probe", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("s");
  r.onsuccess = () => {
    const q = r.result.transaction("s").objectStore("s").get("k");
    q.onsuccess = () => (r.result.close(), res(q.result ?? null));
  };
  r.onerror = () => res("error");
});

test("probe: localStorage and IndexedDB across a reload", async ({ app, context }) => {
  const p = app.page;
  for (let k = 1; k <= 30; k++) {
    await p.evaluate((v) => localStorage.setItem("probe", String(v)), k);
    await p.evaluate(idbPut, k);
    await p.waitForTimeout(100);
  }
  // Another page of the same origin, before the reload: did the writes leave the first page at all?
  const other = await context.newPage();
  await other.goto(p.url().replace(/#.*$/, "") + "#nothing");
  const seen = await other.evaluate(() => localStorage.getItem("probe"));
  const seenDb = await other.evaluate(idbGet);
  await other.close();
  await p.reload();
  const first = await p.evaluate(() => ({ l: localStorage.getItem("probe"), nav: (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type }));
  const db = await p.evaluate(idbGet);
  console.log(`PROBE2 other=${seen} otherDb=${seenDb} after=${first.l} afterDb=${db} nav=${first.nav}`);
});
