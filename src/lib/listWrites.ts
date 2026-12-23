// The writes of the lists view: a new entry, a tick, a photo. Loaded with the view, not with the start of the page
// (tools/check-bundle-size.mjs). Each goes through the queue: kept first, sent at once when the PC can be reached, and
// there again after a restart when it cannot. What came of it is said here; what is left is in the queue to look at.

import type { App } from './app.svelte';
import { ownName, type NewAttachment } from './attach';
import { GONE, MAX_LINE, type Pending } from './queue';
import type { ListEntry } from './types';

/** The writes that wait for the list `id`, in their order. */
export function waitingFor(app: App, id: string): Pending[] {
  return app.pending.filter((i) => i.scope === id);
}

/** The state a tick that waits gives `entry`; `null` when none waits. */
export function pendingTick(app: App, entry: ListEntry): boolean | null {
  const op = app.pending.findLast((i) => (i.state === 'waiting' || i.state === 'sending') && i.op.op === 'entry_set' && i.op.id === entry.id)?.op;
  return op?.op === 'entry_set' ? op.done : null;
}

/** A hub from before a phone could choose the id of an entry: it refuses the write for its `id`. Nothing was written. */
export function hubTooOld(item: Pending): boolean {
  return item.op.op === 'entry_add' && item.code === 'not_for_devices';
}

/** Say what came of `item`; one the hub took, and one that waits, need no word (the view shows them). */
async function settled(app: App, item: Pending): Promise<void> {
  const left = app.pending.find((i) => i.clientOpId === item.clientOpId);
  if (left?.state === 'unknown') app.notice = { key: 'lists.unsure', tone: 'error' };
  else if (left?.state === 'refused' && hubTooOld(left)) app.notice = { key: 'lists.hub_too_old', tone: 'error' };
  else if (left?.state === 'refused') app.notice = { key: 'error.refused', params: { message: left.message ?? '', code: left.code ?? '' }, tone: 'error' };
  else if (left?.state === 'conflict' && left.current === GONE) app.notice = { key: 'lists.gone', tone: 'error' };
  else if (left?.state === 'conflict') {
    // A tick on an entry that changed: the list was read again and shows it; nothing of the person's is lost.
    await app.drop(item.clientOpId);
    app.notice = { key: 'lists.changed', tone: 'error' };
  }
}

/** Run `work` with the page busy; false when nothing was queued. */
async function busy(app: App, work: () => Promise<Pending | null>): Promise<boolean> {
  app.busy = true;
  try {
    const item = await work();
    if (item) await settled(app, item);
    return item !== null;
  } finally {
    app.busy = false;
  }
}

/**
 * The `#words` of a line as tags, as the engine splits a line typed on the PC (`checklist.split_tags`): it does not for an
 * entry that comes with its id. The rest (lower case, each once) it does itself. Both sides are held to
 * `entryTags.cases.json`. Only ASCII white space counts, as in Lua.
 */
export function splitTags(line: string): { title: string; tags: string[] } {
  const tags: string[] = [];
  const rest = ` ${line} `.replace(/[ \t-\r]#([A-Za-z0-9\u0080-\uffff][A-Za-z0-9\u0080-\uffff_.-]*)/g, (_all, word: string) => {
    tags.push(word);
    return ' ';
  });
  return { title: rest.replace(/[ \t-\r]+/g, ' ').replace(/^ | $/g, ''), tags };
}

/** A new entry of the opened list: its title, one line. True when it is kept (sent, or waiting). */
export async function addEntry(app: App, title: string): Promise<boolean> {
  const list = app.listView?.list;
  const line = title.replace(/[ \t-\r]+/g, ' ');
  if (!list || line.trim() === '' || line.length > MAX_LINE) return false;
  const { title: words, tags } = splitTags(line);
  if (words === '') {
    app.notice = { key: 'lists.only_tags', tone: 'error' };
    return false;
  }
  const id = `${list.id}/${app.newEntrySlug()}`;
  return busy(app, () => app.enqueue({ op: 'entry_add', list: list.id, id, title: words, ...(tags.length > 0 ? { tags } : {}) }, list.id, list.title, [], () => app.sendList()));
}

/**
 * An entry ticked, or opened again; it names the version the page read. One that waits already is taken back first:
 * both name the same version, so the second would be refused after the first.
 */
export async function tickEntry(app: App, entry: ListEntry, done: boolean): Promise<boolean> {
  const list = app.listView?.list;
  if (!list) return false;
  for (const i of waitingFor(app, list.id)) if (i.state === 'waiting' && i.op.op === 'entry_set' && i.op.id === entry.id) await app.drop(i.clientOpId);
  if (done === entry.done) return true;
  return busy(app, () =>
    app.enqueue({ op: 'entry_set', id: entry.id, done, ...(entry.etag !== null ? { if_match: entry.etag } : {}) }, list.id, entry.title, [], () => app.sendList()),
  );
}

/** A photo for an entry of the opened list (`change`: it changes the entry). */
export async function entryPhoto(app: App, entry: ListEntry, file: NewAttachment): Promise<boolean> {
  const list = app.listView?.list;
  if (!list) return false;
  if (app.fromFile || !app.may('change')) {
    app.notice = app.fromFile ? { key: 'file.read_only', tone: 'info' } : { key: 'task.not_allowed', tone: 'error' };
    return false;
  }
  if (file.kind !== 'photo' || app.checkFile(file, 0) !== null) return false;
  if (app.queue.full) {
    app.notice = { key: 'queue.full', tone: 'error' };
    return false;
  }
  return busy(app, async () => {
    const ref = (await app.keepFiles([file]))?.[0];
    if (!ref) return null;
    const item = await app.queue.addEntryFile(entry.id, list.id, entry.title, { ...ref, name: ownName(ref.name, ref.key) });
    await app.sendList();
    return item;
  });
}
