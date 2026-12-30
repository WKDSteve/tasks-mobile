// What the phone keeps (MSEC-12: as little as works offline): the last vault it was shown, cut to the shown areas,
// and the queue of writes. Both in IndexedDB of this origin; both are read back as untrusted (MSEC-13) and both go
// when the phone is unpaired. The session token is not kept at all: it lives in memory only (PWA-03); the device key
// (appkit-ui/device) opens a new session on every start.

import { indexedDbStore, type CacheStore } from 'appkit-ui/cache';
import { restoreDraft, type KeptDraft } from './capture';
import { isAreaName, isListId, isTaskId, MAX_LISTS, MAX_NEXT, statusCounts, taskDates, touchesOf, MAX_MEETINGS } from './parse';
import type { QueueStore } from './queue';
import type { AreaInfo, MeetingBrief, NextPick, Status, TaskBrief, VaultView } from './types';
import { STATUSES } from './types';
import { heldClaim } from './claims';
import { isRemindTime } from './remind';

const DB = 'tasks-mobile';

export interface KeptView {
  view: VaultView;
  /** When the hub sent it (ISO time), shown as "as of". */
  at: string;
  /** `file`: read from an export file (`tasks-hub phone export`), not from the hub; read only. */
  from?: 'file';
  /** When it was read (ISO time), where `at` is older than that (the mirror): the 14 days are counted from it. */
  readAt?: string;
  /** The coming meetings as last read, for the day without the PC; never an address to join (MSEC-12). */
  meetings?: MeetingBrief[];
}

/**
 * A meeting as it is kept: all a list of the day shows, without the address to join. Copied to its last level: the state
 * of the page hands out proxies, and IndexedDB refuses to store one.
 */
export function keptMeeting(m: MeetingBrief): MeetingBrief {
  return { ...m, zoned: m.zoned && { ...m.zoned }, online: null, onlineService: null };
}

/** A kept meeting read back: checked field by field, only of a shown area, and no address to join. */
function restoreMeeting(value: unknown, shown: ReadonlySet<string>): MeetingBrief | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  const { id, area } = v;
  if (!isTaskId(id) || !isAreaName(area) || !shown.has(area) || id.split('/')[0] !== area) return null;
  const text = (x: unknown, max: number): string | null => (typeof x === 'string' ? x.slice(0, max) : null);
  const match = (x: unknown, form: RegExp): string | null => (typeof x === 'string' && form.test(x) ? x : null);
  const date = match(v['date'], /^\d{4}-\d{2}-\d{2}$/);
  const title = text(v['title'], 500);
  if (date === null || title === null) return null;
  const stamp = (x: unknown) => match(x, /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/);
  const zoned = v['zoned'] as Record<string, unknown> | null | undefined;
  const written = stamp(zoned?.['startsAt']);
  const zone = text(zoned?.['tz'], 64);
  return {
    id,
    area,
    title,
    status: text(v['status'], 20) ?? 'planned',
    date,
    time: match(v['time'], /^\d{2}:\d{2}$/),
    end: text(v['end'], 20),
    allDay: v['allDay'] === true,
    startsAt: stamp(v['startsAt']),
    endsAt: stamp(v['endsAt']),
    tz: text(v['tz'], 64),
    zoned: written !== null && zone !== null ? { startsAt: written, tz: zone } : null,
    location: text(v['location'], 200),
    online: null,
    onlineService: null,
    icon: text(v['icon'], 16),
  };
}

function brief(value: unknown): TaskBrief | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (!isTaskId(v['id']) || !isAreaName(v['area']) || typeof v['title'] !== 'string') return null;
  if (!v['id'].startsWith(`${v['area']}/`)) return null;
  const optDay = (x: unknown): string | null => (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : null);
  return {
    id: v['id'],
    area: v['area'],
    title: v['title'].slice(0, 500),
    status: (STATUSES as readonly unknown[]).includes(v['status']) ? (v['status'] as Status) : null,
    prio: Number.isInteger(v['prio']) ? (v['prio'] as number) : null,
    due: optDay(v['due']),
    remind: optDay(v['remind']),
    ...taskDates(v),
    ...(isRemindTime(v['remindAt']) ? { remindAt: v['remindAt'] } : {}),
    openQuestions: Number.isInteger(v['openQuestions']) && (v['openQuestions'] as number) > 0 ? (v['openQuestions'] as number) : 0,
    // An acceptance list stays one offline: the switch of the list hides it in the kept copy too.
    ...(v['acceptanceList'] === true ? { acceptanceList: true as const } : {}),
    ...heldClaim(v['claim']),
    etag: typeof v['etag'] === 'string' ? v['etag'].slice(0, 200) : null,
  };
}

