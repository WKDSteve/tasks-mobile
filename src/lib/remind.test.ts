import { describe, expect, it } from 'vitest';
import { isRemindPatch, remindPatch, remindText } from './remind';
import { restore } from './queue';
import { taskBrief } from './parse';
import { restoreView } from './storage';
import { translator } from './i18n';

describe('the patch of a reminder', () => {
  const none = { remind: null };
  const dayOnly = { remind: '2026-12-24' };
  const dayAt = { remind: '2026-12-24', remindAt: '09:30' };

  it('sets a day, and a day with a time', () => {
    expect(remindPatch(none, '2026-12-24', '')).toEqual({ remind: '2026-12-24' });
    expect(remindPatch(none, '2026-12-24', '07:05')).toEqual({ remind: '2026-12-24', remind_at: '07:05' });
  });

  it('changes only what changed', () => {
    expect(remindPatch(dayAt, '2026-12-25', '09:30')).toEqual({ remind: '2026-12-25' });
    expect(remindPatch(dayAt, '2026-12-24', '18:00')).toEqual({ remind_at: '18:00' });
    expect(remindPatch(dayOnly, '2026-12-24', '08:15')).toEqual({ remind_at: '08:15' });
    expect(remindPatch(dayAt, '2026-12-24', '09:30')).toEqual({});
  });

  it('takes the time away, and the day with its time', () => {
    expect(remindPatch(dayAt, '2026-12-24', '')).toEqual({ remind_at: null });
    expect(remindPatch(dayAt, '', '')).toEqual({ remind: null, remind_at: null });
    expect(remindPatch(dayOnly, '', '')).toEqual({ remind: null });
  });

  it('offers no time without a day: a time left in the form counts as none', () => {
    expect(remindPatch(none, '', '09:30')).toEqual({});
    expect(remindPatch(dayAt, '', '09:30')).toEqual({ remind: null, remind_at: null });
  });

  it('sends nothing of the wrong form', () => {
    expect(remindPatch(none, '24.12.2026', '')).toBeNull();
    expect(remindPatch(none, '2026-13-01', '')).toBeNull();
    expect(remindPatch(none, '2026-12-24', '9:30')).toBeNull();
    expect(remindPatch(none, '2026-12-24', '24:00')).toBeNull();
  });

  it('holds only the keys of a reminder, each of its form or null', () => {
    expect(isRemindPatch({ remind: '2026-12-24', remind_at: '09:30' })).toBe(true);
    expect(isRemindPatch({ remind: null })).toBe(true);
    expect(isRemindPatch({ remind_at: null })).toBe(true);
    expect(isRemindPatch({})).toBe(false);
    expect(isRemindPatch({ remind: 'tomorrow' })).toBe(false);
    expect(isRemindPatch({ remind_at: '930' })).toBe(false);
    expect(isRemindPatch({ remind: '2026-12-24', title: 'x' })).toBe(false);
    expect(isRemindPatch({ remind_to: ['a@example.org'] })).toBe(false);
  });
});

describe('a reminder under "Waiting"', () => {
  const t = translator('de');
  const day = (iso: string) => `[${iso}]`;

  it('says what the write sets or takes away', () => {
    expect(remindText(t, 'A', { remind: '2026-12-24', remind_at: '09:30' }, day)).toBe('A: Erinnerung am [2026-12-24] um 09:30');
    expect(remindText(t, 'A', { remind: '2026-12-24' }, day)).toBe('A: Erinnerung am [2026-12-24]');
    expect(remindText(t, 'A', { remind: null }, day)).toBe('A: Erinnerung entfernen');
    expect(remindText(t, 'A', { remind_at: '18:00' }, day)).toBe('A: Erinnerung um 18:00');
    expect(remindText(t, 'A', { remind_at: null }, day)).toBe('A: Uhrzeit der Erinnerung entfernen');
  });
});

describe('a reminder kept and read back', () => {
  const item = (op: unknown) => ({ clientOpId: 'id-00000091', op, scope: 'garden', label: 'R', queuedAt: '2026-01-01T00:00:00Z', state: 'waiting' });

  it('the queue keeps a reminder write with its version, and no other field through set', () => {
    expect(restore([item({ op: 'set', id: 'garden/a', patch: { remind: '2026-12-24', remind_at: '09:30' }, if_match: 'e1' })], null)).toHaveLength(1);
    expect(restore([item({ op: 'set', id: 'garden/a', patch: { remind: null }, if_match: 'e1' })], null)).toHaveLength(1);
    expect(restore([item({ op: 'set', id: 'garden/a', patch: { status: 'open' }, if_match: 'e1' })], null)).toHaveLength(1);
    expect(restore([item({ op: 'set', id: 'garden/a', patch: { status: 'open', remind: null }, if_match: 'e1' })], null)).toEqual([]);
    expect(restore([item({ op: 'set', id: 'garden/a', patch: { title: 'B' }, if_match: 'e1' })], null)).toEqual([]);
    expect(restore([item({ op: 'set', id: 'garden/a', patch: { remind: 'soon' }, if_match: 'e1' })], null)).toEqual([]);
  });

  it('reads the time of a reminder from the hub, and only of its form', () => {
    const entry = { id: 'garden/a', area: 'garden', title: 'A', status: 'open', remind: '2026-12-24', remind_at: '09:30', etag: 'e1' };
    expect(taskBrief(entry)).toMatchObject({ remind: '2026-12-24', remindAt: '09:30' });
    expect(taskBrief({ ...entry, remind_at: '9:30pm' })).not.toHaveProperty('remindAt');
    expect(taskBrief({ ...entry, remind_at: undefined })).not.toHaveProperty('remindAt');
  });

  it('keeps the time in the list kept for offline, and only of its form', () => {
    const view = (remindAt: unknown) => ({
      at: '2026-01-01T00:00:00Z',
      view: {
        rev: 'r1',
        tasks: [{ id: 'garden/a', area: 'garden', title: 'A', status: 'open', prio: null, due: null, remind: '2026-12-24', remindAt, openQuestions: 0, etag: 'e1' }],
        areas: [{ name: 'garden', dataClass: 'internal' }],
        hiddenAreas: 0,
      },
    });
    expect(restoreView(view('09:30'))?.view.tasks[0]).toMatchObject({ remindAt: '09:30' });
    expect(restoreView(view('evening'))?.view.tasks[0]).not.toHaveProperty('remindAt');
  });
});
