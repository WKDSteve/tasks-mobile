import { describe, expect, it } from 'vitest';
import type { KeptOrders } from './storage';
import { restoreOrders } from './storage';
import { HELD_CODES, keepOrder, keptOrder, MAX_KEPT_ORDERS, MAX_ORDER, workOrder } from './workOrder';
import { WORK_ORDER_TEXTS } from './workOrderTexts';

const shown = new Set(['garden', 'kitchen']);
const doc = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  kind: 'tasks.work_order',
  area: 'garden',
  variant: 'default',
  entries: [{ id: 'garden/a', why: 'prio 1' }, { id: 'garden/b' }],
  held: [{ id: 'garden/c', code: 'blocked', waits_for: ['garden/a'] }],
  partial: false,
  ...over,
});
const now = new Date('2026-01-10T00:00:00Z');

describe('the working order as the hub sends it', () => {
  it('keeps the order of the engine and drops what is of no shown area, no id, or named twice', () => {
    const order = workOrder(
      doc({
        entries: [{ id: 'garden/b', why: 7 }, { id: 'secret/x' }, { id: 'garden/a', why: 'prio 1' }, { id: 'garden/b' }, 'x', { id: '../a' }],
        held: [
          { id: 'garden/c', code: 'external', waits_for: ['secret/x', 'kitchen/k', 4], hidden: true },
          { id: 'secret/y', code: 'parked' },
          { id: 'garden/a', code: 'parked' },
          { id: 'garden/d', code: 'new_reason' },
        ],
      }),
      'garden',
      'default',
      shown,
    );
    expect(order?.entries).toEqual([{ id: 'garden/b' }, { id: 'garden/a', why: 'prio 1' }]);
    expect(order?.held).toEqual([
      { id: 'garden/c', code: 'external', waits_for: ['kitchen/k'], hidden: true },
      { id: 'garden/d', code: 'unknown', waits_for: [], hidden: false },
    ]);
  });

  it('is null for another document, another area or variant, and an area that is not shown', () => {
    expect(workOrder(doc(), 'garden', 'default', shown)).not.toBeNull();
    for (const bad of [null, [], doc({ kind: 'tasks.next' }), doc({ area: 'kitchen' }), doc({ variant: 'quick' }), doc({ entries: null }), doc({ held: {} })]) {
      expect(workOrder(bad, 'garden', 'default', shown)).toBeNull();
    }
    expect(workOrder(doc(), 'garden', 'default', new Set(['kitchen']))).toBeNull();
  });

  it('says that something is missing when the list is longer than it takes', () => {
    const entries = Array.from({ length: MAX_ORDER + 1 }, (_, i) => ({ id: `garden/t${i}` }));
    const order = workOrder(doc({ entries }), 'garden', 'default', shown);
    expect([order?.entries.length, order?.partial]).toEqual([MAX_ORDER, true]);
  });

  it('has a sentence for every reason in both languages', () => {
    for (const texts of Object.values(WORK_ORDER_TEXTS)) for (const code of HELD_CODES) expect(texts[`held.${code}`]).toBeTruthy();
  });
});

describe('the kept working orders', () => {
  const order = workOrder(doc(), 'garden', 'default', shown)!;

  it('are read back as they were kept, by area and variant', () => {
    const kept = restoreOrders(JSON.parse(JSON.stringify(keepOrder(null, order, '2026-01-09T00:00:00Z'))));
    expect(keptOrder(kept, 'garden', 'default', shown, now)).toEqual({ order, at: '2026-01-09T00:00:00Z' });
    expect(keptOrder(kept, 'garden', 'quick', shown, now)).toBeNull();
    expect(keptOrder(kept, 'kitchen', 'default', shown, now)).toBeNull();
  });

  it('are not shown when too old, of an area no longer shown, or changed in the store', () => {
    const old = keepOrder(null, order, '2025-12-01T00:00:00Z');
    expect(keptOrder(old, 'garden', 'default', shown, now)).toBeNull();
    const kept = keepOrder(null, order, '2026-01-09T00:00:00Z');
    expect(keptOrder(kept, 'garden', 'default', new Set(['kitchen']), now)).toBeNull();
    const broken: KeptOrders = { orders: [{ ...kept.orders[0]!, doc: { kind: 'x' } }] };
    expect(keptOrder(broken, 'garden', 'default', shown, now)).toBeNull();
    expect(restoreOrders({ orders: [{ area: '..', variant: 'default', at: 'x' }, null] })).toEqual({ orders: [] });
    expect(restoreOrders([])).toBeNull();
  });

  it('hold each area and variant once, the newest first, and not more than a few', () => {
    let kept: KeptOrders | null = null;
    for (let i = 0; i <= MAX_KEPT_ORDERS; i += 1) kept = keepOrder(kept, { ...order, area: `a${i}` }, 'x');
    expect([kept?.orders.length, kept?.orders[0]?.area]).toEqual([MAX_KEPT_ORDERS, `a${MAX_KEPT_ORDERS}`]);
    kept = keepOrder(kept, { ...order, area: 'a5' }, 'y');
    expect(kept.orders.filter((o) => o.area === 'a5')).toEqual([expect.objectContaining({ at: 'y' })]);
  });
});
