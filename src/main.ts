// The start of the page: takes the pairing code, a share and a tapped notice out of the address, wires the app to the
// hub (or to the synthetic vault of the fake build), this phone's device key, its stores and timers, and mounts it.

import { mount } from 'svelte';
import { ApiError, HubClient } from 'appkit-ui/client';
import { canConfirm, confirmHeader, indexedDbDeviceStore, type DeviceDeps } from 'appkit-ui/device';
import { takePairingCode } from 'appkit-ui/pair';
import App from './App.svelte';
import { placeFromHash } from './lib/areas';
import { App as AppState, type AppDeps, type DeviceAccess } from './lib/app.svelte';
import { loginAt, pairAt } from './lib/device';
import { indexedDbFileStore, memoryFileStore } from './lib/attach';
import { HubSource } from './lib/hubSource';
import { browserPush, meetingFromAddress, milestoneFromAddress, taskFromAddress, withoutTask } from './lib/push';
import { readShare, withoutShare } from './lib/share';
import { shortcutFromAddress } from './lib/shortcut';
import type { DataSource } from './lib/source';
import { draftStore, listStore, memoryStore, orderStore, queueStore, viewStore } from './lib/storage';
import { workerUrl } from './lib/worker';
import './app.css';

/**
 * This phone at the hub: a device key (appkit-ui/device) when the hub keeps devices; a hub that does not know them yet
 * (404 on the pairing route) takes the code the old way, for a session that ends with the page.
 */
function deviceAccess(db: IDBFactory | undefined): DeviceAccess {
  const store = indexedDbDeviceStore(db, 'tasks-mobile-device');
  const deps: DeviceDeps = {
    fetchFn: window.fetch.bind(window),
    subtle: window.crypto.subtle,
    store,
    origin: window.location.origin,
  };
  return {
    pair: async (code, name) => {
      try {
        return await pairAt(deps, code, name);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return new HubClient(window.fetch.bind(window), '/api/tasks').exchange(code);
        }
        throw error;
      }
    },
    login: () => loginAt(deps),
    forget: () => store.clear(),
    confirm: (method, path, body) => confirmHeader(deps, method, path, body),
    canConfirm: () => canConfirm(store),
  };
}

function indexedDb(): IDBFactory | undefined {
  try {
    return window.indexedDB;
  } catch {
    return undefined;
  }
}

/** What is kept for this device alone; a browser that keeps nothing keeps it in memory. */
const prefs = {
  get: (key: string): string | null => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set: (key: string, value: string): void => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // not kept: the page still works
    }
  },
};

/** Inside the shell every hub shares one origin: what a view keeps is kept per hub, like the databases. */
const hubPrefs = (all: typeof prefs, suffix: string): typeof prefs => ({ get: (key) => all.get(key + suffix), set: (key, value) => all.set(key + suffix, value) });

