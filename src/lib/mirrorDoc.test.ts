import { describe, expect, it } from 'vitest';
import { FakeMirror } from './fakeMirror';
import { FakeSource } from './fakeSource';
import { mirrorDoc, pcState, restorePcState, wishResult } from './mirrorDoc';
import { ExportClassError, ShapeError } from './parse';

const NOW = new Date('2026-12-28T12:00:00Z');

async function example(over: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  const mirror = new FakeMirror(new FakeSource(), () => NOW);
  return { ...(JSON.parse(await mirror.read()) as Record<string, unknown>), ...over };
}
const read = (doc: unknown) => mirrorDoc(JSON.stringify(doc));

describe('the document of the mirror', () => {
  it('is the export file, with the documents of the routes beside it', async () => {
    const doc = read(await example());
    expect(doc.at).toBe('2026-12-28T11:55:00.000Z');
    expect([...doc.classes]).toEqual([['garden', 'public'], ['kitchen', 'internal']]);
    expect(doc.view.tasks.some((t) => t.id === 'garden/water-the-plants')).toBe(true);
    expect(doc.of('task', 'garden/water-the-plants')?.['kind']).toBe('tasks.task');
    expect(doc.one('contacts')?.['kind']).toBe('tasks.contacts');
    expect(doc.of('task', 'garden/no-such-task')).toBeUndefined();
    // the synthetic PC cuts what may not leave it
    expect(JSON.stringify(await example())).not.toContain('SECRET-MARKER');
  });

  it('may come without the documents: then only the list is there', async () => {
    const doc = await example();
    delete doc['documents'];
    expect(read(doc).view.tasks.length).toBeGreaterThan(0);
    expect(read(doc).one('paths')).toBeUndefined();
  });

  it('is refused whole when any part names an area that is not released (MOB-02)', async () => {
    const whole = (await example())['documents'] as Record<string, unknown>;
    const secret = [
      { ...whole, task: [{ kind: 'tasks.task', task: { id: 'vault-secret/x', area: 'vault-secret', title: 'x' } }] },
      { ...whole, meetings: { kind: 'tasks.meetings', items: [{ id: 'garden/a', area: 'loose' }] } },
      { ...whole, contact: [{ kind: 'tasks.contact', contact: { id: 'garden/a', area: 'garden' }, history: [{ id: 'vault-secret/talk', title: 'x' }] }] },
      { ...whole, learn_next: { kind: 'tasks.learn_next', items: [{ path: 'vault-secret/p', title: 'x' }] } },
      { ...whole, task: [{ kind: 'tasks.task', task: { id: 'garden/a', area: 'garden', touches: ['vault-secret/plan'] } }] },
      { ...whole, unknown_part: [{ areas: ['garden', 'vault-secret'] }] },
    ];
    for (const documents of secret) {
      const doc = await example({ documents });
      expect(() => read(doc)).toThrow(ExportClassError);
    }
    // and by the checks of the export file itself
    const areas = [...((await example())['areas'] as unknown[]), { name: 'diary', data_class: 'private' }];
    const doc = await example({ areas });
    expect(() => read(doc)).toThrow(ExportClassError);
  });

  it('is refused when it is no such document', async () => {
    expect(() => mirrorDoc('not json')).toThrow(ShapeError);
    expect(() => mirrorDoc('x'.repeat(8 * 1024 * 1024 + 1))).toThrow(ShapeError);
    const list = await example({ documents: [] });
    expect(() => read(list)).toThrow(ShapeError);
    const part = await example({ documents: { task: {} } });
    expect(() => read(part)).toThrow(ShapeError);
  });

  it('takes words with a slash in a text for no id', async () => {
    const doc = await example({ documents: { task: [{ kind: 'tasks.task', task: { id: 'garden/a', area: 'garden', title: 'and/or' }, body: 'yes/no' }] } });
    expect(read(doc).of('task', 'garden/a')).toBeDefined();
  });
});

