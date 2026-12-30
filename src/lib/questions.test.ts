import { describe, expect, it } from 'vitest';
import {
  answeredToday, answerOf, answerOp, changed, changeRun, completed, countRun, cutPaths, dueCount, dueQuestions, idOf, MAX_QUESTION, newQuestions, newRun,
  nextDay, onlyShown, questions, reread, withPath, type Questions,
} from './questions';
import { QUESTION_TEXTS } from './questionsTexts';

const shown = new Set(['garden', 'kitchen']);
const K1 = 'e9a101d1fe8eea39';
const K2 = 'e9a101d1fe8eea40';
type Obj = Record<string, unknown>;
const item = (over: Obj = {}): Obj => ({ path: 'garden/rust', area: 'garden', title: 'Rust', index: 1, key: K1, text: 'What?', answer: 'That.', state: 'due', streak: 0, ...over });
const path = (over: Obj = {}): Obj => ({ path: 'garden/rust', area: 'garden', title: 'Rust', total: 1, due: 1, new: 0, ...over });
const doc = (over: Obj = {}): Obj => ({ kind: 'tasks.learn_questions', today: '2026-01-02', items: [item()], paths: [path()], truncated: false, partial: false, ...over });
const read = (over: Obj = {}): Questions => questions(doc(over), shown)!;

describe('the questions as the hub sends them', () => {
  it('drops what is of no shown area, of a path and an area that disagree, without a key, and named twice (MOB-02)', () => {
    const got = read({
      items: [
        item(),
        item({ text: 'again' }),
        item({ path: 'secret/x', area: 'secret' }),
        item({ path: 'secret/x', key: K2 }),
        item({ area: 'kitchen', key: K2 }),
        item({ path: '../x', key: K2 }),
        item({ key: 'E9A1' }),
        item({ key: K2, state: 'odd' }),
        item({ key: K2, text: '  ' }),
        'x',
      ],
      paths: [path(), path({ path: 'secret/x', area: 'secret' }), path({ path: 'secret/x' })],
    });
    expect(got.items.map((q) => [idOf(q), q.text])).toEqual([[`garden/rust#${K1}`, 'What?']]);
    expect(got.paths.map((p) => p.path)).toEqual(['garden/rust']);
  });

  it('reads only what it knows, and cuts a text that is too long', () => {
    const [q] = read({ items: [item({ text: 'x'.repeat(9000), answer: 'y'.repeat(9000), answered: 'yesterday', known: 'yes', due: 7, file: 'E:/v' })] }).items;
    expect(q!.text).toHaveLength(MAX_QUESTION);
    expect(q!.answer).toHaveLength(MAX_QUESTION);
    expect([q!.answered, q!.known, q!.due]).toEqual([null, null, null]);
    expect(q).not.toHaveProperty('file');
    expect(read({ items: [item({ answer: ' ' })] }).items[0]!.answer).toBeNull();
  });

  it('is no document of another kind or without its day', () => {
    expect(questions({ kind: 'tasks.paths' }, shown)).toBeNull();
    expect(questions(doc({ today: 'x' }), shown)).toBeNull();
    expect(questions(null, shown)).toBeNull();
  });

  it('picks what is due, new, answered today and next, by the words and counts of the engine', () => {
    const got = read({
      items: [
        item({ state: 'later', answered: '2026-01-02', known: true, due: '2026-01-09' }),
        item({ key: K2, state: 'new', index: 3 }),
        item({ key: 'e9a101d1fe8eea41', state: 'new', index: 2 }),
        item({ key: 'e9a101d1fe8eea42' }),
      ],
      paths: [path({ due: 5, next_due: '2026-01-09' }), path({ path: 'kitchen/x', area: 'kitchen', due: 2, next_due: '2026-01-04' })],
    });
    expect(dueQuestions(got).map((q) => q.key)).toEqual(['e9a101d1fe8eea42']);
    expect(newQuestions(got, 'garden/rust').map((q) => q.index)).toEqual([2, 3]);
    expect(answeredToday(got).map((q) => q.key)).toEqual([K1]);
    expect(dueCount(got)).toBe(7);
    expect(nextDay(got)).toBe('2026-01-04');
  });

  it('names the paths a cut list may miss questions of, and takes them from a reading of their own', () => {
    expect(cutPaths(read({ paths: [path({ total: 3 })] }))).toEqual([]);
    const cut = read({ truncated: true, paths: [path({ total: 2 }), path({ path: 'kitchen/x', area: 'kitchen', total: 0 })] });
    expect(cutPaths(cut)).toEqual(['garden/rust']);
    const one = read({ items: [item({ text: 'new text' }), item({ key: K2 }), item({ path: 'kitchen/x', area: 'kitchen' })] });
    const whole = withPath(cut, 'garden/rust', one);
    expect(whole.items.map((q) => q.text)).toEqual(['new text', 'What?']);
    expect(cutPaths(whole)).toEqual([]);
  });
});