/** A kept view read back: checked field by field; only areas of a shown class, and only their tasks. */
export function restoreView(raw: unknown): KeptView | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const view = r['view'] as Record<string, unknown> | undefined;
  if (typeof r['at'] !== 'string' || typeof view !== 'object' || view === null) return null;
  if (typeof view['rev'] !== 'string' || !Array.isArray(view['tasks']) || !Array.isArray(view['areas'])) return null;
  const areas: AreaInfo[] = [];
  for (const a of view['areas']) {
    if (typeof a !== 'object' || a === null) continue;
    const { name, dataClass } = a as Record<string, unknown>;
    if (isAreaName(name) && (dataClass === 'public' || dataClass === 'internal')) areas.push({ name, dataClass });
  }
  const shown = new Set(areas.map((a) => a.name));
  const tasks = view['tasks'].flatMap((raw) => {
    const t = brief(raw);
    if (t === null || !shown.has(t.area)) return [];
    // The plans it plays into: checked as the parser checks them, only of areas that may stay on the phone.
    const touches = touchesOf((raw as Record<string, unknown>)['touches'], (a) => shown.has(a));
    return [touches.length > 0 ? { ...t, touches } : t];
  });
  const plans = (Array.isArray(view['plans']) ? view['plans'] : []).flatMap((p) => {
    if (typeof p !== 'object' || p === null) return [];
    const { id, title } = p as Record<string, unknown>;
    return isTaskId(id) && shown.has(id.split('/')[0]!) && typeof title === 'string' ? [{ id, title: title.slice(0, 500) }] : [];
  });
  const hidden = Number.isInteger(view['hiddenAreas']) ? Math.max(0, view['hiddenAreas'] as number) : 0;
  // A copy kept before the counts and the picks were kept has neither: then the view shows none, never a guess.
  const counts = statusCounts(view['counts']);
  const next = (Array.isArray(view['next']) ? view['next'] : []).flatMap((p) => {
    const pick = restorePick(p);
    return pick && shown.has(pick.area) ? [pick] : [];
  }).slice(0, MAX_NEXT);
  const kept: KeptView = { at: r['at'], view: { rev: view['rev'].slice(0, 200), tasks, areas, hiddenAreas: hidden, counts, next, plans } };
  if (r['from'] === 'file') kept.from = 'file';
  if (typeof r['readAt'] === 'string') kept.readAt = r['readAt'];
  if (Array.isArray(r['meetings'])) {
    kept.meetings = r['meetings'].slice(0, MAX_MEETINGS).flatMap((m) => restoreMeeting(m, shown) ?? []);
  }
  return kept;
}

function restorePick(value: unknown): NextPick | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (!isTaskId(v['id']) || typeof v['title'] !== 'string' || v['area'] !== v['id'].slice(0, v['id'].indexOf('/'))) return null;
  return {
    id: v['id'],
    area: v['area'],
    title: v['title'].slice(0, 500),
    status: (STATUSES as readonly unknown[]).includes(v['status']) ? (v['status'] as Status) : null,
    prio: Number.isInteger(v['prio']) ? (v['prio'] as number) : null,
  };
}

/** The lists as last read: only what an entry needs to be written without the PC. Never an entry, never a private list. */
export interface KeptLists {
  at: string;
  lists: { id: string; title: string }[];
}

/** Kept lists read back, each checked. */
export function restoreLists(raw: unknown): KeptLists | null {
  const { at, lists } = (raw ?? {}) as Record<string, unknown>;
  if (typeof at !== 'string' || !Array.isArray(lists)) return null;
  return {
    at,
    lists: lists.slice(0, MAX_LISTS).flatMap((l) => {
      const { id, title } = (l ?? {}) as Record<string, unknown>;
      return isListId(id) && typeof title === 'string' ? [{ id, title: title.slice(0, 500) }] : [];
    }),
  };
}