describe('the result of a wish', () => {
  const asked = new Set(['id-1']);
  const result = (over: Record<string, unknown>) => JSON.stringify({ kind: 'tasks.wish_result', schema: 1, id: 'id-1', outcome: 'applied', ...over });

  it('is taken only for a wish that was asked for, and only when it is one', () => {
    expect(wishResult(result({}), asked)).toEqual({ id: 'id-1', outcome: 'applied', code: 'applied', message: '' });
    expect(wishResult(result({ outcome: 'refused', code: 'not_found', message: 'gone' }), asked)).toEqual({ id: 'id-1', outcome: 'refused', code: 'not_found', message: 'gone' });
    for (const bad of [{ id: 'id-2' }, { outcome: 'done' }, { outcome: undefined }, { schema: 2 }, { kind: 'tasks.result' }]) expect(wishResult(result(bad), asked)).toBeNull();
    expect(wishResult('{', asked)).toBeNull();
    expect(wishResult('null', asked)).toBeNull();
    expect(wishResult(result({ message: 'x'.repeat(600 * 1024) }), asked)).toBeNull();
  });

  it('keeps no code that is no word', () => {
    expect(wishResult(result({ outcome: 'refused', code: '<b>' }), asked)?.code).toBe('refused');
  });
});

describe("the PC's state of a conflict", () => {
  const set = { op: 'set', id: 'garden/water-the-plants', patch: { status: 'parked' }, if_match: 'e1' } as const;

  it('is what the result says, if it is that very task, else what the mirror says', async () => {
    const mirror = read(await example());
    const said = (over: Record<string, unknown>) => ({ kind: 'tasks.task', task: { id: 'garden/water-the-plants', area: 'garden', title: 'Water', status: 'doing', remind: '2027-01-02', remind_at: '09:00', ...over } });
    expect(pcState(set, said({}), mirror)).toEqual({ title: 'Water', at: null, status: 'doing', remind: '2027-01-02', remindAt: '09:00' });
    // another task, or one of an area that is not released, is not shown for it
    expect(pcState(set, said({ id: 'garden/other' }), mirror)?.at).toBe(mirror.at);
    expect(pcState(set, said({ touches: ['vault-secret/x'] }), mirror)?.at).toBe(mirror.at);
    expect(pcState(set, undefined, mirror)?.at).toBe(mirror.at);
    expect(pcState(set, undefined, null)).toBeNull();
    expect(pcState({ ...set, id: 'garden/gone' }, undefined, mirror)).toBeNull();
  });

  it('is there from the list alone when the mirror has no document of the task', async () => {
    const doc = await example();
    delete doc['documents'];
    expect(pcState(set, undefined, read(doc))).toMatchObject({ at: '2026-12-28T11:55:00.000Z' });
  });

  it('names the point of a path', async () => {
    const mirror = read(await example());
    const path = (mirror.one('paths')!['items'] as { id: string }[])[0]!.id;
    const point = (mirror.of('path', path)!['nodes'] as { key: string; label: string; state: string }[])[1]!;
    expect(pcState({ op: 'node_set', id: path, point: point.key, state: 'learned', if_match: 'e1' }, undefined, mirror)?.point).toEqual({ label: point.label, state: point.state });
  });

  it('is checked when it is read back from the phone', () => {
    expect(restorePcState({ title: 'x', at: null, status: 'doing', remind: '2027-01-02', remindAt: '09:00', more: 1 })).toEqual({ title: 'x', at: null, status: 'doing', remind: '2027-01-02', remindAt: '09:00' });
    expect(restorePcState({ title: 'x', at: null, status: '__proto__', remind: 'soon', remindAt: '09:00', point: { label: 'l', state: 'toString' } })).toEqual({ title: 'x', at: null });
    for (const bad of [null, 'gone', {}, { title: 'x' }, { title: 'x', at: 'soon' }]) expect(restorePcState(bad)).toBeNull();
  });
});
