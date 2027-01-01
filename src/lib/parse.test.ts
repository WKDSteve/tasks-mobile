import { describe, expect, it } from 'vitest';
import { areaClasses, codePlaces, dataClassOf, deviceLevel, testingSheets, donePreview, ExportClassError, hubHello, isTaskId, learnSeries, learnSteps, MAX_CAPS, MAX_NEXT, nextPicks, opOutcome, meetingDetail, meetingList, minuteShown, minutesOf, milestoneDetail, pathDetail, pathList, pathMapData, phoneExport, ShapeError, statusCounts, taskBrief, taskDetail, testingRun, vaultView } from './parse';

const classes = new Map([
  ['garden', 'public' as const],
  ['kitchen', 'internal' as const],
  ['secret', 'private' as const],
  ['loose', 'unclassified' as const],
]);

function snapshot(tasks: unknown[], areas = ['garden', 'kitchen', 'secret', 'loose', 'unnamed']): unknown {
  return { kind: 'tasks.snapshot', rev: 'r1', areas: areas.map((name) => ({ name, open: 1 })), tasks };
}

describe('data classes (MOB-02, fail closed)', () => {
  it('shows only public and internal areas and their tasks', () => {
    const view = vaultView(
      snapshot([
        { id: 'garden/a', area: 'garden', title: 'A' },
        { id: 'kitchen/b', area: 'kitchen', title: 'B' },
        { id: 'secret/c', area: 'secret', title: 'C' },
        { id: 'loose/d', area: 'loose', title: 'D' },
        { id: 'unnamed/e', area: 'unnamed', title: 'E' },
      ]),
      classes,
    );
    expect(view.tasks.map((t) => t.id)).toEqual(['garden/a', 'kitchen/b']);
    expect(view.areas.map((a) => a.name)).toEqual(['garden', 'kitchen']);
    // secret, loose and the area without any class entry
    expect(view.hiddenAreas).toBe(3);
  });

  it('takes an unknown class word as unclassified', () => {
    expect(dataClassOf('PUBLIC')).toBe('unclassified');
    expect(dataClassOf(undefined)).toBe('unclassified');
    expect(dataClassOf('internal')).toBe('internal');
  });

  it('drops a task that claims a shown area its id does not belong to', () => {
    const view = vaultView(snapshot([{ id: 'secret/x', area: 'garden', title: 'smuggled' }]), classes);
    expect(view.tasks).toEqual([]);
  });

  it('keeps the projects of shown areas (id and title) for the competence map', () => {
    const doc = {
      ...(snapshot([]) as Record<string, unknown>),
      projects: [{ id: 'garden/p', title: 'Programmieren' }, { id: 'secret/q', title: 'SECRET' }, { id: 'garden/r' }, 'x'],
    };
    expect(vaultView(doc, classes).projects).toEqual([{ id: 'garden/p', title: 'Programmieren' }]);
    expect(vaultView(snapshot([]), classes).projects).toEqual([]);
  });

  it('keeps the plans a task plays into (touches) and the plans of shown areas only, by title', () => {
    const doc = {
      ...(snapshot([
        { id: 'garden/a', area: 'garden', title: 'A', touches: ['garden/p', 'secret/hidden', 'garden/p', '../x', 7, 'kitchen/q'] },
        { id: 'garden/b', area: 'garden', title: 'B', touches: ['secret/hidden'] },
        { id: 'kitchen/c', area: 'kitchen', title: 'C', touches: 'garden/p' },
      ]) as Record<string, unknown>),
      plans: [{ id: 'garden/p', title: 'Garten' }, { id: 'secret/hidden', title: 'SECRET' }, { id: 'kitchen/q', title: 'Küche' }, { id: 'garden/x' }, 'x'],
    };
    const view = vaultView(doc, classes);
    expect(view.plans).toEqual([
      { id: 'garden/p', title: 'Garten' },
      { id: 'kitchen/q', title: 'Küche' },
    ]);
    const touches = Object.fromEntries(view.tasks.map((t) => [t.id, t.touches]));
    expect(touches).toEqual({ 'garden/a': ['garden/p', 'kitchen/q'], 'garden/b': undefined, 'kitchen/c': undefined });
    expect(JSON.stringify(view)).not.toContain('secret/hidden');
    // The detail of a task: the same cut.
    const detail = taskDetail({ kind: 'tasks.task', task: { id: 'garden/a', area: 'garden', title: 'A', touches: ['secret/hidden', 'garden/p'] }, body: '' }, classes);
    expect(detail.task.touches).toEqual(['garden/p']);
  });

  it('refuses the detail of a task of a hidden area', () => {
    const doc = { kind: 'tasks.task', task: { id: 'secret/c', area: 'secret', title: 'C' }, body: 'x' };
    expect(() => taskDetail(doc, classes)).toThrow(ShapeError);
  });

  it('reads the classes the hub gives and ignores entries that are not areas', () => {
    const map = areaClasses({ areas: [{ name: 'garden', data_class: 'public' }, { name: '../x', data_class: 'public' }, 'junk'] });
    expect([...map.entries()]).toEqual([['garden', 'public']]);
  });
});

