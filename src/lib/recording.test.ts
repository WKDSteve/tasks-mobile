import { describe, expect, it, vi } from 'vitest';
import { askChapters, chaptersFor, isSound, linkedPartsOf, partsOf, readRecording, RecordingError, type PartRequest } from './recording';

const WHOLE = Uint8Array.from({ length: 10 }, (_, i) => i);

/** A hub that answers at most 4 bytes; `change` alters its answer to the n-th request. */
function hub(change: (n: number, answer: Response) => Response = (_, a) => a): { ask: PartRequest; asked: Record<string, string>[] } {
  const asked: Record<string, string>[] = [];
  const ask: PartRequest = async (headers) => {
    asked.push(headers);
    const start = Number(/^bytes=(\d+)-$/.exec(headers['Range'] ?? '')?.[1]);
    const part = WHOLE.slice(start, start + 4);
    const head = { 'Content-Type': 'video/webm', ETag: '"v1"', 'Content-Range': `bytes ${start}-${start + part.length - 1}/10` };
    return change(asked.length, new Response(part, { status: 206, headers: head }));
  };
  return { ask, asked };
}
const never = new AbortController().signal;
const problem = (read: Promise<unknown>) =>
  read.then(
    () => 'read',
    (e: unknown) => (e instanceof RecordingError ? e.problem : e),
  );

describe('a linked file read in parts', () => {
  it('asks for the link as the text has it, escaped once, and leaves its folders', async () => {
    const asked: string[] = [];
    const ask = async (query: string) => {
      asked.push(query);
      return new Response('');
    };
    await linkedPartsOf(ask, 'path', 'garden/rust', "../../Lit/A%20b (c)'s.pdf")({}, never);
    expect(asked).toEqual(['linked_file?kind=path&id=garden/rust&link=../../Lit/A%2520b%20%28c%29%27s.pdf']);
  });
});

describe('a recording read in parts', () => {
  it('asks on from where the last part ended, of the same version, and puts the parts together', async () => {
    const { ask, asked } = hub();
    const heard = vi.fn();
    const blob = await readRecording(ask, never, heard);
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(WHOLE);
    expect(blob.type).toBe('video/webm');
    expect(asked).toEqual([{ Range: 'bytes=0-' }, { Range: 'bytes=4-', 'If-Range': '"v1"' }, { Range: 'bytes=8-', 'If-Range': '"v1"' }]);
    // the size is known before a byte is taken
    expect(heard.mock.calls[0]).toEqual([0, 10]);
    expect(heard.mock.calls.at(-1)).toEqual([10, 10]);
  });

  it('takes a small recording in one answer', async () => {
    const blob = await readRecording(async () => new Response('all', { headers: { 'Content-Type': 'audio/mpeg' } }), never);
    expect([await blob.text(), blob.type]).toEqual(['all', 'audio/mpeg']);
  });

  it('never puts parts of two versions together', async () => {
    const other = (a: Response) => new Response(a.body, { status: 206, headers: { ...Object.fromEntries(a.headers), etag: '"v2"' } });
    expect(await problem(readRecording(hub((n, a) => (n === 2 ? other(a) : a)).ask, never))).toBe('changed');
    expect(await problem(readRecording(hub((n, a) => (n === 2 ? new Response('new') : a)).ask, never))).toBe('changed');
    expect(await problem(readRecording(hub((n, a) => (n === 2 ? new Response('', { status: 413 }) : a)).ask, never))).toBe('changed');
  });

  it('says what the hub refuses, and takes no answer that is not the part asked for', async () => {
    const answer = (status: number, headers = {}) => problem(readRecording(async () => new Response('abc', { status, headers }), never));
    expect(await answer(403)).toBe('not_here');
    expect(await answer(404)).toBe('missing');
    expect(await answer(503)).toBe('failed');
    expect(await answer(206)).toBe('failed');
    expect(await answer(206, { 'Content-Range': 'bytes 4-6/10' })).toBe('failed');
    expect(await answer(206, { 'Content-Range': 'bytes 0-3/10' })).toBe('failed');
  });

  it('ends when the player turns away, before the bytes of a part are taken', async () => {
    const stop = new AbortController();
    const { ask, asked } = hub();
    await expect(readRecording(ask, stop.signal, () => stop.abort())).rejects.toThrow();
    expect(asked).toHaveLength(1);
  });
});

it('names the report and the file so that nothing of a name is read as part of the address', async () => {
  const ask = vi.fn(async (_query: string, _init: RequestInit) => new Response('', { status: 403 }));
  await partsOf(ask, 'garden/ref/a&b', "assets/a b/it's (1)#?.webm")({ Range: 'bytes=4-' }, never);
  expect(ask.mock.calls[0]![0]).toBe('media?kind=report&id=garden/ref/a%26b&file=assets/a%20b/it%27s%20%281%29%23%3F.webm');
  expect(ask.mock.calls[0]![1].headers).toEqual({ Range: 'bytes=4-' });
  // A hub without chapters for a phone, or one that is gone: none, and no error.
  expect(await askChapters(ask, 'garden/a', 'assets/a.webm')).toEqual([]);
  expect(ask.mock.calls[1]![0]).toBe('chapters?kind=report&id=garden/a');
  expect(await askChapters(() => Promise.reject(new Error('gone')), 'garden/a', 'assets/a.webm')).toEqual([]);
});

describe('the chapters of a recording', () => {
  const doc = (chapters: unknown) => ({ kind: 'tasks.chapters', recordings: [{ asset: 'assets/a.webm', chapters }] });

  it('are in seconds, run to the next one, and hide no sign in a title', () => {
    const list = [{ start_ms: 0, title: `In${String.fromCodePoint(0x202e)}tro` }, { start_ms: 65_000, end_ms: 90_000, title: 'Budget' }, { start_ms: 95_000, title: 'End' }];
    const read = chaptersFor(doc(list), 'assets/a.webm');
    expect(read.map((c) => [c.start, c.end])).toEqual([[0, 65], [65, 90], [95, Number.POSITIVE_INFINITY]]);
    expect(read[0]!.title).toContain('202E');
  });

  it('are none for another recording, another document or a chapter that is none', () => {
    expect(chaptersFor(doc([{ start_ms: 0, title: 'A' }]), 'assets/b.webm')).toEqual([]);
    expect(chaptersFor({ ...doc([{ start_ms: 0, title: 'A' }]), kind: 'tasks.task' }, 'assets/a.webm')).toEqual([]);
    expect(chaptersFor(doc([{ start_ms: -1, title: 'A' }, { start_ms: 0 }, null, 'x']), 'assets/a.webm')).toEqual([]);
    expect(chaptersFor(null, 'assets/a.webm')).toEqual([]);
  });
});

it('knows a sound alone by its ending', () => {
  expect(['assets/a.MP3', 'assets/a.webm', 'assets/a.ogg'].map(isSound)).toEqual([true, false, false]);
});
