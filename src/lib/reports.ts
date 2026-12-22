// The reports and reference works of the shown areas as the hub cut them for this phone (`tasks.reports`,
// `tasks.report`, MOB-02): checked here again (MSEC-13), filtered for the list, and the engine's table of references as
// the Markdown reader of the kit asks for it. Loaded with its view, not with the start of the page
// (tools/check-bundle-size.mjs).

import type { RefTarget } from 'appkit-ui/markdown';
import { isAreaName, isTaskId } from './parse';

export interface ReportBrief {
  id: string;
  area: string;
  kind: 'report' | 'reference';
  title: string;
  /** Its day (`YYYY-MM-DD`); null: a reference work without a "Stand" line, or a report without a day. */
  date: string | null;
}

/** What a tap on a reference opens: an open task, or another report. */
export interface ReportRef {
  raw: string;
  kind: 'task' | 'report';
  target: string;
}

export interface ReportDetail {
  report: ReportBrief;
  text: string;
  truncated: boolean;
  refs: ReportRef[];
}

/** The most entries, references and characters taken of one answer. */
export const MAX_REPORTS = 5000;
export const MAX_REFS = 2000;
export const MAX_TEXT = 1024 * 1024;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** An id of a report: `<area>/<name>`, or `<area>/ref/<name>` of a reference work; the name of a file, no path. */
export function isReportId(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 300) return false;
  const parts = value.split('/');
  if (parts.length !== 2 && !(parts.length === 3 && parts[1] === 'ref')) return false;
  const name = parts[parts.length - 1] ?? '';
  return isAreaName(parts[0]) && name !== '' && name !== '.' && name !== '..' && !name.includes('\\') && !/\p{Cc}/u.test(name);
}

/** An entry of a shown area (`shown`, the areas of the snapshot: `public` or `internal`); null for anything else. */
export function reportBrief(value: unknown, shown: ReadonlySet<string>): ReportBrief | null {
  if (!isObj(value)) return null;
  const { id, area, kind, title, date } = value;
  if (!isReportId(id) || !isAreaName(area) || !id.startsWith(`${area}/`) || !shown.has(area)) return null;
  if ((kind !== 'report' && kind !== 'reference') || typeof title !== 'string') return null;
  const day = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
  return { id, area, kind, title: title.slice(0, 500), date: day };
}

/** `tasks.reports`, newest first (without a day last); null when it is not that document. */
export function reportList(doc: unknown, shown: ReadonlySet<string>): { items: ReportBrief[]; partial: boolean } | null {
  if (!isObj(doc) || doc['kind'] !== 'tasks.reports' || !Array.isArray(doc['items'])) return null;
  const byId = new Map<string, ReportBrief>();
  for (const raw of doc['items'].slice(0, MAX_REPORTS)) {
    const entry = reportBrief(raw, shown);
    if (entry) byId.set(entry.id, entry);
  }
  const items = [...byId.values()].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.id.localeCompare(b.id));
  return { items, partial: doc['partial'] === true || doc['items'].length > MAX_REPORTS };
}

/**
 * `tasks.report`; null when it is not that document or its report is of no shown area. Of its references only those the
 * phone can open are kept: an open task and a report, both of a shown area (a finished task stays text: the phone has
 * no view of one).
 */
export function reportDetail(doc: unknown, shown: ReadonlySet<string>): ReportDetail | null {
  if (!isObj(doc) || doc['kind'] !== 'tasks.report' || typeof doc['text'] !== 'string') return null;
  const report = reportBrief(doc['report'], shown);
  if (report === null) return null;
  const refs: ReportRef[] = [];
  for (const entry of Array.isArray(doc['refs']) ? doc['refs'].slice(0, MAX_REFS) : []) {
    if (!isObj(entry)) continue;
    const { raw, kind, target, done } = entry;
    if (typeof raw !== 'string' || raw === '' || typeof target !== 'string') continue;
    if (!shown.has(target.split('/')[0] ?? '')) continue;
    if (kind === 'task' && isTaskId(target) && done !== true) refs.push({ raw, kind, target });
    else if (kind === 'report' && isReportId(target)) refs.push({ raw, kind, target });
  }
  const text = doc['text'];
  return { report, text: text.slice(0, MAX_TEXT), truncated: doc['text_truncated'] === true || text.length > MAX_TEXT, refs };
}

/** The references as the reader asks for them (`refs`), and what a tap on the drawn link opens (`open`). */
export function refsOf(refs: readonly ReportRef[]): { refs: (raw: string) => RefTarget | null; open: (href: string) => ReportRef | null } {
  const byRaw = new Map<string, RefTarget>();
  const byHref = new Map<string, ReportRef>();
  for (const ref of refs) {
    if (byRaw.has(ref.raw)) continue;
    const href = `#${ref.kind}=${encodeURIComponent(ref.target)}`;
    byRaw.set(ref.raw, { kind: ref.kind, href });
    byHref.set(href, ref);
  }
  return { refs: (raw) => byRaw.get(raw) ?? null, open: (href) => byHref.get(href) ?? null };
}

export interface ReportFilter {
  text: string;
  area: string;
  kind: '' | ReportBrief['kind'];
}

/** The entries whose title or id holds every word of `text`, of the chosen area and kind. */
export function filterReports(items: readonly ReportBrief[], filter: ReportFilter): ReportBrief[] {
  const words = filter.text.toLowerCase().split(/\s+/).filter((w) => w !== '');
  return items.filter((r) => {
    if (filter.area !== '' && r.area !== filter.area) return false;
    if (filter.kind !== '' && r.kind !== filter.kind) return false;
    const hay = `${r.title} ${r.id}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/**
 * Where the person is in the reports, kept while the page is open (the module lives as long as the page): back from a
 * task a report names, the same report is open again. `trail`: the reports gone through, the last one is shown.
 */
export const place: { filter: ReportFilter; trail: string[]; scroll: number } = {
  filter: { text: '', area: '', kind: '' },
  trail: [],
  scroll: 0,
};
