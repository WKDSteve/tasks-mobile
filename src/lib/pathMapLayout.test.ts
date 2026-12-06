import { describe, expect, it } from 'vitest';
import { BOX, clipText, layoutPathMap, mapTitles } from './pathMapLayout';
import type { PathBrief, PathMapData } from './types';

function path(id: string, more: Partial<PathBrief> = {}): PathBrief {
  return {
    id,
    area: id.split('/')[0]!,
    title: `T ${id.split('/')[1]}`,
    status: 'doing',
    summary: '',
    icon: null,
    progress: { learned: 0, seen: 0, dropped: 0, open: 1, blocked: 0, total: 1 },
    xp: null,
    level: null,
    etag: null,
    stage: 'idle',
    project: null,
    requires: [],
    waitingOn: [],
    ...more,
  };
}

const data = (paths: PathBrief[], more: Partial<PathMapData> = {}): PathMapData => ({ paths, partial: false, cycles: [], doneProjects: [], ...more });
const lay = (d: PathMapData, hideDone = false) => layoutPathMap(d, mapTitles(d, [{ id: 'a/proj', title: 'Projekt' }]), hideDone);

describe('the competence map drawn', () => {
  it('puts a path one row below the longest chain it builds on, with an arrow per requirement', () => {
    const d = data([
      path('a/c', { stage: 'done' }),
      path('a/rust', { requires: [{ id: 'a/c', gate: 'hard', kind: 'path', met: true }] }),
      path('a/os', {
        requires: [
          { id: 'a/rust', gate: 'hard', kind: 'path', met: false },
          { id: 'a/c', gate: 'soft', kind: 'path', met: true },
        ],
      }),
    ]);
    const map = lay(d);
    const row = (id: string) => map.boxes.find((b) => b.key === `p:${id}`)!.row;
    expect([row('a/c'), row('a/rust'), row('a/os')]).toEqual([0, 1, 2]);
    expect(map.edges.map((e) => [e.from, e.to, e.gate, e.met, e.bad])).toEqual([
      ['p:a/c', 'p:a/rust', 'hard', true, false],
      ['p:a/rust', 'p:a/os', 'hard', false, false],
      ['p:a/c', 'p:a/os', 'soft', true, false],
    ]);
    expect(map.height).toBe(16 * 2 + 3 * BOX.h + 2 * 52);
    // Each arrow leaves the bottom of its requirement and ends at the top of the path.
    const c = map.boxes.find((b) => b.key === 'p:a/c')!;
    expect(map.edges[0]!.d.startsWith(`M${c.x + BOX.w / 2} ${c.y + BOX.h}`)).toBe(true);
    // Two arrows into one box end apart on its top edge.
    const os = map.boxes.find((b) => b.key === 'p:a/os')!;
    const ends = map.edges.filter((e) => e.to === 'p:a/os').map((e) => e.d.split(' ').slice(-2).join(' '));
    expect(new Set(ends).size).toBe(2);
    for (const end of ends) expect(end.endsWith(` ${os.y}`)).toBe(true);
  });

  it('draws a requirement the phone may not see as a neutral box of its own, without title or id', () => {
    const d = data([
      path('a/x', { requires: [{ id: null, gate: 'soft', kind: 'path', met: false }] }),
      path('a/y', { requires: [{ id: null, gate: 'hard', kind: 'path', met: false }] }),
    ]);
    const map = lay(d);
    const hidden = map.boxes.filter((b) => b.kind === 'hidden');
    expect(hidden).toHaveLength(2);
    for (const h of hidden) {
      expect(h.title).toBe('');
      expect(h.path).toBeNull();
      expect(h.row).toBe(0);
    }
    expect(map.boxes.find((b) => b.key === 'p:a/x')!.softOpen).toBe(true);
  });

  it('names a required project by its title and a requirement that names nothing by its id', () => {
    const d = data([
      path('a/x', {
        requires: [
          { id: 'a/proj', gate: 'hard', kind: 'project', met: false },
          { id: 'a/gone', gate: 'hard', kind: 'unknown', met: false },
        ],
      }),
    ]);
    const map = lay(d);
    expect(map.boxes.filter((b) => b.kind !== 'path').map((b) => [b.kind, b.title])).toEqual([
      ['project', 'Projekt'],
      ['unknown', 'a/gone'],
    ]);
  });

  it('leaves finished paths out when they are hidden, with no arrow to them', () => {
    const d = data([path('a/c', { stage: 'done' }), path('a/rust', { requires: [{ id: 'a/c', gate: 'hard', kind: 'path', met: true }] })]);
    const map = lay(d, true);
    expect(map.boxes.map((b) => b.key)).toEqual(['p:a/rust']);
    expect(map.edges).toEqual([]);
    expect(map.boxes[0]!.row).toBe(0);
  });

  it('does not hang on a circle and draws its arrows red', () => {
    const d = data(
      [
        path('a/c1', { requires: [{ id: 'a/c2', gate: 'hard', kind: 'path', met: false }] }),
        path('a/c2', { requires: [{ id: 'a/c1', gate: 'hard', kind: 'path', met: false }] }),
      ],
      { cycles: [['a/c1', 'a/c2']] },
    );
    const map = lay(d);
    expect(map.boxes).toHaveLength(2);
    expect(map.boxes.every((b) => b.cycle)).toBe(true);
    expect(map.edges.every((e) => e.bad)).toBe(true);
    // A circle the engine did not name: laid out all the same, not red.
    const unnamed = lay(data(d.paths));
    expect(unnamed.boxes).toHaveLength(2);
    expect(unnamed.edges.some((e) => e.bad)).toBe(false);
  });

  it('keeps two boxes side by side within a phone of 360 px', () => {
    const map = lay(data([path('a/a'), path('a/b')]));
    expect(map.width).toBeLessThanOrEqual(360 - 2 * 8);
    expect(new Set(map.boxes.map((b) => b.row))).toEqual(new Set([0]));
  });

  it('orders a row by the place of what it builds on (fewer crossings)', () => {
    const d = data([
      path('a/l'),
      path('a/r'),
      path('a/onr', { requires: [{ id: 'a/r', gate: 'hard', kind: 'path', met: true }] }),
      path('a/onl', { requires: [{ id: 'a/l', gate: 'hard', kind: 'path', met: true }] }),
    ]);
    const map = lay(d);
    const x = (id: string) => map.boxes.find((b) => b.key === `p:${id}`)!.x;
    expect(x('a/onl')).toBeLessThan(x('a/onr'));
  });

  it('is empty without paths', () => {
    expect(lay(data([]))).toMatchObject({ boxes: [], edges: [], height: 0 });
  });

  it('names a requirement by its kind: broken or of another vault as unknown, a path not on the map as a path', () => {
    const d = data([
      path('a/x', {
        requires: [
          { id: null, gate: 'hard', kind: 'foreign', met: false },
          { id: null, gate: 'hard', kind: 'bad', met: false },
          { id: 'a/elsewhere', gate: 'soft', kind: 'path', met: false },
        ],
      }),
    ]);
    const map = layoutPathMap(d, new Map([['a/elsewhere', 'Anderswo']]), false);
    expect(map.boxes.filter((b) => b.kind !== 'path').map((b) => [b.kind, b.title])).toEqual([
      ['unknown', ''],
      ['unknown', ''],
      ['absent', 'Anderswo'],
    ]);
  });

  it('draws red every arrow whose ends share a circle, also of a path in two circles', () => {
    const d = data(
      [
        path('a/a', { requires: [{ id: 'a/x', gate: 'hard', kind: 'path', met: false }] }),
        path('a/x', {
          requires: [
            { id: 'a/a', gate: 'hard', kind: 'path', met: false },
            { id: 'a/b', gate: 'hard', kind: 'path', met: false },
          ],
        }),
        path('a/b', { requires: [{ id: 'a/x', gate: 'hard', kind: 'path', met: false }] }),
        path('a/c', { requires: [{ id: 'a/x', gate: 'soft', kind: 'path', met: true }] }),
      ],
      { cycles: [['a/a', 'a/x'], ['a/x', 'a/b']] },
    );
    const bad = new Map(lay(d).edges.map((e) => [`${e.from}>${e.to}`, e.bad] as const));
    expect(bad.get('p:a/b>p:a/x')).toBe(true);
    expect(bad.get('p:a/x>p:a/b')).toBe(true);
    expect(bad.get('p:a/x>p:a/a')).toBe(true);
    expect(bad.get('p:a/x>p:a/c')).toBe(false);
  });

  it('puts the box of a requirement right above the path that needs it, not in the first row', () => {
    const d = data([
      path('a/a'),
      path('a/b', { requires: [{ id: 'a/a', gate: 'hard', kind: 'path', met: true }] }),
      path('a/c', {
        requires: [
          { id: 'a/b', gate: 'hard', kind: 'path', met: true },
          { id: null, gate: 'soft', kind: 'path', met: false },
        ],
      }),
    ]);
    const map = lay(d);
    const c = map.boxes.find((b) => b.key === 'p:a/c')!;
    expect(c.row).toBe(2);
    expect(map.boxes.find((b) => b.kind === 'hidden')!.row).toBe(1);
    // Many hidden requirements spread over the rows of their paths instead of widening the first.
    expect(map.width).toBe(16 * 2 + 2 * BOX.w + 16);
  });

  it('draws a loop for a path that requires itself, and a path held twice once', () => {
    const self = path('a/s', { requires: [{ id: 'a/s', gate: 'hard', kind: 'path', met: false }] });
    const map = lay(data([self, self]));
    expect(map.boxes).toHaveLength(1);
    expect(map.edges).toHaveLength(1);
    const ys = [...map.edges[0]!.d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => Number(m[2]));
    expect(new Set(ys).size).toBeGreaterThan(2);
  });

  it('cuts a title by characters as a person counts them, never inside an emoji', () => {
    expect(clipText('kurz', 18)).toBe('kurz');
    // One grapheme of five code points (three people joined by U+200D), eight UTF-16 units.
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
    expect(clipText(`ab${family}cd`, 4)).toBe(`ab${family}…`);
    expect(clipText(`abc${family}`, 4)).toBe(`abc${family}`);
    expect(clipText('🦀🦀🦀🦀', 3)).toBe('🦀🦀…');
  });
});
