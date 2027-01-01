import { describe, expect, it } from 'vitest';
import { App, type AppDeps, type Screen } from './app.svelte';
import { AREAS, hashOfPlace, placeFromHash, placeNamed, placeOf, screenOf, TARGETS, toneOf } from './areas';
import { FakeSource } from './fakeSource';
import { memoryStore } from './storage';

function app(prefs = new Map<string, string>(), fake = new FakeSource()): App {
  const deps: AppDeps = {
    source: () => fake,
    device: { pair: async () => 'token', login: async () => ({ kind: 'session', token: 'token' }), forget: async () => {}, confirm: async () => 'ok', canConfirm: async () => true },
    fake: true,
    viewStore: memoryStore(),
    queueStore: memoryStore(),
    now: () => new Date(),
    newId: () => '00000000-0000-4000-8000-000000000001',
    prefs: { get: (k) => prefs.get(k) ?? null, set: (k, v) => void prefs.set(k, v) },
  };
  return new App(deps);
}

describe('the table of the areas', () => {
  it('names every screen once and keeps each bar at four, so that the queue is the fifth', () => {
    const screens = AREAS.flatMap((a) => TARGETS[a].flatMap(([, ...s]) => s));
    expect(new Set(screens).size).toBe(screens.length);
    for (const area of AREAS) expect(TARGETS[area].length).toBeLessThanOrEqual(4);
    for (const none of ['task', 'queue', 'device', 'pair'] satisfies Screen[]) expect(placeOf(none)).toBeNull();
  });

  it('reads and writes the address of a target, and leaves everything else', () => {
    for (const area of AREAS)
      for (const [view] of TARGETS[area]) {
        expect(placeFromHash(hashOfPlace({ area, view }, '')!)).toEqual({ area, view });
        expect(placeOf(screenOf({ area, view }))).toEqual({ area, view });
      }
    expect(placeFromHash('#area=office')).toEqual({ area: 'office', view: 'day' });
    expect(placeFromHash('#area=office&view=paths')).toEqual({ area: 'office', view: 'day' });
    for (const none of ['', '#view=day', '#area=__proto__', '#file=x.pdf']) expect(placeFromHash(none)).toBeNull();
    expect(placeNamed(null)).toBeNull();
    // A pairing link in the address is never written over.
    expect(hashOfPlace({ area: 'tasks', view: 'today' }, '#pair=0123456789abcdef')).toBeNull();
  });
});

describe('the area of the page', () => {
  it('is remembered, and a task or the queue leaves it', async () => {
    const prefs = new Map<string, string>();
    const a = app(prefs);
    await a.start(null);
    a.goToArea('office');
    expect([a.screen, a.area]).toEqual(['meetingday', 'office']);
    a.screen = 'queue';
    expect(a.area).toBe('office');

    const b = app(prefs);
    b.startAt(null);
    expect(b.screen).toBe('meetingday');
    await b.start(null);
    b.arrive();
    await expect.poll(() => b.dayMeetings).not.toBeNull();
    expect(b.area).toBe('office');
  });

  it('starts where the address says, before what was remembered, and stays where a person went meanwhile', async () => {
    const prefs = new Map([['tasks-mobile.area', 'office']]);
    const a = app(prefs);
    a.startAt({ area: 'learn', view: 'paths' });
    await a.start(null);
    a.arrive();
    await expect.poll(() => a.paths).not.toBeNull();
    expect(a.screen).toBe('paths');

    const b = app(prefs);
    b.startAt({ area: 'learn', view: 'paths' });
    const started = b.start(null);
    b.screen = 'capture';
    await started;
    b.arrive();
    expect(b.screen).toBe('capture');
  });

  it('offers nothing the hub does not have, and opens the nearest instead', async () => {
    const a = app();
    await a.start(null);
    a.capabilities = [];
    expect(a.targetsOf('learn')).toEqual([]);
    expect(a.targetsOf('office')).toEqual(['day', 'meetings', 'contacts']);
    a.goTo({ area: 'office', view: 'clock' });
    expect(a.screen).toBe('meetingday');
    a.goTo({ area: 'learn', view: 'map' });
    expect(a.screen).toBe('today');
  });
});

describe('whose colour a screen has', () => {
  it('is that of its area; the start page and the lists have one of their own, the queue and the device none', () => {
    for (const area of AREAS) {
      for (const [, ...screens] of TARGETS[area]) {
        for (const screen of screens) {
          const own = screen === 'today' ? 'start' : screen === 'checklists' || screen === 'checklist' ? 'lists' : area;
          expect(toneOf(screen), screen).toBe(own);
        }
      }
    }
    expect(toneOf('task')).toBe('tasks');
    for (const screen of ['queue', 'device', 'pair'] as const) expect(toneOf(screen), screen).toBe('plain');
  });
});
