import { describe, expect, it } from 'vitest';
import { keptMeeting, restoreView } from './storage';

const meeting = { id: 'garden/talk', area: 'garden', title: 'Talk', status: 'planned', date: '2026-12-01', time: '09:00', end: null, allDay: false, startsAt: '2026-12-01T09:00', endsAt: null, tz: null, zoned: null, location: 'Shed', online: 'https://meet.example/x', onlineService: 'x', icon: null };
const kept = (meetings: unknown[]) => ({ at: '2026-12-01T08:00:00Z', view: { rev: 'r', tasks: [], areas: [{ name: 'garden', dataClass: 'public' }] }, meetings });

describe('the meetings kept on the phone', () => {
  it('keep what the day shows, never the address to join, and only of a shown area', () => {
    expect(keptMeeting(meeting)).toMatchObject({ online: null, onlineService: null, location: 'Shed' });
    const back = restoreView(kept([meeting, { ...meeting, id: 'vault/secret', area: 'vault' }, { ...meeting, date: 'soon' }, 'x']))!.meetings!;
    expect(back).toEqual([{ ...meeting, online: null, onlineService: null }]);
  });
});
