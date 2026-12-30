// The question cards of the learning paths (`tasks.learn_questions`, the operation `question_answer`). Which question is
// due, when it comes again and how often it was known are the engine's (MOB-05): this file checks what the hub sends
// (only paths of shown areas, MOB-02), picks, and keeps the place in a run. An answer says only whether the question was
// known; what the person typed stays in the run and never becomes part of an operation. It is sent at once and never
// queued: the engine counts it on the day it arrives, so a late one could replace a newer one of the PC.

import { isTaskId } from './parse';

/** The longest question, and the longest answer to compare with, that is shown (the engine cuts an answer there too). */
export const MAX_QUESTION = 4096;
/** The most questions one answer of the hub holds (the engine's own limit). */
export const MAX_QUESTIONS = 1000;
const MAX_TITLE = 500;

export interface AskedQuestion {
  path: string;
  area: string;
  title: string;
  /** The path is finished: its questions still come. */
  pathDone: boolean;
  index: number;
  key: string;
  text: string;
  /** The answer noted in the path; null: none is. */
  answer: string | null;
  state: 'due' | 'later' | 'new';
  /** The day of the last answer, whether it was known, and the day it comes again. */
  answered: string | null;
  known: boolean | null;
  due: string | null;
}

/** How many questions a path has, as the engine counts them. */
export interface QuestionPath {
  path: string;
  area: string;
  title: string;
  pathDone: boolean;
  total: number;
  due: number;
  new: number;
  nextDue: string | null;
}

export interface Questions {
  today: string;
  items: AskedQuestion[];
  paths: QuestionPath[];
  /** The engine cut the list: the rest is asked path by path. */
  truncated: boolean;
  /** Something could not be read on the PC. */
  partial: boolean;
}

export interface QuestionOp {
  op: 'question_answer';
  id: string;
  key: string;
  known: boolean;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.slice(0, MAX_QUESTIONS).filter(isObj) : []);
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
const count = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : 0);
const day = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const KEY = /^[0-9a-f]{16}$/;

/** The path of an entry, only when it lies in the shown area it names. */
function pathOf(v: Obj, shown: ReadonlySet<string>): { path: string; area: string; title: string; pathDone: boolean } | null {
  const { path, area } = v;
  if (!isTaskId(path) || typeof area !== 'string' || path.split('/')[0] !== area || !shown.has(area)) return null;
  return { path, area, title: text(v['title'], MAX_TITLE) || path, pathDone: v['path_done'] === true };
}

function asked(v: Obj, shown: ReadonlySet<string>): AskedQuestion | null {
  const head = pathOf(v, shown);
  const { key, state } = v;
  const words = text(v['text'], MAX_QUESTION);
  if (!head || typeof key !== 'string' || !KEY.test(key) || words.trim() === '') return null;
  if (state !== 'due' && state !== 'later' && state !== 'new') return null;
  const answer = text(v['answer'], MAX_QUESTION);
  return {
    ...head,
    index: count(v['index']),
    key,
    text: words,
    answer: answer.trim() === '' ? null : answer,
    state,
    answered: day(v['answered']),
    known: typeof v['known'] === 'boolean' ? v['known'] : null,
    due: day(v['due']),
  };
}

export const idOf = (q: Pick<AskedQuestion, 'path' | 'key'>): string => `${q.path}#${q.key}`;

/** The questions as the hub sends them, those of paths of `shown` areas; null: not such a document. */
export function questions(doc: unknown, shown: ReadonlySet<string>): Questions | null {
  if (!isObj(doc) || doc['kind'] !== 'tasks.learn_questions') return null;
  const today = day(doc['today']);
  if (today === null) return null;
  const items = new Map<string, AskedQuestion>();
  for (const entry of list(doc['items'])) {
    const q = asked(entry, shown);
    if (q && !items.has(idOf(q))) items.set(idOf(q), q);
  }
  const paths = new Map<string, QuestionPath>();
  for (const entry of list(doc['paths'])) {
    const head = pathOf(entry, shown);
    if (!head || paths.has(head.path)) continue;
    paths.set(head.path, { ...head, total: count(entry['total']), due: count(entry['due']), new: count(entry['new']), nextDue: day(entry['next_due']) });
  }
  return { today, items: [...items.values()], paths: [...paths.values()], truncated: doc['truncated'] === true, partial: doc['partial'] === true };
}

/** `doc` with the questions of `path` as a reading of that path alone gave them. */
export function withPath(doc: Questions, path: string, read: Questions): Questions {
  return { ...doc, items: [...doc.items.filter((q) => q.path !== path), ...read.items.filter((q) => q.path === path)] };
}

/** The paths of which a cut list may hold too few questions. */
export function cutPaths(doc: Questions): string[] {
  if (!doc.truncated) return [];
  return doc.paths.filter((p) => doc.items.filter((q) => q.path === p.path).length < p.total).map((p) => p.path);
}

/** How many questions are due, by the engine's counts (also right when the list is cut). */
export const dueCount = (doc: Questions): number => doc.paths.reduce((sum, p) => sum + p.due, 0);

/** The questions due, in the engine's order. */
export const dueQuestions = (doc: Questions): AskedQuestion[] => doc.items.filter((q) => q.state === 'due');

/** The questions of `path` never answered, in the order of its file. */
export const newQuestions = (doc: Questions, path: string): AskedQuestion[] =>
  doc.items.filter((q) => q.path === path && q.state === 'new').sort((a, b) => a.index - b.index);

