/**
 * Fetches views that are loaded on their own (`import()` in App.svelte) once the start is over and the page is at
 * rest, so that the service worker has them and they open offline too, also for a person who never opened them
 * online. The start does not wait for them (the budget of the start is for what `index.html` loads). A chunk that
 * cannot be fetched is skipped without a word: the view says "load failed" when it is opened and cannot be had.
 */

/** Runs `run` when the page is at rest: at the idle time of the browser, within `maxWaitMs`, else after that wait. */
export function whenAtRest(run: () => void, maxWaitMs = 3_000): void {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: maxWaitMs });
  else setTimeout(run, maxWaitMs);
}

/** Loads `loaders` one after the other, once the page is at rest (`schedule`, for the tests); a failure ends nothing. */
export function preloadViews(loaders: readonly (() => Promise<unknown>)[], schedule: (run: () => void) => void = whenAtRest): void {
  schedule(() => {
    void (async () => {
      for (const load of loaders) {
        try {
          await load();
        } catch {
          // Offline, or the hub is gone: nothing to show for a fetch that nobody asked for.
        }
      }
    })();
  });
}