/** The kept lists in IndexedDB. */
export function listStore(factory: IDBFactory | undefined, suffix = ''): CacheStore<KeptLists> {
  const store = indexedDbStore<KeptLists>(factory, { db: `${DB}-lists${suffix}`, store: 'lists', key: 'last', valid: (v): v is KeptLists => restoreLists(v) !== null });
  return { load: async () => restoreLists(await store.load()), save: (v) => store.save(v), clear: () => store.clear() };
}

/** One working order as last read: the document as its view checked it, which checks it again (`workOrder.ts`). */
export interface KeptOrder {
  area: string;
  variant: string;
  at: string;
  doc: unknown;
}

/** The working orders as last read, the newest first: only of areas that were shown then. */
export interface KeptOrders {
  orders: KeptOrder[];
}

/** Kept orders read back: each with its area and its time; the document itself is checked by the view that draws it. */
export function restoreOrders(raw: unknown): KeptOrders | null {
  const { orders } = (raw ?? {}) as Record<string, unknown>;
  if (!Array.isArray(orders)) return null;
  return {
    orders: orders.flatMap((o) => {
      const { area, variant, at, doc } = (o ?? {}) as Record<string, unknown>;
      return isAreaName(area) && typeof variant === 'string' && typeof at === 'string' ? [{ area, variant, at, doc }] : [];
    }),
  };
}

/** The kept working orders in IndexedDB. */
export function orderStore(factory: IDBFactory | undefined, suffix = ''): CacheStore<KeptOrders> {
  const store = indexedDbStore<KeptOrders>(factory, { db: `${DB}-orders${suffix}`, store: 'orders', key: 'last', valid: (v): v is KeptOrders => restoreOrders(v) !== null });
  return { load: async () => restoreOrders(await store.load()), save: (v) => store.save(v), clear: () => store.clear() };
}

/** How long a kept list is shown without the hub (MOB-08): after that it is deleted, not shown as if it still held. */
export const MAX_KEPT_MS = 14 * 24 * 60 * 60 * 1000;

/** Is the kept list young enough to show? A time that cannot be read, or one in the future, is not. */
export function isFresh(kept: { at: string }, now: Date): boolean {
  return freshAt(Date.parse(kept.at), now);
}

/** The same for a time in milliseconds. */
export function freshAt(at: number, now: Date): boolean {
  const age = now.getTime() - at;
  return age >= -5 * 60 * 1000 && age <= MAX_KEPT_MS;
}

function isKept(value: unknown): value is KeptView {
  return restoreView(value) !== null;
}

/** The kept view in IndexedDB; every failure is a miss (the page then shows "no copy"). */
export function viewStore(factory: IDBFactory | undefined, suffix = ''): CacheStore<KeptView> {
  const store = indexedDbStore<KeptView>(factory, { db: `${DB}-view${suffix}`, store: 'view', key: 'last', valid: isKept });
  return {
    load: async () => restoreView(await store.load()),
    save: (value) => store.save(value),
    clear: () => store.clear(),
  };
}

/** The queue in IndexedDB. */
export function queueStore(factory: IDBFactory | undefined, suffix = ''): QueueStore {
  const store = indexedDbStore<unknown[]>(factory, {
    db: `${DB}-queue${suffix}`,
    store: 'queue',
    key: 'items',
    valid: (v): v is unknown[] => Array.isArray(v),
  });
  return {
    load: () => store.load(),
    save: (items) => store.save(items),
    clear: () => store.clear(),
  };
}

/** The draft of the capture form in IndexedDB (its files in their own store, see `attach.ts`); checked when read. */
export function draftStore(factory: IDBFactory | undefined, suffix = ''): CacheStore<KeptDraft> {
  const store = indexedDbStore<KeptDraft>(factory, {
    db: `${DB}-draft${suffix}`,
    store: 'draft',
    key: 'form',
    valid: (v): v is KeptDraft => restoreDraft(v) !== null,
  });
  return {
    load: async () => restoreDraft(await store.load()),
    save: (value) => store.save(value),
    clear: () => store.clear(),
  };
}

/** Memory only (tests, and a phone whose storage refuses). */
export function memoryStore<T>(): CacheStore<T> & { value: T | null } {
  const box: CacheStore<T> & { value: T | null } = {
    value: null,
    load: async () => box.value,
    save: async (v) => {
      box.value = v;
    },
    clear: async () => {
      box.value = null;
    },
  };
  return box;
}