describe('shape checks at the edge (MSEC-13)', () => {
  it('refuses a document of another kind instead of showing an empty list (MOB-09)', () => {
    expect(() => vaultView({ kind: 'tasks.error', code: 'internal' }, classes)).toThrow(ShapeError);
    expect(() => vaultView(null, classes)).toThrow(ShapeError);
  });

  it('refuses ids with path tricks', () => {
    expect(isTaskId('garden/a')).toBe(true);
    expect(isTaskId('garden/../secret')).toBe(false);
    expect(isTaskId('../secret/a')).toBe(false);
    expect(isTaskId('garden/a/b')).toBe(false);
    expect(isTaskId('garden/a b')).toBe(false);
    expect(isTaskId('x'.repeat(300) + '/a')).toBe(false);
  });

  it('cuts an overlong title and drops fields of the wrong type', () => {
    const brief = taskBrief({ id: 'garden/a', area: 'garden', title: 'x'.repeat(5000), prio: '1', due: 'tomorrow', status: 'weird' });
    expect(brief?.title.length).toBe(500);
    expect(brief?.prio).toBeNull();
    expect(brief?.due).toBeNull();
    expect(brief?.status).toBeNull();
  });

  it('reads the verdict of the engine on a write, and an unknown error word as internal', () => {
    expect(opOutcome({ kind: 'tasks.result', ok: true, results: [{ ok: true, id: 'garden/new' }] })).toEqual({ ok: true, id: 'garden/new' });
    expect(
      opOutcome({ kind: 'tasks.result', ok: false, results: [{ ok: false, error: { code: 'conflict', message: 'm', retryable: false } }] }),
    ).toEqual({ ok: false, code: 'conflict', message: 'm', retryable: false });
    expect(opOutcome({ kind: 'tasks.result', ok: false, results: [{ ok: false, error: { code: 'new_word' } }] })).toMatchObject({
      ok: false,
      code: 'internal',
    });
  });

  it('takes a result as ok only when the request and the entry both say so', () => {
    expect(opOutcome({ kind: 'tasks.result', ok: false, results: [{ ok: true }] }).ok).toBe(false);
  });

  it('reads a done preview and keeps only ids among the freed', () => {
    const p = donePreview({ kind: 'tasks.donepreview', confirm: 'c1', freed: ['garden/a', '../x', 3], next_round: { due: '2026-02-01' } });
    expect(p).toEqual({ already: false, confirm: 'c1', closesPlan: null, closesProject: null, freed: ['garden/a'], nextDue: '2026-02-01', endsRoutine: false });
  });

  it('reads the last round of a ladder from a done preview, and only a true word', () => {
    expect(donePreview({ kind: 'tasks.donepreview', confirm: 'c1', ends_routine: true }).endsRoutine).toBe(true);
    expect(donePreview({ kind: 'tasks.donepreview', confirm: 'c1', ends_routine: 'yes' }).endsRoutine).toBe(false);
  });

  it('reads the routine of a task: an interval or a ladder, its round and what it waits for; anything else is none', () => {
    const base = { id: 'garden/a', area: 'garden', title: 'A' };
    expect(taskBrief({ ...base, repeat: '1w,4w,12w', repeat_step: 2, repeat_after: 'garden/p#k1' })).toMatchObject({
      repeat: '1w,4w,12w',
      repeatStep: 2,
      repeatAfter: 'garden/p#k1',
    });
    const none = taskBrief({ ...base, repeat: 'weekly', repeat_step: 0, repeat_after: 3 })!;
    expect(none).not.toHaveProperty('repeat');
    expect(none).not.toHaveProperty('repeatStep');
    expect(none).not.toHaveProperty('repeatAfter');
    expect(taskBrief({ ...base, repeat: '1w,4w,' })).not.toHaveProperty('repeat');
  });

  it('reads the days made, changed and started of a task (the day of a timestamp); anything else is none', () => {
    const base = { id: 'garden/a', area: 'garden', title: 'A' };
    expect(taskBrief({ ...base, created: '2026-12-01', updated: '2026-12-05T08:15:00Z', start: '2026-12-07' })).toMatchObject({
      created: '2026-12-01',
      updated: '2026-12-05',
      start: '2026-12-07',
    });
    const none = taskBrief({ ...base, created: 'yesterday', updated: 5, start: '2026-1-7' })!;
    expect(none).not.toHaveProperty('created');
    expect(none).not.toHaveProperty('updated');
    expect(none).not.toHaveProperty('start');
  });

  it('reads the routines a finish started, and leaves out a malformed entry', () => {
    const doc = {
      kind: 'tasks.result',
      ok: true,
      results: [
        {
          ok: true,
          id: 'garden/a',
          routines_started: [
            { id: 'garden/r', due: '2026-03-01', after: 'garden/a' },
            { id: '../x', due: '2026-03-01', after: 'garden/a' },
            { id: 'garden/s', due: 'soon', after: 'garden/a' },
          ],
        },
      ],
    };
    expect(opOutcome(doc)).toEqual({ ok: true, id: 'garden/a', routinesStarted: [{ id: 'garden/r', due: '2026-03-01', after: 'garden/a' }] });
    expect(opOutcome({ ...doc, results: [{ ok: true, id: 'garden/a' }] })).toEqual({ ok: true, id: 'garden/a' });
  });
});

