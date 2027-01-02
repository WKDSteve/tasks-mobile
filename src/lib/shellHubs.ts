// What this phone keeps belongs to one PC. Inside the shell every hub shares one origin, so the copy, the lists, the
// queue, the files and the draft of each hub get their own databases (a suffix). A write of hub A is never read, shown
// among the others, or sent while the phone is paired with hub B: it stays until A is paired again, or the person
// discards it. The ids of the hubs are kept in `localStorage`; they are no secret (the hub names itself with its id).
// A vault loaded from GitHub (`phoneVault.ts`) is one more such place, with databases of its own.

import { restore } from './queue';
import { HUB_ID } from './shellBridge';
import { queueStore } from './storage';

const CURRENT = 'tasks-mobile-hub';
const KNOWN = 'tasks-mobile-hubs';

/** The databases of one hub, by the names `main.ts` opens them under. */
const DATABASES = ['view', 'lists', 'orders', 'queue', 'draft', 'files', 'draft-files'];

/** What views keep in `localStorage` out of the vault of one hub (`app.svelte.ts`, `keepWork`). */
const KEPT = ['day', 'area', 'calendars'].map((what) => `tasks-mobile.worktime-${what}`);

export interface Prefs {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

/** A write that waits for another hub, as far as the page says it. */
export interface Elsewhere {
  hub: string;
  labels: string[];
}

function known(prefs: Prefs): string[] {
  try {
    const list = JSON.parse(prefs.get(KNOWN) ?? '[]') as unknown;
    return Array.isArray(list) ? list.filter((h): h is string => typeof h === 'string' && HUB_ID.test(h)) : [];
  } catch {
    return [];
  }
}

function dropDatabase(factory: IDBFactory, name: string): Promise<void> {
  return new Promise((resolve) => {
    const request = factory.deleteDatabase(name);
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });
}

export class Hubs {
  /** `github`: what is opened is the vault out of a repository, not a hub's; every hub is then another one. */
  constructor(private readonly prefs: Prefs, private readonly factory: IDBFactory | undefined, private readonly github = false) {}

  /** The hub whose data is opened: the one kept, else none (never paired here). */
  get current(): string | null {
    if (this.github) return null;
    const id = this.prefs.get(CURRENT);
    return id !== null && HUB_ID.test(id) ? id : null;
  }

  /** The suffix of the database names of the current hub. */
  get suffix(): string {
    if (this.github) return '@github';
    const id = this.current;
    return id === null ? '' : `@${id}`;
  }

  /** The phone is paired with `hub`: `true` when that is another one than the data opened so far (reload the page). */
  select(hub: string | null): boolean {
    if (hub === null || hub === this.current) return false;
    this.prefs.set(KNOWN, JSON.stringify([...new Set([...known(this.prefs), hub])]));
    this.prefs.set(CURRENT, hub);
    return true;
  }

  private others(): string[] {
    return known(this.prefs).filter((h) => h !== this.current);
  }

  /** The writes that wait for other hubs than the current one. */
  async waitingElsewhere(): Promise<Elsewhere[]> {
    if (!this.factory) return [];
    const out: Elsewhere[] = [];
    for (const hub of this.others()) {
      const raw = await queueStore(this.factory, `@${hub}`).load();
      const items = restore(raw, null);
      const unread = Array.isArray(raw) ? Math.max(0, raw.length - items.length) : 0;
      const labels = [...items.map((i) => i.label), ...Array.from({ length: unread }, () => '?')];
      if (labels.length > 0) out.push({ hub, labels });
    }
    return out;
  }

  /** Delete what is kept for every hub but the current one (the person's word, or "disconnect and delete"). */
  async discardOthers(): Promise<void> {
    const factory = this.factory;
    const gone = this.others();
    for (const hub of gone) for (const key of KEPT) this.prefs.set(`${key}@${hub}`, '');
    if (factory) {
      // Nothing here holds a connection to another hub's databases (this page was loaded for the current one), so
      // they are deleted at once. Opening one first would keep it: the store of the files never closes.
      for (const hub of gone) {
        for (const name of DATABASES) await dropDatabase(factory, `tasks-mobile-${name}@${hub}`);
      }
    }
    this.prefs.set(KNOWN, JSON.stringify(known(this.prefs).filter((h) => !gone.includes(h))));
  }
}
