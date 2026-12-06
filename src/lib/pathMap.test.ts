import { describe, expect, it } from 'vitest';
import { describeRow, needKind, needName, pathMapList } from './pathMap';
import { mapTranslator } from './pathMapTexts';
import type { PathBrief, PathMapData } from './types';

function path(id: string, more: Partial<PathBrief> = {}): PathBrief {
  return {
    id,
    area: id.split('/')[0]!,
    title: `T ${id.split('/')[1]}`,
    status: 'doing',
    summary: '',
    icon: null,
    progress: { learned: 1, seen: 0, dropped: 0, open: 2, blocked: 0, total: 3 },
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

describe('the competence map as a list', () => {
  it('groups by project in the order of the engine, the paths without a project after them, a circle last', () => {
    const list = pathMapList(
      data(
        [
          path('a/loose'),
          path('a/digital', { project: 'a/p2' }),
          path('a/elek', { project: 'a/p1' }),
          path('a/x', { project: 'a/p2' }),
          path('a/c1'),
          path('a/c2', { project: 'a/p1' }),
        ],
        { cycles: [['a/c1', 'a/c2']], doneProjects: [{ id: 'a/p2', title: 'Digital' }] },
      ),
      [{ id: 'a/p1', title: 'Elektronik' }],
      false,
    );
    expect(list.groups.map((g) => [g.kind, g.title, g.rows.map((r) => r.path.id)])).toEqual([
      ['project', 'Digital', ['a/digital', 'a/x']],
      ['project', 'Elektronik', ['a/elek']],
      ['none', '', ['a/loose']],
      ['cycle', 'T c1 → T c2 → T c1', ['a/c1', 'a/c2']],
    ]);
    expect(list.knowsRequires).toBe(true);
  });

  it('names what a path needs and what it is required for, a hidden one without a name, and flags an open soft one', () => {
    const list = pathMapList(
      data([
        path('a/elek', { stage: 'done' }),
        path('a/digital', {
          stage: 'waiting',
          requires: [
            { id: 'a/elek', gate: 'hard', kind: 'path', met: true },
            { id: 'a/proj', gate: 'hard', kind: 'project', met: false },
            { id: null, gate: 'soft', kind: 'path', met: false },
          ],
          waitingOn: [{ id: 'a/proj', via: null }, { id: null, via: null }],
        }),
      ]),
      [{ id: 'a/proj', title: 'Grundlagen' }],
      false,
    );
    const rows = list.groups[0]!.rows;
    const elek = rows.find((r) => r.path.id === 'a/elek')!;
    const digital = rows.find((r) => r.path.id === 'a/digital')!;
    expect(elek.neededBy).toEqual([{ id: 'a/digital', title: 'T digital', gate: 'hard' }]);
    expect(elek.softOpen).toBe(false);
    expect(digital.needs.map((n) => [n.title, n.gate, n.met])).toEqual([
      ['T elek', 'hard', true],
      ['Grundlagen', 'hard', false],
      [null, 'soft', false],
    ]);
    expect(digital.waitingOn).toEqual(['Grundlagen', '']);
    expect(digital.softOpen).toBe(true);
  });

  it('hides the finished paths when asked, and says when that leaves none', () => {
    const paths = [path('a/x', { stage: 'done' }), path('a/y', { stage: 'doing' })];
    expect(pathMapList(data(paths), [], true).groups.flatMap((g) => g.rows.map((r) => r.path.id))).toEqual(['a/y']);
    const allDone = pathMapList(data([paths[0]!]), [], true);
    expect(allDone.allDoneHidden).toBe(true);
    expect(allDone.groups).toEqual([]);
    expect(pathMapList(data([]), [], true)).toMatchObject({ empty: true, allDoneHidden: false });
  });

  it('knows a hub that sends no stages (it cut them away): the paths without them', () => {
    const list = pathMapList(data([path('a/x', { stage: null })]), [], false);
    expect(list.knowsRequires).toBe(false);
    expect(list.groups.map((g) => g.kind)).toEqual(['none']);
  });

  it('puts a path of two circles into the first one only', () => {
    const list = pathMapList(data([path('a/a'), path('a/b'), path('a/c')], { cycles: [['a/a', 'a/b'], ['a/a', 'a/c']] }), [], false);
    expect(list.groups.map((g) => g.rows.map((r) => r.path.id))).toEqual([['a/a', 'a/b'], ['a/c']]);
  });

  it('names a requirement by its kind, the same wherever it is said', () => {
    const mt = mapTranslator('en');
    const n = (id: string | null, kind: 'path' | 'project' | 'unknown' | 'foreign' | 'bad', title: string | null = null) => needName({ id, kind, title }, mt);
    expect(n(null, 'foreign')).toBe('unknown requirement');
    expect(n(null, 'bad')).toBe('unknown requirement');
    expect(n('a/gone', 'unknown')).toBe('unknown requirement a/gone');
    expect(n(null, 'path')).toBe('not released');
    expect(n(null, 'project')).toBe('not released');
    expect(n('a/p', 'project', 'Programmieren')).toBe('Project: Programmieren');
    expect(n('a/c', 'path', 'C lernen')).toBe('C lernen');
    expect(needKind({ id: null, kind: 'bad' })).toBe('unknown');
  });

  it('says of a path what the drawing shows of it, for those who do not see it', () => {
    const mt = mapTranslator('en');
    const list = pathMapList(
      data(
        [
          path('a/c'),
          path('a/rust', {
            requires: [
              { id: 'a/c', gate: 'hard', kind: 'path', met: true },
              { id: null, gate: 'soft', kind: 'path', met: false },
            ],
          }),
        ],
        { cycles: [] },
      ),
      [],
      false,
    );
    const rows = new Map(list.groups.flatMap((g) => g.rows).map((r) => [r.path.id, r] as const));
    expect(describeRow(rows.get('a/rust')!, mt, false)).toBe('Needs: T c (hard, met); not released (soft, open). A soft requirement is still open.');
    expect(describeRow(rows.get('a/c')!, mt, true)).toBe('Required for: T rust (hard). Part of a circle of requirements.');
  });
});