describe('the today view: counts and picks of the engine (MOB-05), only of shown areas (MOB-02)', () => {
  const doc = {
    kind: 'tasks.snapshot',
    rev: 'r1',
    areas: [
      { name: 'garden', by_status: { open: 2, decision: 1 } },
      { name: 'kitchen', by_status: { open: 1, doing: 1 } },
      { name: 'secret', by_status: { open: 50 } },
      { name: 'loose', by_status: { open: 9 } },
    ],
    tasks: [],
  };

  it('adds up the counts of the shown areas only', () => {
    expect(vaultView(doc, classes).counts).toEqual({ open: 3, decision: 1, doing: 1 });
  });

  it('leaves out a count that is no whole number of at least 0, or under a word that is no status', () => {
    expect(statusCounts({ open: -1, doing: 2.5, parked: '3', blocked: 0, later: 4 })).toEqual({ blocked: 0 });
    expect(statusCounts('x')).toEqual({});
  });

  it('keeps the engine order of next, drops picks of hidden areas, bad ids and repeats', () => {
    const next = {
      kind: 'tasks.next',
      task: { id: 'secret/x', title: 'SECRET' },
      alternatives: [
        { id: 'kitchen/b', title: 'B', status: 'doing', prio: 2 },
        { id: '../evil', title: 'E' },
        { id: 'garden/a', title: 'A', status: 'open' },
        { id: 'kitchen/b', title: 'B again' },
        { id: 'loose/l', title: 'L' },
      ],
    };
    expect(nextPicks(next, new Set(['garden', 'kitchen']))).toEqual([
      { id: 'kitchen/b', area: 'kitchen', title: 'B', status: 'doing', prio: 2 },
      { id: 'garden/a', area: 'garden', title: 'A', status: 'open', prio: null },
    ]);
  });

  it('keeps at most MAX_NEXT picks', () => {
    const alternatives = Array.from({ length: 9 }, (_, i) => ({ id: `garden/t${i}`, title: `T${i}` }));
    expect(nextPicks({ kind: 'tasks.next', alternatives }, new Set(['garden']))).toHaveLength(MAX_NEXT);
  });

  it('refuses a next document of another kind (MOB-09)', () => {
    expect(() => nextPicks({ kind: 'tasks.error' }, new Set())).toThrow(ShapeError);
    expect(() => vaultView(doc, classes, null)).toThrow(ShapeError);
  });
});

describe('an export file of the hub (the third way, read only)', () => {
  function exportDoc(over: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      kind: 'tasks.phone_export',
      schema: 1,
      classes_asked: true,
      exported_at: '2026-11-13T10:00:00Z',
      areas: [
        { name: 'garden', data_class: 'public' },
        { name: 'kitchen', data_class: 'internal' },
      ],
      snapshot: {
        kind: 'tasks.snapshot',
        rev: 'sha256:1',
        areas: [
          { name: 'garden', by_status: { open: 1 } },
          { name: 'kitchen', by_status: { doing: 1 } },
        ],
        tasks: [
          { id: 'garden/a', area: 'garden', title: 'A', status: 'open' },
          { id: 'kitchen/b', area: 'kitchen', title: 'B', status: 'doing' },
        ],
      },
      next: { kind: 'tasks.next', task: { id: 'kitchen/b', title: 'B' }, alternatives: [{ id: 'garden/a', title: 'A' }] },
      ...over,
    };
  }

  it('reads the tasks, the picks and the time of the file', () => {
    const taken = phoneExport(exportDoc());
    expect(taken.exportedAt).toBe('2026-11-13T10:00:00.000Z');
    expect(taken.view.tasks.map((t) => t.id)).toEqual(['garden/a', 'kitchen/b']);
    expect(taken.view.areas).toEqual([
      { name: 'garden', dataClass: 'public' },
      { name: 'kitchen', dataClass: 'internal' },
    ]);
    expect(taken.view.next.map((p) => p.id)).toEqual(['kitchen/b', 'garden/a']);
    expect(taken.view.hiddenAreas).toBe(0);
  });

  it('refuses a file that does not say the hub cut it by the classes', () => {
    expect(() => phoneExport(exportDoc({ classes_asked: undefined }))).toThrow(ExportClassError);
    expect(() => phoneExport(exportDoc({ classes_asked: 'yes' }))).toThrow(ExportClassError);
  });

  it('refuses the whole file for one area of another class, or one of no known class (fail closed)', () => {
    for (const dataClass of ['private', 'unclassified', 'secret', undefined]) {
      const areas = [{ name: 'garden', data_class: 'public' }, { name: 'vault', data_class: dataClass }];
      expect(() => phoneExport(exportDoc({ areas }))).toThrow(ExportClassError);
    }
  });

  it('refuses a snapshot that holds an area or a task the class list does not name', () => {
    const base = exportDoc();
    const snap = base['snapshot'] as Record<string, unknown[]>;
    const withArea = { ...snap, areas: [...snap['areas']!, { name: 'secret' }] };
    expect(() => phoneExport(exportDoc({ snapshot: withArea }))).toThrow(ExportClassError);
    const withTask = { ...snap, tasks: [...snap['tasks']!, { id: 'secret/x', area: 'secret', title: 'X' }] };
    expect(() => phoneExport(exportDoc({ snapshot: withTask }))).toThrow(ExportClassError);
  });

  it('refuses another kind, schema or time as no export at all', () => {
    expect(() => phoneExport(exportDoc({ kind: 'tasks.snapshot' }))).toThrow(ShapeError);
    expect(() => phoneExport(exportDoc({ schema: 2 }))).toThrow(ShapeError);
    expect(() => phoneExport(exportDoc({ exported_at: 'yesterday' }))).toThrow(ShapeError);
    expect(() => phoneExport(exportDoc({ snapshot: null }))).toThrow(ShapeError);
    expect(() => phoneExport(null)).toThrow(ShapeError);
  });
});

describe('the level of the device', () => {
  it('reads a level the hub names, and nothing else', () => {
    expect(deviceLevel({ kind: 'tasks.device', schema: 1, level: 'create' })).toBe('create');
    for (const doc of [{ kind: 'tasks.device', level: 'admin' }, { kind: 'tasks.device' }, { kind: 'tasks.hello', level: 'read' }, null]) {
      expect(() => deviceLevel(doc)).toThrow(ShapeError);
    }
  });
});

