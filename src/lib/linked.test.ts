import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chosenWay, chooseWay, forget, linked, load, loadedOf, stop, type Asked } from './linked.svelte';
import { isDrawing, isPicture, nameOf, noLoad, pageOf, placeOf, shownAs } from './linkedFiles';
import { MAX_PHONE_BYTES } from './recording';

const file = (link: string, size: number | null = 3) => ({ link, size, github: null });
const asked = (link: string): Asked => ({ owner: { kind: 'path', id: 'garden/rust' }, file: file(link), place: '', inText: false });
const gives = (type: string) => ({ recording: async () => new Response('abc', { headers: { 'Content-Type': type } }) });

describe('which file a link means', () => {
  it('takes a link with its place, and the two ways to write a space', () => {
    const files = [file('../Lit/A%20b.pdf'), file('assets/x.png')];
    expect(placeOf(files, '../Lit/A b.pdf#page=68')).toEqual({ file: files[0], place: 'page=68' });
    expect(placeOf(files, 'assets/x.png')).toEqual({ file: files[1], place: '' });
    expect(placeOf(files, '../Lit/other.pdf')).toBeNull();
    expect(placeOf(files, '%')).toBeNull();
    expect([nameOf(files[0]!), isPicture(files[0]!), isPicture(files[1]!)]).toEqual(['A b.pdf', false, true]);
    expect([pageOf('page=68'), pageOf('x=1&page=2'), pageOf('page=x'), pageOf('')]).toEqual([68, 2, null, null]);
  });

  it('says why a file cannot be loaded', () => {
    const here = { shell: false, live: true };
    expect(noLoad(file('a', 0), here)).toBeNull();
    expect(noLoad(file('a', null), here)).toBe('missing');
    expect(noLoad(file('a', MAX_PHONE_BYTES + 1), here)).toBe('too_large');
    expect(noLoad(file('a'), { ...here, live: false })).toBe('offline');
    expect(noLoad(file('a'), { ...here, shell: true })).toBe('no_way');
  });

  it('opens as a page only what runs no script', () => {
    expect(shownAs('application/pdf')).toEqual({ type: 'application/pdf', opens: true });
    expect(shownAs('text/plain; charset=utf-8')).toEqual({ type: 'text/plain;charset=utf-8', opens: true });
    expect([isDrawing('image/svg+xml; charset=utf-8'), isDrawing('image/png')]).toEqual([true, false]);
    for (const type of ['image/svg+xml', 'text/html', 'application/xhtml+xml', 'text/xml', '']) expect(shownAs(type), type).toEqual({ type: 'application/octet-stream', opens: false });
  });
});

describe('what is loaded', () => {
  const given: string[] = [];
  const back: string[] = [];
  beforeEach(() => {
    given.length = back.length = 0;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      given.push((blob as Blob).type);
      return `blob:${given.length}`;
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => void back.push(url));
  });
  afterEach(() => {
    forget();
    vi.restoreAllMocks();
  });
  const none = () => {};

  it('holds one book at a time and every picture, and gives all back when the text is left', async () => {
    expect(await load(gives('application/pdf'), asked('a.pdf'), none)).toBeNull();
    expect(await load(gives('image/png'), asked('assets/x.png'), none)).toBeNull();
    expect(loadedOf(asked('').owner, 'a.pdf')).toEqual({ url: 'blob:1', opens: true, picture: null });
    expect(await load(gives('text/html'), asked('b.html'), none)).toBeNull();
    expect(given).toEqual(['application/pdf', 'image/png', 'application/octet-stream']);
    expect(back).toEqual(['blob:1']);
    expect(loadedOf(asked('').owner, 'a.pdf')).toBeNull();
    linked.asked = asked('b.html');
    forget();
    expect(back.sort()).toEqual(['blob:1', 'blob:2', 'blob:3']);
    expect([linked.asked, Object.keys(linked.loaded)]).toEqual([null, []]);
  });

  it('says what went wrong, and a stopped reading leaves nothing behind', async () => {
    expect(await load({ recording: async () => new Response('', { status: 404 }) }, asked('a.pdf'), none)).toBe('missing');
    expect(await load({ recording: async () => Promise.reject(new Error('net')) }, asked('a.pdf'), none)).toBe('failed');
    let answer: (r: Response) => void = () => {};
    const reading = load({ recording: () => new Promise<Response>((resolve) => (answer = resolve)) }, asked('a.pdf'), none);
    stop(asked('a.pdf'));
    answer(new Response('abc'));
    expect(await reading).toBe('gone');
    expect([given, Object.keys(linked.loaded)]).toEqual([[], []]);
  });
});

describe('the remembered choice', () => {
  const kept = new Map<string, string>();
  beforeEach(() => {
    kept.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('asks until another way is chosen, and for a value it does not know', () => {
    expect(chosenWay()).toBe('ask');
    expect([chooseWay('load'), chosenWay()]).toEqual([true, 'load']);
    expect([chooseWay('ask'), chosenWay(), kept.size]).toEqual([true, 'ask', 0]);
    kept.set('tasks-mobile-linked-files', 'always');
    expect(chosenWay()).toBe('ask');
  });
});
