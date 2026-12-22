import { describe, expect, it } from 'vitest';
import { filterReports, isReportId, refsOf, reportDetail, reportList } from './reports';
import { REPORTS_TEXTS } from './reportsTexts';

const shown = new Set(['garden', 'kitchen']);
const entry = (id: string, extra: Record<string, unknown> = {}) => ({ id, area: id.split('/')[0], kind: 'report', title: id, date: '2026-11-01', ...extra });

describe('the reports the hub cut', () => {
  it('keeps entries of shown areas only, newest first, those without a day last', () => {
    const read = reportList(
      {
        kind: 'tasks.reports',
        items: [
          entry('garden/ref/soils', { kind: 'reference', date: undefined }),
          entry('garden/old', { date: '2025-01-01' }),
          entry('kitchen/new', { date: '2026-12-01' }),
          entry('secret/x'),
          entry('garden/lies', { area: 'kitchen' }),
          entry('garden/odd', { kind: 'file' }),
          entry('garden/../x'),
          entry('kitchen/new', { date: '2026-12-01' }),
          null,
        ],
      },
      shown,
    );
    expect(read?.items.map((r) => r.id)).toEqual(['kitchen/new', 'garden/old', 'garden/ref/soils']);
    expect(read?.partial).toBe(false);
    expect(reportList({ kind: 'tasks.reports', items: [], partial: true }, shown)?.partial).toBe(true);
    expect(reportList({ kind: 'tasks.report', items: [] }, shown)).toBeNull();
  });

  it('knows an id of a report from a path', () => {
    for (const id of ['garden/2026-11-02_beds', 'garden/ref/soils', 'garden/Übersicht 2']) expect(isReportId(id), id).toBe(true);
    const bad = ['garden', 'garden/', 'garden/a/b', 'garden/..', '../x', 'garden/ref/..', 'garden/a\\b', 'garden/a\nb', 3];
    for (const id of bad) expect(isReportId(id), String(id)).toBe(false);
  });

  it('keeps of the references only the open tasks and the reports of shown areas', () => {
    const doc = {
      kind: 'tasks.report',
      report: entry('garden/r'),
      text: 'x',
      refs: [
        { raw: 'a', kind: 'task', target: 'garden/open', done: false },
        { raw: 'b', kind: 'task', target: 'garden/finished', done: true },
        { raw: 'c', kind: 'task', target: 'secret/t', done: false },
        { raw: 'd', kind: 'report', target: 'garden/ref/soils' },
        { raw: 'e', kind: 'file', target: 'garden/x.csv' },
        { raw: 'f', kind: 'rule', target: 'GIT-05' },
        { raw: 'g', kind: 'report', target: 'secret/r' },
        { raw: 'h', kind: 'task', target: 'garden/unsaid' },
      ],
    };
    const read = reportDetail(doc, shown);
    expect(read?.refs.map((r) => r.raw)).toEqual(['a', 'd', 'h']);
    const table = refsOf(read?.refs ?? []);
    const target = table.refs('d');
    expect(target).toEqual({ kind: 'report', href: '#report=garden%2Fref%2Fsoils' });
    expect(table.open(target?.href ?? '')).toMatchObject({ kind: 'report', target: 'garden/ref/soils' });
    expect(table.refs('b')).toBeNull();
    expect(table.open('#task=secret%2Ft')).toBeNull();
    expect(reportDetail({ ...doc, report: entry('secret/r') }, shown)).toBeNull();
    expect(reportDetail({ ...doc, text_truncated: true }, shown)?.truncated).toBe(true);
  });

  it('finds by every word of the title or the id, in the chosen area and kind', () => {
    const doc = {
      kind: 'tasks.reports',
      items: [entry('garden/a', { title: 'Beds in autumn' }), entry('kitchen/b', { title: 'Oven' }), entry('garden/ref/soils', { kind: 'reference' })],
    };
    const items = reportList(doc, shown)?.items ?? [];
    const ids = (f: Partial<Parameters<typeof filterReports>[1]>) => filterReports(items, { text: '', area: '', kind: '', ...f }).map((r) => r.id);
    expect(ids({})).toHaveLength(3);
    expect(ids({ text: ' AUTUMN  beds ' })).toEqual(['garden/a']);
    expect(ids({ area: 'garden', kind: 'reference' })).toEqual(['garden/ref/soils']);
    expect(ids({ text: 'beds oven' })).toEqual([]);
  });

  it('has every text in both languages', () => {
    expect(Object.keys(REPORTS_TEXTS.en).sort()).toEqual(Object.keys(REPORTS_TEXTS.de).sort());
    for (const text of [...Object.values(REPORTS_TEXTS.de), ...Object.values(REPORTS_TEXTS.en)]) expect(text).not.toBe('');
  });
});