describe('the places in code of a task', () => {
  const place = (over: Record<string, unknown> = {}) => ({ place: 'a.lua', repo: 'r', path: 'a.lua', docmap: 'found', ...over });

  it('reads the places of this task only, with the addresses of GitHub alone', () => {
    const doc = {
      kind: 'tasks.code_places',
      id: 'a/b',
      places: [
        place({ name: 'M.f', github: 'https://github.com/o/r', github_file: 'https://github.com/o/r/blob/HEAD/a.lua', open: true }),
        place({ place: 'x', path: 'x', docmap: 'stale' }),
      ],
    };
    expect(codePlaces(doc, 'a/b')).toEqual([
      { place: 'a.lua', repo: 'r', path: 'a.lua', name: 'M.f', docmap: 'found', github: 'https://github.com/o/r', githubFile: 'https://github.com/o/r/blob/HEAD/a.lua' },
      { place: 'x', repo: 'r', path: 'x', docmap: 'stale' },
    ]);
    expect(() => codePlaces({ ...doc, id: 'a/c' }, 'a/b')).toThrow(ShapeError);
    expect(() => codePlaces({ kind: 'tasks.task', id: 'a/b', places: [] }, 'a/b')).toThrow(ShapeError);
  });

  it('leaves out a dot segment, also written with %2e, that would lead out of the repository; keeps dots in names', () => {
    const at = (github: string, github_file: string) => codePlaces({ kind: 'tasks.code_places', id: 'a/b', places: [place({ github, github_file })] }, 'a/b')[0]!;
    // The URL parser of the browser reads %2e as a dot: these would end on another repository or on the start page.
    for (const file of [
      'https://github.com/o/r/blob/HEAD/%2e%2e/%2e%2e/%2e%2e/%2e%2e/x/y',
      'https://github.com/o/r/blob/HEAD/.%2E/.%2E/.%2E/.%2E/x/y',
      'https://github.com/o/r/blob/HEAD/%2e./%2e./%2e./%2e./x/y',
      'https://github.com/o/r/blob/HEAD/a/%2E%2E',
      'https://github.com/o/r/blob/HEAD/./a.lua',
    ]) {
      expect(at('https://github.com/o/r', file).githubFile, file).toBeUndefined();
    }
    for (const repo of ['https://github.com/o/..', 'https://github.com/o/.']) {
      const p = at(repo, `${repo}/blob/HEAD/a.lua`);
      expect(p.github, repo).toBeUndefined();
      expect(p.githubFile, repo).toBeUndefined();
    }
    const fine = at('https://github.com/o/.github', 'https://github.com/o/a..b/blob/HEAD/docs/a..b/x%20y.lua');
    expect(fine.github).toBe('https://github.com/o/.github');
    expect(fine.githubFile).toBe('https://github.com/o/a..b/blob/HEAD/docs/a..b/x%20y.lua');
  });

  it('leaves out an address that is not GitHub, a place without its repo or with an unknown state, and keeps at most 50', () => {
    const bad = [
      place({ github: 'javascript:alert(1)', github_file: 'https://evil.example/a.lua' }),
      place({ github: 'https://github.com.evil.example/o/r', github_file: 'https://github.com/o/r/blob/HEAD/../../x' }),
      place({ github: 'https://user@github.com/o/r', github_file: 'http://github.com/o/r/blob/HEAD/a.lua' }),
    ];
    for (const p of codePlaces({ kind: 'tasks.code_places', id: 'a/b', places: bad }, 'a/b')) {
      expect(p.github, JSON.stringify(p)).toBeUndefined();
      expect(p.githubFile, JSON.stringify(p)).toBeUndefined();
    }
    const odd = [place({ repo: '' }), place({ docmap: 'maybe' }), place({ path: 3 }), null, 'a.lua'];
    expect(codePlaces({ kind: 'tasks.code_places', id: 'a/b', places: odd }, 'a/b')).toEqual([]);
    const many = Array.from({ length: 60 }, (_, i) => place({ place: `f${i}` }));
    expect(codePlaces({ kind: 'tasks.code_places', id: 'a/b', places: many }, 'a/b')).toHaveLength(50);
  });

  it('a task entry says whether the task names places at all', () => {
    const entry = { id: 'a/b', area: 'a', title: 'B', status: 'open' };
    expect(taskBrief({ ...entry, code: ['x.lua'] })?.hasCode).toBe(true);
    expect(taskBrief({ ...entry, code: [] })?.hasCode).toBeUndefined();
    expect(taskBrief({ ...entry, code: [1] })?.hasCode).toBeUndefined();
    expect(taskBrief(entry)?.hasCode).toBeUndefined();
  });

  it('a task entry says whether it is an acceptance list (tag needs-live-test), by the exact tag only', () => {
    const entry = { id: 'a/b', area: 'a', title: 'B', status: 'open' };
    expect(taskBrief({ ...entry, tags: ['ux', 'needs-live-test'] })?.acceptanceList).toBe(true);
    expect(taskBrief({ ...entry, tags: ['needs-live-test-ausblenden', 'Needs-Live-Test'] })).not.toHaveProperty('acceptanceList');
    expect(taskBrief({ ...entry, tags: 'needs-live-test' })).not.toHaveProperty('acceptanceList');
    expect(taskBrief(entry)).not.toHaveProperty('acceptanceList');
  });
});

