// The decisions AI sessions made by themselves (`tasks.decisions`), as the hub gives them to a phone: of the shown areas,
// without who made them and where. This checks an answer of the hub before the view shows it (MSEC-02).

import { isAreaName, isDecisionId, isTaskId } from './parse';

export interface DecisionOption {
  n: number;
  text: string;
  effect?: string;
  /** What the session did. */
  ai: boolean;
  /** What the person picked, once answered. */
  chosen: boolean;
}

export interface Decision {
  id: string;
  area: string;
  title: string;
  question: string;
  why: string;
  important: boolean;
  irreversible: boolean;
  status: 'open' | 'ok' | 'other';
  options: DecisionOption[];
  /** The version an answer is given on (MOB-08). */
  etag: string;
  task?: string;
  decided?: string;
}

export interface Decisions {
  items: Decision[];
  partial: boolean;
}

/** The most decisions taken of one answer, and the longest text shown of one. */
export const MAX_DECISIONS = 500;
const MAX_TEXT = 2000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === 'string' ? v.slice(0, MAX_TEXT) : '');

function option(v: unknown): DecisionOption[] {
  if (!isObj(v)) return [];
  const n = v['n'];
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 20) return [];
  const effect = text(v['effect']);
  return [{ n, text: text(v['text']), ...(effect === '' ? {} : { effect }), ai: v['ai'] === true, chosen: v['chosen'] === true }];
}

/**
 * The answer of the hub, or null for anything else. Only decisions of the shown areas (`shown`), each once, with the
 * version and the options an answer needs. The important ones first, then the oldest.
 */
export function decisions(doc: unknown, shown: ReadonlySet<string>): Decisions | null {
  if (!isObj(doc) || doc['kind'] !== 'tasks.decisions' || !Array.isArray(doc['items'])) return null;
  const seen = new Set<string>();
  const items = doc['items'].slice(0, MAX_DECISIONS).flatMap((d): Decision[] => {
    if (!isObj(d)) return [];
    const { id, area, etag } = d;
    if (!isDecisionId(id) || !isAreaName(area) || !shown.has(area) || !id.startsWith(`${area}/`)) return [];
    if (typeof etag !== 'string' || etag === '' || etag.length > 200 || seen.has(id)) return [];
    const options = Array.isArray(d['options']) ? d['options'].slice(0, 20).flatMap(option) : [];
    if (options.length === 0) return [];
    seen.add(id);
    const task = d['task'];
    const decided = text(d['decided']);
    return [
      {
        id,
        area,
        etag,
        options,
        title: text(d['title']),
        question: text(d['question']),
        why: text(d['why']),
        important: d['weight'] === 'important',
        irreversible: d['reversible'] === false,
        status: d['status'] === 'ok' || d['status'] === 'other' ? d['status'] : 'open',
        ...(isTaskId(task) && shown.has(task.split('/')[0] ?? '') ? { task } : {}),
        ...(decided === '' ? {} : { decided }),
      },
    ];
  });
  items.sort((a, b) => Number(b.important) - Number(a.important) || (a.decided ?? '').localeCompare(b.decided ?? '') || a.id.localeCompare(b.id));
  return { items, partial: doc['partial'] === true || doc['items'].length > MAX_DECISIONS };
}
