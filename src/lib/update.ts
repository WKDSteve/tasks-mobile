// "A new version is there": the page looks by itself whether the hub serves a newer page than the one that runs, and
// says so (`views/UpdateNotice.svelte`). It reloads on its own only where that was chosen (`autoUpdate.ts`). Loaded after the start, not with it
// (tools/check-bundle-size.mjs).

import { mount } from 'svelte';
import type { App } from './app.svelte';
import type { Lang } from './i18n';
import UpdateNotice from '../views/UpdateNotice.svelte';

/** Looks are at least this far apart when the hub answers again or the page comes back to the front. */
export const GAP_MS = 60_000;
/** A page that stays open in front looks again after this time. */
export const EVERY_MS = 30 * 60_000;
/** A hub that does not answer the look is asked again later. */
const ANSWER_MS = 10_000;
/** How long a reload waits for the new service worker to take over. */
const TAKE_MS = 1_500;

/** The built files (`<name>-<hash>.<ext>`) named by the scripts and links of a page, its addresses or its HTML. */
export function builtFiles(text: string): string[] {
  return [...text.matchAll(/assets\/([^/"'\s]+-[\w-]{8}\.(?:js|css))/g)].map((m) => m[1]!);
}

/** Whether `html` (the page as the hub serves it) names a built file that the running page does not have. */
export function isOther(html: string, running: readonly string[]): boolean {
  // A page that names no built file is no page of this app (a proxy's own page, say); a dev page has none itself.
  return running.length > 0 && builtFiles(html).some((name) => !running.includes(name));
}

export function runningFiles(): string[] {
  return builtFiles([...document.querySelectorAll('script[src], link[href]')].map((e) => e.getAttribute('src') ?? e.getAttribute('href')).join(' '));
}

/**
 * The built files of the page the hub serves when it is another one than this, '' for the same; null: it did not say. Asked with `no-store`, which the
 * service worker lets pass without keeping the answer: a kept new page whose scripts are not kept would not open
 * offline. `index.html` and not `./`, so that a worker from before that rule does not replace its kept page either.
 */
export async function look(fetchFn: typeof fetch = fetch): Promise<string | null> {
  try {
    const response = await fetchFn('./index.html', { cache: 'no-store', signal: AbortSignal.timeout(ANSWER_MS) });
    if (!response.ok) return null;
    const html = await response.text();
    return isOther(html, runningFiles()) ? builtFiles(html).join(' ') : '';
  } catch {
    return null;
  }
}

/** Fetches a newer service worker now, so that it waits installed when the person reloads. */
export function fetchWorker(): void {
  void navigator.serviceWorker
    ?.getRegistration()
    .then((r) => r?.update())
    .catch(() => {});
}

/**
 * Lets the waiting service worker take over (it does so only when asked, `public/sw.js`), then reloads the page, unless
 * `still` says no by then: the worker may take a moment.
 */
export async function reloadPage(still: () => boolean = () => true): Promise<void> {
  const workers = navigator.serviceWorker as ServiceWorkerContainer | undefined;
  const waiting = (await workers?.getRegistration().catch(() => undefined))?.waiting;
  if (workers && waiting) {
    await new Promise<void>((done) => {
      workers.addEventListener('controllerchange', () => done(), { once: true });
      setTimeout(done, TAKE_MS);
      waiting.postMessage('take');
    });
  }
  if (still()) location.reload();
}

export function startUpdateNotice(app: App, lang: Lang): void {
  mount(UpdateNotice, { target: document.body, props: { app, lang } });
}