describe('the test sheets of a task', () => {
  it('reads the names for this task only, and no testing as nothing to show', () => {
    expect(testingSheets({ kind: 'tasks.testing_sheets', id: 'a/b', linked: true, sheets: ['x.lua', 1, ''] }, 'a/b')).toEqual(['x.lua']);
    expect(testingSheets({ kind: 'tasks.testing_sheets', id: 'a/b', linked: false, sheets: [] }, 'a/b')).toBeNull();
    expect(() => testingSheets({ kind: 'tasks.testing_sheets', id: 'a/c', linked: true, sheets: [] }, 'a/b')).toThrow(ShapeError);
  });

  it('reads the verdict, the block and whether the sheets were red; an unknown verdict keeps its word and is no verdict', () => {
    const run = (extra: Record<string, unknown>) =>
      testingRun({ kind: 'tasks.testing_run', available: true, run: { what: 'task', task: 'a/b', running: false, exit: 1, ...extra } }).run;
    expect(run({ verdict: 'not_written', sheets_red: false, block: { written: false, outcome: 'missing' } })).toMatchObject({
      verdict: 'not_written',
      word: null,
      sheetsRed: false,
      block: { written: false, outcome: 'missing' },
    });
    expect(run({ verdict: 'partly' })).toMatchObject({ verdict: null, word: 'partly' });
    // Not a plain word: neither a verdict nor shown.
    expect(run({ verdict: 'C:/x <b>', block: { written: true, outcome: 'Some Text' }, sheets_red: 'no' })).toMatchObject({
      verdict: null,
      word: null,
      block: null,
      sheetsRed: null,
    });
    expect(run({ block: { written: 'yes', outcome: 'changed' } })).toMatchObject({ block: null });
  });
});

describe('learning paths (the hub cut them; the page checks again)', () => {
  const entry = (id: string, area: string, more: Record<string, unknown> = {}) => ({
    id, area, title: `Path ${id}`, status: 'doing', progress: { learned: 1, total: 3 }, etag: 'e1', ...more,
  });

  it('keeps the paths of shown areas, an emoji only as icon, and says when the list is a part', () => {
    const { paths, partial } = pathList(
      {
        kind: 'tasks.paths',
        items: [
          entry('garden/rust', 'garden', { icon: { kind: 'emoji', value: '🦀' }, xp: { earned: 10, possible: 40 } }),
          entry('kitchen/lua', 'kitchen', { icon: { kind: 'asset', value: 'assets/i.svg' } }),
          entry('secret/x', 'secret'),
          entry('loose/y', 'loose'),
          entry('garden/z', 'kitchen'),
          { id: 'not an id', area: 'garden', title: 'x' },
        ],
        partial: true,
      },
      classes,
    );
    expect(paths.map((p) => p.id)).toEqual(['garden/rust', 'kitchen/lua']);
    expect(paths[0]?.icon).toBe('🦀');
    expect(paths[0]?.xp).toEqual({ earned: 10, possible: 40 });
    expect(paths[1]?.icon).toBeNull();
    expect(paths[0]?.progress).toEqual({ learned: 1, seen: 0, dropped: 0, open: 0, blocked: 0, total: 3 });
    expect(partial).toBe(true);
    expect(() => pathList({ kind: 'tasks.snapshot' }, classes)).toThrow(ShapeError);
  });

  it('reads the stage and the requirements of a path; an id of a hidden area or another vault is never named', () => {
    const { paths } = pathList(
      {
        kind: 'tasks.paths',
        items: [
          entry('garden/rust', 'garden', {
            stage: 'waiting',
            project: 'garden/prog',
            requires: [
              { id: 'garden/c', gate: 'hard', kind: 'path', met: false },
              { id: 'secret/x', gate: 'soft', kind: 'path', met: false },
              { id: 'other:garden/y', gate: 'soft', kind: 'foreign', met: false },
              { id: 'garden/gone', gate: 'hard', kind: 'unknown', met: false },
              { id: 'garden/odd', gate: 'weird', kind: 'nonsense', met: 'yes' },
              'not an object',
            ],
            waiting_on: [{ id: 'garden/c' }, { id: 'secret/p', via: 'secret/proj' }, 7],
          }),
          entry('kitchen/lua', 'kitchen', { stage: 'nonsense', project: 'secret/proj' }),
        ],
      },
      classes,
    );
    const [rust, lua] = paths;
    expect(rust?.stage).toBe('waiting');
    expect(rust?.project).toBe('garden/prog');
    expect(rust?.requires).toEqual([
      { id: 'garden/c', gate: 'hard', kind: 'path', met: false },
      { id: null, gate: 'soft', kind: 'path', met: false },
      { id: null, gate: 'soft', kind: 'foreign', met: false },
      { id: 'garden/gone', gate: 'hard', kind: 'unknown', met: false },
      { id: null, gate: 'soft', kind: 'bad', met: false },
    ]);
    expect(rust?.waitingOn).toEqual([{ id: 'garden/c', via: null }, { id: null, via: null }]);
    expect(lua?.stage).toBeNull();
    expect(lua?.project).toBeNull();
    expect(lua?.requires).toEqual([]);
    expect(JSON.stringify(paths)).not.toContain('secret');
  });

  it('reads a milestone, names no part of a hidden area, and refuses one of a hidden area', () => {
    const doc = (id: string) => ({
      kind: 'tasks.milestone',
      milestone: { id, title: 'Release', reached: '2026-12-05', due: 'soon', summary: 'S', progress: { members: 3, members_done: 2 } },
      members: [
        { id: 'garden/a', kind: 'task', state: 'done', title: 'A' },
        { id: 'secret/b', kind: 'task', state: 'done', title: 'SECRET' },
        { hidden: true, state: 'open' },
        'x',
      ],
    });
    const m = milestoneDetail(doc('garden/release'), classes);
    expect(m).toEqual({
      id: 'garden/release',
      title: 'Release',
      reached: '2026-12-05',
      due: null,
      summary: 'S',
      progress: { members: 3, membersDone: 2 },
      members: [
        { id: 'garden/a', title: 'A', kind: 'task', done: true },
        { id: null, title: null, kind: 'task', done: true },
        { id: null, title: null, kind: '', done: false },
      ],
    });
    expect(() => milestoneDetail(doc('secret/release'), classes)).toThrow(ShapeError);
    expect(() => milestoneDetail({ kind: 'tasks.task' }, classes)).toThrow(ShapeError);
  });

  it('reads the circles and finished projects of the map, of shown areas only', () => {
    const data = pathMapData(
      {
        kind: 'tasks.paths',
        items: [entry('garden/a', 'garden'), entry('garden/b', 'garden')],
        requires_cycles: [['garden/a', 'garden/b'], ['garden/a', 'secret/z'], [], 'x'],
        done_projects: [{ id: 'garden/p', title: 'P' }, { id: 'secret/q', title: 'SECRET' }, { id: 'garden/r' }],
      },
      classes,
    );
    expect(data.cycles).toEqual([['garden/a', 'garden/b']]);
    expect(data.doneProjects).toEqual([{ id: 'garden/p', title: 'P' }]);
    // A hub before the map sends neither.
    const old = pathMapData({ kind: 'tasks.paths', items: [] }, classes);
    expect(old).toEqual({ paths: [], partial: false, cycles: [], doneProjects: [] });
  });

  it('reads the points of a path, a link only as a web address, and refuses a path of a hidden area', () => {
    const doc = {
      kind: 'tasks.path',
      path: entry('kitchen/lua', 'kitchen'),
      body: 'Text',
      nodes: [
        { index: 1, key: 'a', depth: 0, state: 'open', derived: 'learned', children: 1, label: 'A' },
        { index: 2, key: 'b', parent: 1, depth: 1, state: 'learned', label: 'B', link: 'https://example.org', promoted: 'kitchen/t' },
        { index: 3, key: 'c', parent: 1, depth: 1, state: 'seen', label: 'C', link: 'javascript:alert(1)', reason: 'kenne ich' },
        { index: 4, key: '', label: 'no key' },
      ],
    };
    const d = pathDetail(doc, classes);
    expect(d.points.map((p) => p.key)).toEqual(['a', 'b', 'c']);
    expect(d.points[1]?.link).toBe('https://example.org');
    expect(d.points[1]?.promoted).toBe('kitchen/t');
    expect(d.points[2]?.link).toBeNull();
    expect(d.points[2]?.reason).toBe('kenne ich');
    expect(d.points[0]?.derived).toBe('learned');
    expect(() => pathDetail({ ...doc, path: entry('secret/x', 'secret') }, classes)).toThrow(ShapeError);
  });

  it("takes the engine's needs_result of a point, only as true (capability path_needs_result)", () => {
    const node = (extra: Record<string, unknown>) => ({ index: 1, key: 'u', depth: 0, state: 'open', label: 'U', ...extra });
    const of = (extra: Record<string, unknown>) => pathDetail({ kind: 'tasks.path', path: entry('kitchen/lua', 'kitchen'), body: '', nodes: [node(extra)] }, classes).points[0]?.needsResult;
    expect(of({ needs_result: true })).toBe(true);
    // the note alone decides nothing: the rule is the engine's
    expect(of({ note: '**Aufgabe:** A\n**Nachweis:** B' })).toBe(false);
    expect(of({ needs_result: 'true' })).toBe(false);
    expect(of({})).toBe(false);
  });
});