async function main(): Promise<void> {
  // The build inside the Tauri shell (`--mode shell`): no address, no service worker, no push, and nothing reaches the
  // network from here; every request and the pairing go over the bridge. The build for the hub drops these lines.
  const db = indexedDb();
  const shell = __SHELL__ ? await (await import('./lib/shellWiring')).wireShell(document.getElementById('app'), prefs, db) : null;
  if (__SHELL__ && shell === null) return;
  const suffix = __SHELL__ ? shell!.suffix : '';

  // What came in through the address leaves it at once: the pairing code (WEB-06) and a share (MSEC-07).
  const pairingCode = __SHELL__ ? null : takePairingCode(window.location, window.history, undefined, { keepRoute: true });
  const shared = __SHELL__ ? null : readShare(window.location.search);
  if (shared) {
    window.history.replaceState(null, '', withoutShare(window.location.pathname, window.location.search, window.location.hash));
  }
  // A tapped notice opens the page with the id of its task (`public/sw.js`); it leaves the address too.
  const openTask = taskFromAddress(window.location.search);
  const openMeeting = meetingFromAddress(window.location.search);
  const openMilestone = milestoneFromAddress(window.location.search);
  const shortcut = shortcutFromAddress(window.location.search);
  const asked = new URLSearchParams(window.location.search);
  if (asked.has('go') || asked.has('task') || asked.has('meeting') || asked.has('milestone')) {
    window.history.replaceState(null, '', withoutTask(window.location.pathname, window.location.search, window.location.hash));
  }

  let makeSource: (token: string | null) => DataSource;
  let localWay: AppDeps['localWay'];
  let mirrorWay: AppDeps['mirrorWay'];
  if (__FAKE__) {
    // Only in the build `--mode fake`; the production build has no synthetic vault in it (e2e/bundle.spec.ts).
    const { FakeSource } = await import('./lib/fakeSource');
    const fake = new FakeSource();
    (window as unknown as { __fakeHub: unknown }).__fakeHub = fake;
    makeSource = () => fake;
    // The way "folder or repository on the phone" has no reader of a real folder yet: only the fake build offers it.
    const { FakeLocalWay } = await import('./lib/fakeLocalWay');
    localWay = new FakeLocalWay(fake, () => new Date());
    (window as unknown as { __fakeLocal: unknown }).__fakeLocal = localWay;
    // Nothing carries the way "Mirror" yet either.
    const { FakeMirror } = await import('./lib/fakeMirror');
    mirrorWay = new FakeMirror(fake, () => new Date());
    (window as unknown as { __fakeMirror: unknown }).__fakeMirror = mirrorWay;
  } else if (__SHELL__) {
    makeSource = () => shell!.source;
    localWay = shell!.localWay;
  } else {
    makeSource = (token) => new HubSource(window.fetch.bind(window), token ?? '');
  }

  const deps: AppDeps = {
    source: makeSource,
    // The synthetic vault has no device: a start is confirmed with a word the fake checks for.
    device: __FAKE__
      ? { ...deviceAccess(db), confirm: async () => 'fake-confirmation', canConfirm: async () => true }
      : __SHELL__
        ? shell!.device
        : deviceAccess(db),
    ...(__SHELL__ ? { linkOf: shell!.linkOf, scan: shell!.scan, paste: shell!.paste } : {}),
    fake: __FAKE__,
    ...(localWay ? { localWay } : {}),
    mirrorWay,
    listStore: db ? listStore(db, suffix) : memoryStore(),
    orderStore: db ? orderStore(db, suffix) : memoryStore(),
    viewStore: db ? viewStore(db, suffix) : memoryStore(),
    queueStore: db ? queueStore(db, suffix) : memoryStore(),
    fileStore: db ? indexedDbFileStore(db, `tasks-mobile-files${suffix}`) : memoryFileStore(),
    draftStore: db ? draftStore(db, suffix) : memoryStore(),
    draftFiles: db ? indexedDbFileStore(db, `tasks-mobile-draft-files${suffix}`) : memoryFileStore(),
    freeBytes: async () => {
      const { quota, usage } = (await navigator.storage?.estimate?.().catch(() => null)) ?? {};
      return quota === undefined ? null : quota - (usage ?? 0);
    },
    now: () => new Date(),
    newId: () => crypto.randomUUID(),
    timer: { set: (run, ms) => window.setTimeout(run, ms), clear: (handle) => window.clearTimeout(handle as number) },
    visible: () => document.visibilityState === 'visible',
    // A choice of this device only (the period of the page Lernen).
    prefs: __SHELL__ ? hubPrefs(prefs, suffix) : prefs,
    push: __SHELL__ ? undefined : browserPush(navigator, typeof Notification === 'undefined' ? undefined : Notification),
  };
  const state = new AppState(deps);
  // Before the page is there: it writes the place it shows into the address. Inside the shell there is no address; the
  // area used last is kept there too.
  state.startAt(__SHELL__ ? null : placeFromHash(window.location.hash));
  const target = document.getElementById('app');
  if (!target) return;
  mount(App, {
    target,
    props: { app: state, shared, storageMissing: db === undefined, ...(__SHELL__ ? { hubs: shell!.hubs, elsewhere: shell!.elsewhere } : {}) },
  });
  const started = state.start(pairingCode);
  if (!__SHELL__ && 'serviceWorker' in navigator) {
    // Heard from the first moment, opened once the start is over: before that there is no list to find it in.
    // A notice tapped while the page is open: the worker names the task, the page opens it (checked like the address).
    navigator.serviceWorker.addEventListener('message', async (event: MessageEvent) => {
      await started;
      const data = event.data as { open?: unknown; meeting?: unknown; milestone?: unknown } | null;
      const meeting = meetingFromAddress(`?meeting=${encodeURIComponent(String(data?.meeting ?? ''))}`);
      if (meeting) {
        void state.openMeetingById(meeting);
        return;
      }
      const milestone = milestoneFromAddress(`?milestone=${encodeURIComponent(String(data?.milestone ?? ''))}`);
      if (milestone) {
        void state.openMilestoneById(milestone);
        return;
      }
      const id = taskFromAddress(`?task=${encodeURIComponent(String((event.data as { open?: unknown } | null)?.open ?? ''))}`);
      if (id) void state.openById(id);
    });
  }
  await started;
  if (openTask) await state.openById(openTask);
  else if (openMeeting) await state.openMeetingById(openMeeting);
  else if (openMilestone) await state.openMilestoneById(openMilestone);
  else if (shortcut) await state.openShortcut(shortcut);
  else state.arrive();

  // Back online, or back to the app: send what waits and read again.
  window.addEventListener('online', () => void state.refresh());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void state.refresh();
    else state.pause();
  });

  if (!__SHELL__ && 'serviceWorker' in navigator) {
    try {
      const url = workerUrl((window as unknown as { trustedTypes?: Parameters<typeof workerUrl>[0] }).trustedTypes);
      navigator.serviceWorker.register(url, { scope: './' }).catch(() => {
        // Without a worker the page works online; offline it does not open. Nothing to tell beyond that.
      });
    } catch {
      // A policy of that name exists already, or the CSP does not allow it (a hub that does not know this page yet).
    }
  }
}

void main();
