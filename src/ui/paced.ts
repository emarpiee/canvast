/**
 * `run` as soon as it is asked, but never two at once and at most once each `ms`: asked again while it runs or too soon after, it runs
 * once more when it may, for everything asked meanwhile. What follows a stream of changes (the Library redrawn as items are shown one
 * by one, the hidden items listed again) costs one run a moment, not one a change (B27). Returns what asks for it.
 */
export function paced(run: () => Promise<unknown> | unknown, ms: number): () => void {
  let running = false;
  let again = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let last = -Infinity;
  const start = (): void => {
    timer = null;
    running = true;
    again = false;
    // (a failure is not hidden here: it reaches the page as before)
    void Promise.resolve()
      .then(run)
      .finally(() => {
        running = false;
        last = performance.now();
        if (again) ask();
      });
  };
  const ask = (): void => {
    if (running) return void (again = true);
    if (timer) return;
    const wait = last + ms - performance.now();
    if (wait > 0) timer = setTimeout(start, wait);
    else start();
  };
  return ask;
}
