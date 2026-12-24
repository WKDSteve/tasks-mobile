import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { atRest, hintDue, hintSeen, isAuto, justTaken, mayTry, setAuto } from './autoUpdate';
import { emptyForm } from './capture';

describe('update automatically', () => {
  let held: Map<string, string>;
  beforeEach(() => {
    held = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => held.get(k) ?? null,
      setItem: (k: string, v: string) => void held.set(k, v),
      removeItem: (k: string) => void held.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is off until it is chosen, and off again leaves nothing behind', () => {
    expect(isAuto()).toBe(false);
    expect(setAuto(true)).toBe(true);
    expect(isAuto()).toBe(true);
    setAuto(false);
    expect(held.size).toBe(0);
  });

  it('is named once, and not where it is chosen already', () => {
    expect(hintDue()).toBe(true);
    setAuto(true);
    expect(hintDue()).toBe(false);
    setAuto(false);
    hintSeen();
    expect(hintDue()).toBe(false);
  });

  it('tries each version once and knows the page it took', () => {
    expect(mayTry('a.js a.css')).toBe(true);
    expect(mayTry('a.js a.css')).toBe(false);
    expect(justTaken(['old.js', 'a.css'])).toBe(false);
    expect(mayTry('a.js a.css')).toBe(false);
    expect(justTaken(['a.js', 'a.css', 'Lists.css'])).toBe(true);
    expect(justTaken(['a.js', 'a.css'])).toBe(false);
    expect(mayTry('b.js a.css')).toBe(true);
  });

  it('takes nothing by itself in a browser that keeps nothing', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('full'); } });
    expect(mayTry('a.js')).toBe(false);
    expect(setAuto(true)).toBe(false);
  });

  it('waits while anything is going on', () => {
    const calm = { screen: 'today', busy: false, form: emptyForm(), pending: [{ state: 'waiting' }] } as unknown as Parameters<typeof atRest>[0];
    const but = (over: object) => ({ ...calm, ...over }) as typeof calm;
    expect(atRest(calm, {}, false)).toBe(true);
    expect(atRest(calm, {}, true)).toBe(false);
    expect(atRest(calm, { contact: { name: '' } }, false)).toBe(false);
    expect(atRest(but({ screen: 'task' }), {}, false)).toBe(false);
    expect(atRest(but({ busy: true }), {}, false)).toBe(false);
    expect(atRest(but({ form: { ...emptyForm(), title: 'Half' } }), {}, false)).toBe(false);
    expect(atRest(but({ pending: [{ state: 'sending' }] }), {}, false)).toBe(false);
  });
});