describe('the people and the files of a meeting', () => {
  const classes = new Map([['garden', 'public' as const]]);
  const entry = { id: 'garden/b', area: 'garden', title: 'B', date: '2026-11-21', status: 'planned' };

  it('takes a participant as a name and a tick: an address never reaches the page', () => {
    const d = meetingDetail(
      {
        kind: 'tasks.meeting',
        meeting: entry,
        body: '',
        participants: [
          { n: 1, name: 'Anna', email: 'anna@example.org', role: 'Chair', present: true },
          { n: 2, name: 'Ben', present: false },
          { n: 3, name: '', present: true },
          { name: 'No number', present: true },
        ],
      },
      classes,
    );
    expect(d.participants).toEqual([
      { n: 1, name: 'Anna', present: true },
      { n: 2, name: 'Ben', present: false },
    ]);
    expect(JSON.stringify(d)).not.toContain('example.org');
    expect(meetingDetail({ kind: 'tasks.meeting', meeting: entry, body: '' }, classes).participants).toEqual([]);
  });

  it('shows a line of a photo or a voice note by the name of its file', () => {
    expect(minuteShown('![photo-1.jpg](assets/images/photo-1.jpg)')).toEqual({ kind: 'photo', text: 'photo-1.jpg' });
    expect(minuteShown('[Audio: voice-1.webm](assets/audio/voice-1.webm)')).toEqual({ kind: 'audio', text: 'voice-1.webm' });
    expect(minuteShown('![x](https://example.org/x.png)')).toEqual({ kind: 'text', text: '![x](https://example.org/x.png)' });
    expect(minuteShown('Aufgabe: Mail')).toEqual({ kind: 'text', text: 'Aufgabe: Mail' });
  });
});

