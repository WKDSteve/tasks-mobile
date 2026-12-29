// The short report on the phone (experimental): read only, what the hub of the PC counts and what was written about the
// hours (`ALL/ROADMAP/kurzberichte/`). The form of those files is read as the page of the PC reads it
// (tasks-desktop, ui/src/lib/brief.ts); the two keep the same cases. Times are milliseconds since 1970.

import { freshAt } from './storage';

export const PRESETS = ['1h', 'today', '4h', '8h', '12h', '24h', 'week'] as const;
export type Preset = (typeof PRESETS)[number];

const HOUR = 3_600_000;
/** The longest range the hub answers. */
export const MAX_SPAN = 32 * 24 * HOUR;

/** The span a preset stands for at `now`, in whole seconds. */
export function span(preset: Preset, now: number): { from: number; to: number } {
  const from = preset === 'today' ? new Date(now).setHours(0, 0, 0, 0) : now - (preset === 'week' ? 7 * 24 : Number.parseInt(preset, 10)) * HOUR;
  return { from: Math.floor(from / 1000) * 1000, to: Math.ceil(now / 1000) * 1000 };
}

export const spanOk = (from: number, to: number): boolean => Number.isFinite(from) && Number.isFinite(to) && from < to && to - from <= MAX_SPAN;

export interface ReportFile {
  name: string;
  text: string;
}

export interface Stretch {
  from: number;
  to: number;
  text: string;
}

const OFFSET = /^([+-])(\d\d):?(\d\d)$/;
const offsetOf = (text: string): number | null => {
  const m = OFFSET.exec(text);
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * HOUR + Number(m[3]) * 60_000) : null;
};

const HOURS = /^(\d{1,2}):(\d\d) bis (\d{1,2}):(\d\d)(?:\s+\(?([+-]\d\d:?\d\d)\)?)?$/;

/** The text of a section without its `Zahlen:` line. */
function body(lines: string[]): string {
  const at = lines.findIndex((line) => line.trim() !== '');
  return (at >= 0 && (lines[at] as string).trim().startsWith('Zahlen:') ? lines.slice(at + 1) : lines).join('\n').trim();
}

/** The hours of the files of a day that fall into the span, newest first; what is in another form is left out. */
export function stretchesIn(files: readonly ReportFile[], from: number, to: number): Stretch[] {
  const out: Stretch[] = [];
  for (const file of files) {
    const day = /^(\d{4})-(\d\d)-(\d\d)\.md$/.exec(file.name);
    if (!day) continue;
    const utc = Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3]));
    let tz: string | undefined;
    let part: { from: number; to: number; lines: string[] } | null = null;
    const close = (): void => {
      if (part && part.from < to && part.to > from) out.push({ from: part.from, to: part.to, text: body(part.lines) });
      part = null;
    };
    for (const line of file.text.split(/\r?\n/)) {
      if (!line.startsWith('## ')) {
        if (part) part.lines.push(line);
        else tz ??= /^tz:\s*(\S+)\s*$/.exec(line)?.[1];
        continue;
      }
      close();
      const m = HOURS.exec(line.slice(3).trim());
      if (!m) continue;
      // Without `tz:` a time is read as one of this phone.
      const offset = (m[5] === undefined ? null : offsetOf(m[5])) ?? (tz === undefined ? null : offsetOf(tz)) ?? -new Date(utc).getTimezoneOffset() * 60_000;
      const at = (h: string, min: string): number => utc + Number(h) * HOUR + Number(min) * 60_000 - offset;
      const start = at(m[1] as string, m[2] as string);
      let end = at(m[3] as string, m[4] as string);
      // Over midnight: it belongs to the file of its start.
      if (end <= start) end += 24 * HOUR;
      part = { from: start, to: end, lines: [] };
    }
    close();
  }
  return out.toSorted((a, b) => b.from - a.from);
}

export interface Brief {
  commits: number;
  feat: number;
  fix: number;
  /** Task files new and finished in the span; null when the vault's log could not be read. */
  tasks: { new: number; done: number } | null;
  files: ReportFile[];
}

const count = (value: unknown): number => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0);
const record = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** The hub's answer; null for anything that is not one. */
export function readBrief(doc: unknown): Brief | null {
  const d = record(doc);
  if (d.kind !== 'hub.brief') return null;
  let commits = 0;
  let feat = 0;
  let fix = 0;
  for (const repo of list(d.repos)) {
    const counts = record(record(repo).counts);
    feat += count(counts.feat);
    fix += count(counts.fix);
    commits += count(counts.feat) + count(counts.fix) + count(counts.perf) + count(counts.docs) + count(counts.other);
  }
  const tasks = d.tasks === null || d.tasks === undefined ? null : record(d.tasks);
  const files = list(d.files).flatMap((entry) => {
    const f = record(entry);
    return typeof f.name === 'string' && typeof f.text === 'string' ? [{ name: f.name, text: f.text }] : [];
  });
  return { commits, feat, fix, tasks: tasks && { new: count(tasks.new), done: count(tasks.done) }, files };
}

export interface BriefDecision {
  id: string;
  title: string;
  by: string;
  at: number;
  /** The task it is about, if it names one. */
  task: string | null;
}

/** The decisions of `tasks.decisions` made in the span, newest first; empty for anything else. */
export function decisionsIn(doc: unknown, from: number, to: number): BriefDecision[] {
  const d = record(doc);
  if (d.kind !== 'tasks.decisions') return [];
  return list(d.items)
    .map((entry) => {
      const i = record(entry);
      return { id: String(i.id), title: String(i.title), by: String(i.by), at: Date.parse(String(i.decided)), task: typeof i.task === 'string' ? i.task : null };
    })
    .filter((i) => i.at >= from && i.at <= to)
    .toSorted((a, b) => b.at - a.at);
}

const KEPT = 'tasks-mobile.brief';

/** The last answer read, for a phone without its PC; goes with the pairing, and when the PC gives none any more. */
export interface Kept {
  at: number;
  from: number;
  to: number;
  doc: unknown;
  decisions: unknown;
}

export function keepBrief(kept: Kept): void {
  try {
    localStorage.setItem(KEPT, JSON.stringify(kept));
  } catch {
    // Full or closed storage: nothing to show offline.
  }
}

/** The kept answer; one too old to show (MOB-08), or in another form, is deleted. */
export function keptBrief(now: Date): Kept | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as Kept | null;
    if (kept && [kept.at, kept.from, kept.to].every(Number.isFinite) && freshAt(kept.at, now)) return kept;
  } catch {
    // Not readable: gone with the rest below.
  }
  forgetBrief();
  return null;
}

export function forgetBrief(): void {
  try {
    localStorage.removeItem(KEPT);
  } catch {
    // Nothing was kept there then.
  }
}
