import { afterEach, expect, it, vi } from "vitest";
import { paced } from "../../src/ui/paced";

afterEach(() => vi.useRealTimers());

it("runs at once, never twice at the same time, at most once each interval, and once more for what was asked meanwhile (B27)", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  let runs = 0;
  let release: () => void = () => undefined;
  const ask = paced(() => new Promise<void>((r) => ((runs++), (release = r))), 250);
  ask();
  await vi.advanceTimersByTimeAsync(0);
  expect(runs).toBe(1); // (at once)
  ask();
  ask();
  await vi.advanceTimersByTimeAsync(1000);
  expect(runs).toBe(1); // (not while the first runs)
  release();
  await vi.advanceTimersByTimeAsync(0);
  expect(runs).toBe(1); // (and not right after it: the interval first)
  await vi.advanceTimersByTimeAsync(250);
  expect(runs).toBe(2); // (once for both asked meanwhile)
  release();
  await vi.advanceTimersByTimeAsync(1000);
  expect(runs).toBe(2); // (nothing asked since: nothing run)
  ask();
  await vi.advanceTimersByTimeAsync(0);
  expect(runs).toBe(3); // (long after the last: at once again)
  release();
});