describe('meetings (the hub cut them; the page checks again)', () => {
  const entry = (id: string, area: string, more: Record<string, unknown> = {}) => ({
    id, area, title: `Meeting ${id}`, status: 'planned', date: '2026-11-24', time: '10:00', ...more,
  });

  it('keeps the meetings of shown areas in the order of their time, a join address only as a web address', () => {
    const { meetings, partial } = meetingList(
      {
        kind: 'tasks.meetings',
        items: [
          entry('garden/b', 'garden', { time: '14:00', online: 'https://meet.jit.si/b', online_service: 'jitsi' }),
          entry('kitchen/a', 'kitchen', { online: 'file:///E:/x' }),
          entry('secret/x', 'secret'),
          entry('loose/y', 'loose'),
          entry('garden/no-day', 'garden', { date: 'soon' }),
        ],
        partial: true,
      },
      classes,
    );
    expect(meetings.map((m) => m.id)).toEqual(['kitchen/a', 'garden/b']);
    expect(meetings[0]?.online).toBeNull();
    expect(meetings[1]?.online).toBe('https://meet.jit.si/b');
    expect(meetings[1]?.onlineService).toBe('jitsi');
    expect(partial).toBe(true);
  });

  it('takes beginning, end and all day as the engine derived them, and nothing that is no wall time', () => {
    const { meetings } = meetingList(
      {
        kind: 'tasks.meetings',
        items: [
          entry('garden/a', 'garden', { starts_at: '2026-11-24T10:00', ends_at: '2026-11-24T11:30', end: '11:30' }),
          entry('garden/b', 'garden', { time: undefined, all_day: true, starts_at: '2026-11-24', ends_at: '2026-11-26' }),
          entry('garden/c', 'garden', { starts_at: '10 o clock', ends_at: '2026-11-24T10:00Z' }),
        ],
      },
      classes,
    );
    expect(meetings.map((m) => [m.id, m.allDay, m.startsAt, m.endsAt])).toEqual([
      ['garden/b', true, '2026-11-24', '2026-11-26'],
      ['garden/a', false, '2026-11-24T10:00', '2026-11-24T11:30'],
      ['garden/c', false, null, null],
    ]);
  });

  it('shows a meeting with a zone in the time of the phone, the original beside it, and keeps a zone it does not know as written', () => {
    const { meetings } = meetingList(
      {
        kind: 'tasks.meetings',
        items: [
          entry('garden/far', 'garden', { time: '18:00', starts_at: '2026-11-24T18:00', ends_at: '2026-11-24T19:00', tz: 'Asia/Tokyo' }),
          entry('garden/mars', 'garden', { time: '09:00', starts_at: '2026-11-24T09:00', tz: 'Mars/Olympus' }),
        ],
      },
      classes,
    );
    const far = meetings.find((m) => m.id === 'garden/far')!;
    // whatever the zone of the machine: the instant stays, the wall time is the phone's
    expect(new Date(`${far.startsAt}:00`).getTime()).toBe(Date.UTC(2026, 10, 24, 9, 0));
    const machine = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(far.zoned).toEqual(machine === 'Asia/Tokyo' ? null : { startsAt: '2026-11-24T18:00', tz: 'Asia/Tokyo' });
    const mars = meetings.find((m) => m.id === 'garden/mars')!;
    expect([mars.time, mars.tz, mars.zoned]).toEqual(['09:00', 'Mars/Olympus', null]);
  });

  it('reads the minutes of a body as the engine writes them, and refuses a meeting of a hidden area', () => {
    expect(minutesOf('Kurz.\n\n## Protokoll\n\n- 10:00 Start\n- 10:05 Aufgabe: Mail\nnoise\n\n## Beschlüsse\n\n- 11:00 not minutes\n')).toEqual([
      { at: '10:00', text: 'Start' },
      { at: '10:05', text: 'Aufgabe: Mail' },
    ]);
    expect(minutesOf('## Minutes\n\n- 08:00 Hello\n')).toEqual([{ at: '08:00', text: 'Hello' }]);
    const doc = {
      kind: 'tasks.meeting',
      meeting: entry('garden/b', 'garden'),
      body: '## Protokoll\n\n- 10:00 Start\n',
      agenda: [{ n: 1, text: 'Stand', ticked: true }],
      followups: [{ n: 1, text: 'Mail', ticked: false, task: 'garden/t' }],
    };
    const d = meetingDetail(doc, classes);
    expect(d.minutes).toEqual([{ at: '10:00', text: 'Start' }]);
    expect(d.agenda).toEqual([{ n: 1, text: 'Stand', ticked: true }]);
    expect(d.followups[0]?.task).toBe('garden/t');
    expect(() => meetingDetail({ ...doc, meeting: entry('secret/x', 'secret') }, classes)).toThrow(ShapeError);
  });
});

