import { describe, expect, it } from 'vitest';
import { isEntryId, isListId, listBrief, listDetail, listList, ShapeError } from './parse';
import cases from './entryTags.cases.json';
import { splitTags } from './listWrites';
import { allows, DEFAULT_RIGHTS, rightFor, rightsOf } from './rights';

describe('the lists a phone is given (the hub cut them by class; the page checks again)', () => {
  const head = (id: string, extra: Record<string, unknown> = {}) => ({ id, title: id, total: 2, open: 1, etag: 'e', ...extra });

  it('shows a list with no class, public or internal; anything else is not shown, whoever sent it', () => {
    const doc = {
      kind: 'tasks.checklists',
      items: [
        head('_list-a'),
        head('_list-b', { class: 'public' }),
        head('_list-c', { class: 'internal' }),
        head('_list-d', { class: 'private' }),
        head('_list-e', { class: 'Internal ' }),
        head('_list-f', { class: 3 }),
        head('_list-g', { class: null }),
        head('not-a-list'),
      ],
    };
    expect(listList(doc).lists.map((l) => l.id)).toEqual(['_list-a', '_list-b', '_list-c']);
  });

  it('refuses a list it may not show, and an entry of another list', () => {
    expect(() => listDetail({ kind: 'tasks.checklist', list: head('_list-d', { class: 'private' }), items: [] })).toThrow(ShapeError);
    expect(() => listDetail({ kind: 'tasks.checklist', items: [] })).toThrow(ShapeError);
    const doc = {
      kind: 'tasks.checklist',
      list: head('_list-a'),
      items: [
        { id: '_list-a/x', title: 'mine', done: '2026-12-01', etag: 'e1' },
        { id: '_list-secret/y', title: 'of another list' },
        { id: 'area/z', title: 'a task' },
      ],
    };
    const read = listDetail(doc);
    expect(read.entries.map((e) => [e.id, e.done])).toEqual([['_list-a/x', true]]);
  });

  it('knows the ids of lists and of their entries', () => {
    for (const ok of ['_list-a', '_list-a-b1']) expect(isListId(ok)).toBe(true);
    for (const bad of ['_list-', '_list-A', '_list-a/b', 'a', '_list-a--b', '']) expect(isListId(bad)).toBe(false);
    expect(isEntryId('_list-a/milch')).toBe(true);
    for (const bad of ['_list-a', '_list-a/', '_list-a/../x', '_list-a/.x', '_list-a/x/y', 'area/x']) expect(isEntryId(bad)).toBe(false);
    expect(listBrief({ id: '_list-a', title: 5 })).toBeNull();
  });

  it('writes an entry at `create` and ticks one at `change`, nothing of a list class', () => {
    expect(rightFor({ op: 'entry_add', list: '_list-a', id: '_list-a/x', title: 't' })).toBe('create');
    expect(rightFor({ op: 'entry_set', id: '_list-a/x', done: true })).toBe('change');
    expect(allows(rightsOf('read'), { op: 'entry_add', list: '_list-a', id: '_list-a/x', title: 't' })).toBe(false);
    expect(allows(DEFAULT_RIGHTS, { op: 'entry_set', id: '_list-a/x', done: true })).toBe(true);
  });
});

describe('the #words of a typed line', () => {
  it('are split as the engine splits them (the hub holds the same cases against the engine)', () => {
    for (const { line, title, tags } of cases) {
      const got = splitTags(line);
      expect(got.title, line).toBe(title);
      // The engine makes them lower case (ASCII only) and takes each once.
      expect([...new Set(got.tags.map((t) => t.replace(/[A-Z]/g, (c) => c.toLowerCase())))], line).toEqual(tags);
    }
  });
});
