// The way "folder or repository on the phone" as the page sees it (MOB-06): where the vault on the phone came from,
// from when it is, and how many changes have not gone to GitHub yet. The page only shows this and asks to send; what
// reads the folder, keeps the working copy and speaks to GitHub is behind this interface and not part of the page.
// Today only the fake build has one (`fakeLocalWay.ts`); a build without one offers nothing of this way, and never
// loads this module: the app state reaches it with `import()` only where it has a way.

import type { App } from './app.svelte';

/** A folder that lives on the phone only, or a repository loaded from GitHub. */
export type LocalOrigin = 'folder' | 'github';

export interface LocalState {
  origin: LocalOrigin;
  /** From when what is shown is (ISO time): the folder as picked, the repository as last fetched or sent. */
  at: string;
  /** How many changes made on the phone have not been sent; a folder without GitHub has nowhere to send them. */
  changes: number;
}

export interface LocalWay {
  /** The way as it was set up before (`null`: not set up). */
  current(): Promise<LocalState | null>;
  /** Set the way up from a folder or from GitHub; `null` when the person went back. Throws what went wrong. */
  setUp(origin: LocalOrigin): Promise<LocalState | null>;
  /** Send the changes (one commit, pushed); the state after it. Throws when it did not go out: nothing is lost. */
  send(): Promise<LocalState>;
  /** Whether the phone has a network right now: without one the page does not ask to send. */
  online(): boolean;
  /** Delete the token and the working copy from this phone. */
  forget(): Promise<void>;
}

/** What `current()` or `setUp()` gave, taken only when it is whole: a state the page cannot show is no state. */
export function localState(raw: unknown): LocalState | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { origin, at, changes } = raw as Record<string, unknown>;
  if (origin !== 'folder' && origin !== 'github') return null;
  if (typeof at !== 'string' || Number.isNaN(Date.parse(at))) return null;
  if (typeof changes !== 'number' || !Number.isInteger(changes) || changes < 0) return null;
  return { origin, at, changes };
}

/**
 * Whether the page asks "send now?" after a task was made: only where there is something to send, somewhere to send
 * it to, and a network to send it over. Without a network there is no question; the changes stay counted.
 */
export function asksToSend(state: LocalState | null, online: boolean): boolean {
  return state !== null && state.origin === 'github' && state.changes > 0 && online;
}

/** The state of the way, read again; a way that cannot say it leaves what the page knew. */
export async function readLocal(app: App): Promise<void> {
  const way = app.localWay;
  if (!way) return;
  try {
    app.local = localState(await way.current());
  } catch {
    // not told: the line of the status bar stays as it was
  }
}

/**
 * Set the way up from a folder or from GitHub. `null`: taken, or the person went back; else the words of what went
 * wrong, for the card that asked (they are the way's, not a text of this page).
 */
export async function setUpLocal(app: App, origin: LocalOrigin): Promise<string | null> {
  const way = app.localWay;
  if (!way) return null;
  let raw: unknown;
  try {
    raw = await way.setUp(origin);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  const state = localState(raw);
  if (!state) return null;
  app.local = state;
  app.sendAsk = null;
  app.notice = null;
  app.screen = 'today';
  return null;
}

/** After a task was made: ask "send now?" where there is something to send and a network (`asksToSend`). */
export async function askToSend(app: App): Promise<void> {
  const way = app.localWay;
  if (!way || !app.local) return;
  await readLocal(app);
  let online = false;
  try {
    online = way.online();
  } catch {
    // The way cannot say: no question. The task is made either way, and its change stays counted.
  }
  app.sendAsk = app.local && asksToSend(app.local, online) ? app.local.changes : null;
}

/** "Send": the changes go out. False when they did not: they stay on the phone, and the question stays to say so. */
export async function sendLocal(app: App): Promise<boolean> {
  const way = app.localWay;
  if (!way) return false;
  try {
    const state = localState(await way.send());
    if (state) app.local = state;
    else await readLocal(app);
  } catch {
    await readLocal(app);
    return false;
  }
  app.sendAsk = null;
  return true;
}

/**
 * The phone is disconnected: the token and the working copy of the way go with the rest. False when the way could not
 * delete them; the status line then still names what is left.
 */
export async function forgetLocal(app: App): Promise<boolean> {
  const way = app.localWay;
  if (!way) return true;
  let gone = true;
  await way.forget().catch(() => {
    gone = false;
  });
  app.local = null;
  await readLocal(app);
  return gone;
}