describe('a run through the cards', () => {
  const two = read({ items: [item(), item({ key: K2 })], paths: [path({ total: 2 })] });
  const id = `garden/rust#${K1}`;
  const answered = (known: boolean): Questions =>
    read({ items: [item({ state: 'later', answered: '2026-01-02', known, due: '2026-01-03' }), item({ key: K2 })], paths: [path({ total: 2 })] });

  it('sends the path, the key and yes or no, never what was typed', () => {
    const run = changed(newRun(two.items, two.today), id, { draft: 'my own words' })!;
    expect(answerOp(run.cards[0]!.question, true)).toEqual({ op: 'question_answer', id: 'garden/rust', key: K1, known: true });
  });

  it('an answer whose confirmation was lost arrived when the engine holds it, and not when it holds none or the other', () => {
    const lost = changed(newRun(two.items, two.today), id, { lost: true, draft: 'mine' });
    expect(reread(lost, answered(true))!.cards[0]).toMatchObject({ lost: null, missed: false, given: { known: true, due: '2026-01-03' }, draft: 'mine' });
    expect(reread(lost, answered(false))!.cards[0]).toMatchObject({ lost: null, missed: true, given: { known: false } });
    expect(reread(lost, two)!.cards[0]).toMatchObject({ lost: null, missed: true, given: null });
  });

  it('nothing is concluded from a list that does not hold the question', () => {
    const lost = changed(newRun(two.items, two.today), id, { lost: true });
    expect(reread(lost, { ...two, items: [], truncated: true })!.cards[0]!.lost).toBe(true);
    expect(reread(lost, { ...two, items: [], partial: true })!.cards[0]!.lost).toBe(true);
    expect(reread(lost, { ...two, items: [] })).toBeNull();
  });

  it('stays at its card when another leaves; on a new day the ones answered before leave', () => {
    const at1 = { ...newRun(two.items, two.today), at: 1 };
    const without = reread(at1, { ...two, items: two.items.slice(1) })!;
    expect([without.at, without.cards.map((c) => c.question.key)]).toEqual([0, [K2]]);
    const given = changed(newRun(two.items, two.today), id, { given: { known: true, due: '2026-01-09' } });
    const tomorrow = reread(given, { ...two, today: '2026-01-03' })!;
    expect([tomorrow.today, tomorrow.cards.map((c) => c.question.key)]).toEqual(['2026-01-03', [K2]]);
  });

  it('loses the cards of an area that is not shown any more', () => {
    const run = newRun(two.items, two.today);
    expect(onlyShown(run, shown)).toBe(run);
    expect(onlyShown(run, new Set(['kitchen']))).toBeNull();
  });

  it('opens one answered today at its answer with the choice that stands, and counts a run', () => {
    const doc2 = answered(false);
    const run = changeRun(doc2.items[0]!, doc2.today);
    expect(run.cards[0]).toMatchObject({ revealed: true, given: { known: false, due: '2026-01-03' } });
    expect(countRun(newRun(doc2.items, doc2.today))).toEqual({ known: 0, missed: 1, open: 1 });
  });

  it('names an unfinished path without a question left to answer, only when it was answered in the run', () => {
    const done = read({ paths: [path({ due: 0 }), path({ path: 'garden/b', due: 0, new: 1 }), path({ path: 'garden/c', due: 0, path_done: true }), path({ path: 'garden/d', due: 0 })] });
    expect(completed(done, new Set(['garden/rust', 'garden/b', 'garden/c'])).map((p) => p.path)).toEqual(['garden/rust']);
  });
});

describe('the answer to an answer', () => {
  const op = answerOp(read().items[0]!, true);
  const result = (entry: Obj, ok = true): Obj => ({ kind: 'tasks.result', ok, results: [entry] });

  it('says the day the question comes again', () => {
    expect(answerOf(result({ ok: true, question: { key: K1, known: true, due: '2026-01-09' } }), op)).toEqual({ ok: true, given: { known: true, due: '2026-01-09' } });
  });
  it('is no word about another question or another choice', () => {
    expect(answerOf(result({ ok: true, question: { key: K2, known: true, due: '2026-01-09' } }), op)).toEqual({ ok: true, given: null });
    expect(answerOf(result({ ok: true, question: { key: K1, known: false } }), op)).toEqual({ ok: true, given: null });
    expect(answerOf(result({ ok: true }), op)).toEqual({ ok: true, given: null });
  });
  it('names a refusal by its code', () => {
    expect(answerOf(result({ ok: false, error: { code: 'not_found' } }, false), op)).toEqual({ ok: false, code: 'not_found' });
    expect(answerOf('x', op)).toEqual({ ok: false, code: 'shape' });
  });
});

it('the texts are there in both languages', () => {
  expect(Object.keys(QUESTION_TEXTS.de).sort()).toEqual(Object.keys(QUESTION_TEXTS.en).sort());
  for (const lang of ['de', 'en'] as const) for (const text of Object.values(QUESTION_TEXTS[lang])) expect(text.trim()).not.toBe('');
});
