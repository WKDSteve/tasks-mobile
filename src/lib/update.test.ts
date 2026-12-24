import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { builtFiles, isOther } from './update';

vi.mock('../views/UpdateNotice.svelte', () => ({ default: {} }));

const page = (script: string, style = 'index-BAHNljgr.css') =>
  `<!doctype html><script type="module" src="./assets/${script}"></script><link rel="stylesheet" href="./assets/${style}">`;

describe('whether the hub serves another page', () => {
  const running = ['index-B27zImQq.js', 'index-BAHNljgr.css', 'Lists-DQ1xPaPf.css'];

  it('reads the built files a page names, also a hash with - and _', () => {
    expect(builtFiles(page('index-D3_9k-2x.js'))).toEqual(['index-D3_9k-2x.js', 'index-BAHNljgr.css']);
  });

  it('is the same page while it names nothing new, whatever else was loaded since', () => {
    expect(isOther(page('index-B27zImQq.js'), running)).toBe(false);
  });

  it('is another one with another script, and with another style alone', () => {
    expect(isOther(page('index-XXXXXXXX.js'), running)).toBe(true);
    expect(isOther(page('index-B27zImQq.js', 'index-YYYYYYYY.css'), running)).toBe(true);
  });

  it('takes a page without built files for no version, and says nothing on a dev page', () => {
    expect(isOther('<title>502 Bad Gateway</title>', running)).toBe(false);
    expect(isOther(page('index-XXXXXXXX.js'), [])).toBe(false);
  });
});

describe('what is typed and kept over the reload', () => {
  let held: Map<string, string>;
  const fresh = async () => {
    vi.resetModules();
    return { kept: await import('./keptTyped'), typed: await import('./typed.svelte') };
  };
  beforeEach(() => {
    held = new Map();
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => held.get(k) ?? null,
      setItem: (k: string, v: string) => void held.set(k, v),
      removeItem: (k: string) => void held.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('gives the texts and the open form back once, and leaves nothing in the storage', async () => {
    const a = await fresh();
    a.typed.setLine('work/M1', 'ask about the gate');
    Object.assign(a.typed.pointReason, { path: 'p', key: '1.2', state: 'seen', text: 'known' });
    a.kept.keepsForm('contact', () => ({ area: 'garden', name: 'Cora' }));
    expect(a.kept.keepTyped(a.kept.typedNow())).toBe(true);

    const b = await fresh();
    expect(held.size).toBe(0);
    expect(b.typed.lineFor('work/M1')).toBe('ask about the gate');
    expect(b.typed.pointReason).toEqual({ path: 'p', key: '1.2', state: 'seen', text: 'known' });
    // A second reload before the form was opened again keeps it too.
    expect(b.kept.typedNow()['contact']).toEqual({ area: 'garden', name: 'Cora' });
    expect(b.kept.takeKept('contact', { area: '', name: '', org: '' })).toEqual({ area: 'garden', name: 'Cora', org: '' });
    expect(b.kept.takeKept('contact', { area: '', name: '', org: '' })).toEqual({ area: '', name: '', org: '' });
  });

  it('writes nothing when nothing is typed, and a closed form is not kept', async () => {
    const { kept } = await fresh();
    kept.keepsForm('contact', () => ({ name: 'Cora' }))();
    kept.keepTyped(kept.typedNow());
    expect(held.size).toBe(0);
  });

  it('takes nothing of another shape out of the storage', async () => {
    held.set('tasks-mobile-typed', JSON.stringify({ minutesLine: { meeting: 3, text: ['x'] }, pointReason: { state: 'done', text: 'r' }, contact: 'no' }));
    const { kept, typed } = await fresh();
    expect(typed.minutesLine).toEqual({ meeting: '', text: '' });
    expect(typed.pointReason.state).toBeNull();
    expect(kept.takeKept('contact', { name: '' })).toEqual({ name: '' });
    held.set('tasks-mobile-typed', '{broken');
    await expect(fresh()).resolves.toBeDefined();
  });

  it('says when the storage takes nothing', async () => {
    const { kept } = await fresh();
    vi.stubGlobal('sessionStorage', { setItem: () => { throw new Error('full'); } });
    expect(kept.keepTyped({ contact: { name: 'Cora' } })).toBe(false);
  });

  it('would lose a typed text that is shown and not kept', async () => {
    const { wouldLose } = (await fresh()).kept;
    const field = (value: string, isConnected = true) => ({ value, isConnected });
    expect(wouldLose([field('known')], [])).toBe(true);
    expect(wouldLose([field('known')], ['known'])).toBe(false);
    expect(wouldLose([field(' '), field('gone', false)], [])).toBe(false);
  });
});