/** The questions answered today: that answer can still be changed. */
export const answeredToday = (doc: Questions): AskedQuestion[] => doc.items.filter((q) => q.answered === doc.today);

/** The first day a question comes again; null: none waits. */
export const nextDay = (doc: Questions): string | null => doc.paths.flatMap((p) => (p.nextDue === null ? [] : [p.nextDue])).sort()[0] ?? null;

export interface Given {
  known: boolean;
  /** The day the question comes again, as the engine said it. */
  due: string | null;
}

export interface Card {
  question: AskedQuestion;
  /** What the person typed: it stays in the memory of the page and is never sent or stored. */
  draft: string;
  /** The answer to compare with is shown. */
  revealed: boolean;
  /** What the engine holds of today; null: nothing. */
  given: Given | null;
  /** An answer whose confirmation was lost: the questions are read again before anything is sent again. */
  lost: boolean | null;
  /** The answer that was lost turned out not to have arrived. */
  missed: boolean;
}

/** A run through some cards, kept in the memory of the page while another screen is shown. */
export interface CardRun {
  today: string;
  cards: Card[];
  at: number;
}

const givenToday = (q: AskedQuestion, today: string): Given | null => (q.answered === today && q.known !== null ? { known: q.known, due: q.due } : null);

export function newRun(qs: readonly AskedQuestion[], today: string): CardRun {
  return { today, at: 0, cards: qs.map((question) => ({ question, draft: '', revealed: false, given: givenToday(question, today), lost: null, missed: false })) };
}

/** The run of one question answered today, open at its answer: to change it. */
export function changeRun(q: AskedQuestion, today: string): CardRun {
  const run = newRun([q], today);
  return { ...run, cards: run.cards.map((c) => ({ ...c, revealed: true })) };
}

/** `run` with `change` in the card of `id`. */
export function changed(run: CardRun | null, id: string, change: Partial<Omit<Card, 'question'>>): CardRun | null {
  return run && { ...run, cards: run.cards.map((c) => (idOf(c.question) === id ? { ...c, ...change } : c)) };
}

/**
 * `run` after the questions were read again: what the engine holds of today is what a card shows, so an answer whose
 * confirmation was lost turns out as arrived or not. A question that is gone, and on a new day the ones answered before,
 * leave the run; null when none is left.
 */
export function reread(run: CardRun | null, doc: Questions): CardRun | null {
  if (!run) return null;
  const now = new Map(doc.items.map((q) => [idOf(q), q]));
  const cut = new Set(cutPaths(doc));
  const at = run.cards[run.at];
  const cards = run.cards.flatMap((card): Card[] => {
    const q = now.get(idOf(card.question));
    // Not in a list that is not whole: nothing is known about it.
    if (!q) return cut.has(card.question.path) || doc.partial ? [card] : [];
    if (doc.today !== run.today && card.given !== null) return [];
    const given = givenToday(q, doc.today);
    const arrived = card.lost !== null && given?.known === card.lost;
    return [{ ...card, question: q, given: given ?? card.given, lost: null, missed: card.lost === null ? card.missed && (given === null || given.known === card.given?.known) : !arrived }];
  });
  if (cards.length === 0) return null;
  const same = at ? cards.findIndex((c) => idOf(c.question) === idOf(at.question)) : -1;
  return { today: doc.today, cards, at: same >= 0 ? same : Math.min(run.at, cards.length - 1) };
}

/** `run` without the cards of areas that are not shown any more; null when none is left. */
export function onlyShown(run: CardRun | null, shown: ReadonlySet<string>): CardRun | null {
  if (!run || run.cards.every((c) => shown.has(c.question.area))) return run;
  const cards = run.cards.filter((c) => shown.has(c.question.area));
  return cards.length === 0 ? null : { ...run, cards, at: Math.min(run.at, cards.length - 1) };
}

export function countRun(run: CardRun): { known: number; missed: number; open: number } {
  const known = run.cards.filter((c) => c.given?.known === true).length;
  const missed = run.cards.filter((c) => c.given?.known === false).length;
  return { known, missed, open: run.cards.length - known - missed };
}

/** The unfinished paths answered in `run` of which no question is left to answer today. */
export function completed(doc: Questions, answered: ReadonlySet<string>): QuestionPath[] {
  return doc.paths.filter((p) => answered.has(p.path) && !p.pathDone && p.total > 0 && p.new === 0 && p.due === 0);
}

/** The operation that says whether `q` was known: its path, its key and yes or no, nothing else. */
export const answerOp = (q: AskedQuestion, known: boolean): QuestionOp => ({ op: 'question_answer', id: q.path, key: q.key, known });

/** The answer of the hub to `op`; `given` null: written, but it does not say what now stands. */
export function answerOf(doc: unknown, op: QuestionOp): { ok: true; given: Given | null } | { ok: false; code: string } {
  if (!isObj(doc)) return { ok: false, code: 'shape' };
  const entry = Array.isArray(doc['results']) ? doc['results'][0] : undefined;
  if (doc['ok'] === true && isObj(entry) && entry['ok'] === true) {
    const q = entry['question'];
    return { ok: true, given: isObj(q) && q['key'] === op.key && q['known'] === op.known ? { known: op.known, due: day(q['due']) } : null };
  }
  const error = isObj(entry) && isObj(entry['error']) ? entry['error'] : isObj(doc['error']) ? doc['error'] : {};
  return { ok: false, code: typeof error['code'] === 'string' ? error['code'] : 'shape' };
}
