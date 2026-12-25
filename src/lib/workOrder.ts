// The working order of one area as the hub cut it for this phone (`tasks.work_order`, MOB-02): checked here again
// (MSEC-13), and kept as last read, so it can be looked at without the PC. The order, the reasons and what cannot be
// started are the engine's (MOB-05); this file orders nothing. Loaded with its view, not with the start of the page
// (tools/check-bundle-size.mjs).

import { isAreaName, isTaskId } from './parse';
import { isFresh, type KeptOrder, type KeptOrders } from './storage';

/** `default`: priority, then the place set by hand, then due day and value per effort; `quick`: the small gains first. */
export const VARIANTS = ['default', 'quick'] as const;
export type Variant = (typeof VARIANTS)[number];

/** Why a task cannot be started, as the engine names it; a code this page does not know is `unknown`. */
export const HELD_CODES = ['cycle', 'parked', 'decision', 'unknown_status', 'unknown_blocker', 'external', 'start', 'blocked'] as const;
export type HeldCode = (typeof HELD_CODES)[number];

export interface OrderEntry {
  id: string;
  /** The engine's words for the place (always English); absent: none given. */
  why?: string;
}

export interface OrderHeld {
  id: string;
  code: HeldCode | 'unknown';
  /** What it waits for, of the shown areas only. */
  waits_for: string[];
  /** It waits for something else too, which the phone may not know. */
  hidden: boolean;
}

/** The names of the fields are those of the hub's document: what is kept is read back by the same check. */
export interface WorkOrder {
  kind: 'tasks.work_order';
  area: string;
  variant: Variant;
  entries: OrderEntry[];
  held: OrderHeld[];
  partial: boolean;
}

/** The most tasks taken of one answer, and the most orders kept on the phone. */
export const MAX_ORDER = 2000;
export const MAX_KEPT_ORDERS = 20;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v.slice(0, MAX_ORDER) : []);

/**
 * `tasks.work_order` for the asked area and variant; null for anything else. Only tasks of the shown areas (`shown`),
 * each once.
 */
export function workOrder(doc: unknown, area: string, variant: Variant, shown: ReadonlySet<string>): WorkOrder | null {
  if (!isObj(doc) || doc['kind'] !== 'tasks.work_order' || doc['area'] !== area || doc['variant'] !== variant) return null;
  if (!isAreaName(area) || !shown.has(area) || !Array.isArray(doc['entries']) || !Array.isArray(doc['held'])) return null;
  const known = (id: unknown): id is string => isTaskId(id) && shown.has(id.split('/')[0] ?? '');
  const seen = new Set<string>();
  const once = (id: string): boolean => !seen.has(id) && seen.add(id) !== undefined;
  const entries = list(doc['entries']).flatMap((e): OrderEntry[] => {
    if (!isObj(e) || !known(e['id']) || !once(e['id'])) return [];
    const why = e['why'];
    return [{ id: e['id'], ...(typeof why === 'string' && why !== '' ? { why: why.slice(0, 500) } : {}) }];
  });
  const held = list(doc['held']).flatMap((h): OrderHeld[] => {
    if (!isObj(h) || !known(h['id']) || !once(h['id'])) return [];
    const code = HELD_CODES.find((c) => c === h['code']) ?? 'unknown';
    return [{ id: h['id'], code, waits_for: list(h['waits_for']).filter(known), hidden: h['hidden'] === true }];
  });
  const cut = doc['entries'].length > MAX_ORDER || doc['held'].length > MAX_ORDER;
  return { kind: 'tasks.work_order', area, variant, entries, held, partial: doc['partial'] === true || cut };
}

const same = (area: string, variant: Variant) => (k: KeptOrder): boolean => k.area === area && k.variant === variant;

/** The kept order of an area, checked as an answer of the hub is; null: none, too old (MOB-08), or not to be shown. */
export function keptOrder(
  kept: KeptOrders | null,
  area: string,
  variant: Variant,
  shown: ReadonlySet<string>,
  now: Date,
): { order: WorkOrder; at: string } | null {
  const one = kept?.orders.find(same(area, variant));
  if (!one || !isFresh(one, now)) return null;
  const order = workOrder(one.doc, area, variant, shown);
  return order && { order, at: one.at };
}

/** What is kept after `order` was read at `at`: it first, then the others, the oldest dropped. */
export function keepOrder(kept: KeptOrders | null, order: WorkOrder, at: string): KeptOrders {
  const others = (kept?.orders ?? []).filter((k) => !same(order.area, order.variant)(k));
  return { orders: [{ area: order.area, variant: order.variant, at, doc: order }, ...others].slice(0, MAX_KEPT_ORDERS) };
}

/** What was chosen last; it outlives the view while the page is open (back from a task opened here). */
export const choice: { area: string; variant: Variant; scroll: number } = { area: '', variant: 'default', scroll: 0 };
