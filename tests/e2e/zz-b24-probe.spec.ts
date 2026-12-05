// Temporary probe for B24 (removed after the measurement): what a reloaded page reads from localStorage, at once and 3 s later.
import { test } from "./harness";

test("probe: localStorage across a reload", async ({ app }) => {
  const p = app.page;
  for (let k = 1; k <= 30; k++) {
    await p.evaluate((v) => localStorage.setItem("probe", String(v)), k);
    await p.waitForTimeout(100);
  }
  const lib = await p.evaluate(() => localStorage.getItem("canvast.assets.ui"));
  await p.evaluate(() => sessionStorage.setItem("probeS", "30"));
  await p.reload();
  const first = await p.evaluate(() => ({ l: localStorage.getItem("probe"), s: sessionStorage.getItem("probeS"), lib: localStorage.getItem("canvast.assets.ui"), keys: Object.keys(localStorage).length }));
  const events = await p.evaluate(() => new Promise<string[]>((res) => {
    const seen: string[] = [];
    addEventListener("storage", (e) => seen.push(`${e.key}=${e.newValue}`));
    setTimeout(() => res(seen), 3000);
  }));
  const later = await p.evaluate(() => ({ l: localStorage.getItem("probe"), keys: Object.keys(localStorage).length }));
  console.log(`PROBE first=${JSON.stringify(first.l)} s=${first.s} keys=${first.keys} libSame=${first.lib === lib} later=${later.l} keysLater=${later.keys} events=${JSON.stringify(events)}`);
});
