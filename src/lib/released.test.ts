import { describe, expect, it } from 'vitest';
import { covers, foreignRows, keepText, keptReleased, readReleased, releasedQuery, safeLink } from './released';
import { MEETING_DAY_TEXTS } from './meetingDayTexts';

const DAY = '2026-12-29';
const NOW = new Date('2026-12-29T10:00:00Z');
const event = (over: Record<string, unknown> = {}) => ({ key: 'k1', date: DAY, all_day: false, start: '09:00', end: '09:30', title: 'Standup', link: 'https://meet.example.com/x', ...over });
const answer = (events: unknown[], over: Record<string, unknown> = {}) => ({ kind: 'hub.calendar_released', from: DAY, to: '2027-01-11', sources: [{ id: 's1', name: 'Outlook', ok: true, read_at: null, events, ...over }] });

describe('the released calendars of other programs', () => {
  it('asks for today and the next days, in the zone of the phone', () => {
    expect(releasedQuery(DAY, 'Europe/Berlin')).toBe('from=2026-12-29&to=2027-01-11&tz=Europe%2FBerlin');
  });

  it('takes of an answer only what it shows', () => {
    const read = readReleased(answer([event({ description: 'SECRET-MARKER', people: ['SECRET-MARKER'] })], { path: 'SECRET-MARKER' }))!;
    expect(JSON.stringify(read)).not.toContain('SECRET-MARKER');
    expect(read.sources[0]!.events).toEqual([event()]);
    for (const other of [null, [], { kind: 'tasks.meetings' }, { ...answer([]), from: 'x' }, { ...answer([]), sources: {} }]) expect(readReleased(other)).toBeNull();
  });

  it('takes a calendar once', () => {
    const twice = answer([event()]);
    twice.sources.push(twice.sources[0]!);
    expect(readReleased(twice)!.sources).toHaveLength(1);
  });

  it('leaves out an event without a day or a time, and an end that is none', () => {
    const events = readReleased(answer([event({ date: 'x' }), event({ start: '25:00' }), event({ start: null }), event({ key: 'a', end: '08:00' }), event({ key: 'b', end: '24:00' }), null]))!.sources[0]!.events;
    expect(events.map((e) => [e.key, e.end])).toEqual([
      ['a', null],
      ['b', '24:00'],
    ]);
  });

  it('opens https addresses only, and none with a user in it', () => {
    expect(safeLink('https://example.com/a')).toBe('https://example.com/a');
    for (const bad of ['http://example.com', 'javascript:alert(1)', 'https://u:p@example.com', 'https://u@example.com', 'x', 1, null]) expect(safeLink(bad)).toBeNull();
  });

  it('gives the events of a day, the all-day ones first, and one key once', () => {
    const read = readReleased(answer([event({ key: 'late', start: '15:00', end: null }), event(), event({ title: 'Again' }), event({ key: 'day', all_day: true }), event({ key: 'other', date: '2026-12-30' })]))!;
    const rows = foreignRows(read, DAY);
    expect(rows.map((r) => [r.id, r.top, r.till, r.source])).toEqual([
      ['s1/day', null, null, 'Outlook'],
      ['s1/k1', 540, 570, 'Outlook'],
      ['s1/late', 900, null, 'Outlook'],
    ]);
    expect([covers(read, DAY), covers(read, '2026-12-28'), covers(read, '2027-01-12')]).toEqual([true, false, false]);
  });

  it('reads back what it kept for 14 days, in the same time zone', () => {
    const kept = { at: NOW.getTime(), zone: 'Europe/Berlin', read: readReleased(answer([event()]))! };
    const text = keepText(kept);
    expect(keptReleased(text, NOW, 'Europe/Berlin')).toEqual(kept);
    expect(keptReleased(text, NOW, 'Asia/Tokyo')).toBeNull();
    expect(keptReleased(text, new Date('2027-01-13T10:00:00Z'), 'Europe/Berlin')).toBeNull();
    for (const bad of [null, '', '{}', `${NOW.getTime()} {`, `${NOW.getTime()} {"zone":"Europe/Berlin"}`]) expect(keptReleased(bad, NOW, 'Europe/Berlin')).toBeNull();
    // a link put into the storage by somebody else is judged again
    expect(keptReleased(text.replace('https://meet.example.com/x', 'javascript:alert(1)'), NOW, 'Europe/Berlin')!.read.sources[0]!.events[0]!.link).toBeNull();
  });

  it('has its texts in both languages', () => {
    expect(Object.keys(MEETING_DAY_TEXTS.de).sort()).toEqual(Object.keys(MEETING_DAY_TEXTS.en).sort());
  });
});