describe('the page Lernen: the next steps and the series', () => {
  const classes = new Map([
    ['garden', 'public' as const],
    ['kitchen', 'internal' as const],
    ['vault-secret', 'private' as const],
  ]);

  it('takes the first point of each path of a shown area, a link only as a web address', () => {
    const { steps, partial } = learnSteps(
      {
        kind: 'tasks.learn_next',
        items: [
          {
            path: 'garden/rust',
            area: 'garden',
            title: 'Rust',
            icon: { kind: 'file', file: 'x.svg' },
            points: [
              { index: 2, key: 'book', label: 'Book', stage_label: 'Stage 1', h_min: 1, h_max: 2, xp: 10, safety: true, link: 'file:///E:/x.pdf' },
              { index: 3, key: 'later', label: 'Later' },
            ],
          },
          { path: 'vault-secret/p', area: 'vault-secret', title: 'SECRET', points: [{ index: 1, key: 'a', label: 'A' }] },
          { path: 'kitchen/x', area: 'garden', title: 'Mismatch', points: [{ index: 1, key: 'a', label: 'A' }] },
          { path: 'kitchen/none', area: 'kitchen', title: 'No point', points: [] },
          { path: 'kitchen/nokey', area: 'kitchen', title: 'No key', points: [{ index: 1, label: 'B', link: 'https://x.org' }] },
        ],
        partial: true,
      },
      classes,
    );
    expect(partial).toBe(true);
    expect(steps).toEqual([
      { path: 'garden/rust', area: 'garden', title: 'Rust', icon: null, key: 'book', label: 'Book', stage: 'Stage 1', hMin: 1, hMax: 2, xp: 10, safety: true, link: null, needsResult: false },
      { path: 'kitchen/nokey', area: 'kitchen', title: 'No key', icon: null, key: null, label: 'B', stage: '', hMin: null, hMax: null, xp: null, safety: false, link: 'https://x.org', needsResult: false },
    ]);
    expect(() => learnSteps({ kind: 'tasks.paths', items: [] }, classes)).toThrow(ShapeError);
  });

  it('takes the word of the engine that a point is learned with its result (needs_result), only when it is true', () => {
    const step = (point: Record<string, unknown>) =>
      learnSteps({ kind: 'tasks.learn_next', items: [{ path: 'garden/rust', area: 'garden', title: 'Rust', points: [{ index: 1, key: 'ex', label: 'Ex', ...point }] }] }, classes).steps[0]!;
    expect(step({ needs_result: true }).needsResult).toBe(true);
    expect(step({}).needsResult).toBe(false);
    expect(step({ needs_result: 'true' }).needsResult).toBe(false);
    expect(step({ needs_result: 1 }).needsResult).toBe(false);
  });

  it('reads the series by day: differences may be below 0, a day that is no day is left out', () => {
    const s = learnSeries({
      kind: 'tasks.learn_history',
      first: '2026-11-09',
      streak: { current: 2, longest: -1 },
      points: [
        { date: '2026-11-10', learned: 2, seen: 1, xp: 25, done_h: 1.5, days: 1 },
        { date: '2026-11-11', learned: -1, seen: 0, xp: 'x', done_h: Infinity, days: 0 },
        { date: 'gestern', learned: 9 },
      ],
      partial: false,
    });
    expect(s).toEqual({
      first: '2026-11-09',
      streak: { current: 2, longest: 0 },
      days: [
        { date: '2026-11-10', learned: 2, seen: 1, xp: 25, doneH: 1.5, learning: true },
        { date: '2026-11-11', learned: -1, seen: 0, xp: 0, doneH: 0, learning: false },
      ],
      partial: false,
    });
    expect(learnSeries({ kind: 'tasks.learn_history', points: [] })).toEqual({ first: null, streak: null, days: [], partial: false });
    expect(() => learnSeries({ kind: 'tasks.learn_next', points: [] })).toThrow(ShapeError);
  });

  it('reads what the engine can from hello; a hub that does not say is null', () => {
    expect(hubHello({ version: '1', engine: { ready: true, capabilities: ['paths', 'learn_next', 'Bad Word', 7] } }).capabilities).toEqual(['paths', 'learn_next']);
    expect(hubHello({ version: '1', engine: { ready: true } }).capabilities).toBeNull();
  });

  it('keeps a capability the hub appends after a long engine list (decision_other regression)', () => {
    // The hub serves the engine's capabilities and then appends its own (decision_other) at the end. With the engine
    // past ~200 capabilities, the old head slice of 200 dropped the appended one and the phone's own-answer field
    // vanished. The bound must keep every capability of a legitimate list.
    const pad = Array.from({ length: 205 }, (_, i) => `pad_${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`);
    const caps = [...pad, 'decisions', 'decision_other'];
    const got = hubHello({ version: '1', engine: { ready: true, capabilities: caps } }).capabilities;
    expect(got).toContain('decisions');
    expect(got).toContain('decision_other');
    expect(got?.length).toBe(caps.length);
  });

  it('bounds a hostile capability list at MAX_CAPS', () => {
    const many = Array.from({ length: MAX_CAPS + 50 }, () => 'cap');
    expect(hubHello({ version: '1', engine: { ready: true, capabilities: many } }).capabilities?.length).toBe(MAX_CAPS);
  });
});

describe('the linked files of a text', () => {
  it('takes what the hub lists and drops what is none, in a task and in a path', () => {
    const linked_files = [
      { link: '../../../../Lit/a.pdf', size: 12, github: 'https://github.com/o/Lit/blob/HEAD/a.pdf' },
      { link: 'assets/gone.pdf', size: -1, github: 'https://evil.example/o/r/blob/HEAD/a.pdf' },
      { link: '', size: 1 },
      { size: 1 },
      'x',
    ];
    const read = [
      { link: '../../../../Lit/a.pdf', size: 12, github: 'https://github.com/o/Lit/blob/HEAD/a.pdf' },
      { link: 'assets/gone.pdf', size: null, github: null },
    ];
    const shown = new Map([['garden', 'public' as const]]);
    const task = { kind: 'tasks.task', task: { id: 'garden/a', area: 'garden', title: 'A' }, body: '' };
    expect(taskDetail({ ...task, linked_files }, shown).linked).toEqual(read);
    expect(taskDetail(task, shown).linked).toEqual([]);
    const path = { id: 'garden/p', area: 'garden', slug: 'p', title: 'P', status: 'open', progress: {} };
    const nodes = [
      { index: 1, key: 'a', label: 'A', link: '../../../../Lit/a.pdf#page=2' },
      { index: 2, key: 'b', label: 'B', link: 'https://example.org/' },
    ];
    const detail = pathDetail({ kind: 'tasks.path', path, body: '', nodes, linked_files }, shown);
    expect(detail.linked).toEqual(read);
    expect(detail.points.map((p) => [p.link, p.file])).toEqual([[null, '../../../../Lit/a.pdf#page=2'], ['https://example.org/', null]]);
  });
});
