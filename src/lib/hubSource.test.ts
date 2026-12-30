import { describe, expect, it, vi } from 'vitest';
import { HubSource } from './hubSource';
import { AnswerLost, HubRefused, Unpaired, Unreachable } from './source';

const TOKEN = 'ab'.repeat(32);

interface Call {
  url: string;
  init: RequestInit;
}

function hub(routes: Record<string, () => Response | Promise<Response>>): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const fetchFn = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    const path = url.split('?')[0] ?? url;
    const route = routes[path];
    if (!route) return new Response('{}', { status: 404 });
    return route();
  }) as typeof fetch;
  return { fetch: fetchFn, calls };
}

const json = (doc: unknown, status = 200) => new Response(JSON.stringify(doc), { status, headers: { 'Content-Type': 'application/json' } });

const areas = () => json({ kind: 'tasks.areas', areas: [{ name: 'garden', data_class: 'public' }, { name: 'secret', data_class: 'private' }] });
const snapshot = () =>
  json({
    kind: 'tasks.snapshot',
    rev: 'r1',
    areas: [
      { name: 'garden', by_status: { open: 2, doing: 1 } },
      { name: 'secret', by_status: { open: 7 } },
    ],
    tasks: [
      { id: 'garden/a', area: 'garden', title: 'A', etag: 'e1' },
      { id: 'secret/b', area: 'secret', title: 'B' },
    ],
  });
const next = () =>
  json({
    kind: 'tasks.next',
    task: { id: 'secret/b', title: 'B', status: 'open', prio: 1 },
    alternatives: [{ id: 'garden/a', title: 'A', status: 'open', prio: 2 }],
  });
const vaultRoutes = { '/api/tasks/areas': areas, '/api/tasks/snapshot': snapshot, '/api/tasks/next': next };

describe('HubSource', () => {
  it('asks for the exact name of a file: one sent again is `exists`, never a second copy', async () => {
    const h = hub({ '/api/tasks/upload': () => json({ kind: 'tasks.result', results: [{ ok: true, id: 'garden/a' }] }) });
    await new HubSource(h.fetch, TOKEN).upload('garden/a', new Blob(['x']), 'photo.jpg');
    expect(h.calls[0]!.url).toBe('/api/tasks/upload?id=garden/a&exact=1');
  });

  it('asks for a report with the plain `/` of its id: the hub refuses an escaped one', async () => {
    const h = hub({ '/api/tasks/report': () => json({}) });
    await new HubSource(h.fetch, TOKEN).reports('garden/ref/soils');
    expect(h.calls[0]!.url).toBe('/api/tasks/report?id=garden/ref/soils');
  });

  it('hands on what the player of a recording asks, and a refusal; a session that is gone is said as such', async () => {
    const h = hub({ '/api/tasks/media': () => new Response('', { status: 403 }) });
    const answer = await new HubSource(h.fetch, TOKEN).recording('media?kind=report', { headers: { Range: 'bytes=4-' } });
    expect(answer.status).toBe(403);
    const headers = new Headers(h.calls[0]!.init.headers);
    expect([headers.get('Range'), headers.get('Authorization')]).toEqual(['bytes=4-', `Bearer ${TOKEN}`]);
    const gone = new HubSource(hub({ '/api/tasks/media': () => new Response('', { status: 401 }) }).fetch, TOKEN);
    await expect(gone.recording('media?kind=report', {})).rejects.toBeInstanceOf(Unpaired);
  });

  it('asks the paths of the competence map with the finished ones only where the engine knows requirements', async () => {
    const h = hub({ '/api/tasks/areas': areas, '/api/tasks/paths': () => json({ kind: 'tasks.paths', items: [], requires_cycles: [] }) });
    const source = new HubSource(h.fetch, TOKEN);
    await source.pathMap(true);
    await source.pathMap(false);
    expect(h.calls.map((c) => c.url)).toEqual(['/api/tasks/areas', '/api/tasks/paths?include_done=1', '/api/tasks/paths']);
  });

  it('sends the session as a bearer token, without cookie, cache or referrer', async () => {
    const h = hub(vaultRoutes);
    await new HubSource(h.fetch, TOKEN).vault();
    for (const call of h.calls) {
      expect(new Headers(call.init.headers).get('Authorization')).toBe(`Bearer ${TOKEN}`);
      expect(call.init.credentials).toBe('omit');
      expect(call.init.cache).toBe('no-store');
      expect(call.init.referrerPolicy).toBe('no-referrer');
    }
  });

  it('ends its own session with a POST that names nothing', async () => {
    const h = hub({ '/api/session/logout': () => json({}) });
    await new HubSource(h.fetch, TOKEN).signOut();
    expect(h.calls.map((c) => [c.init.method, c.url, c.init.body])).toEqual([['POST', '/api/session/logout', '{}']]);
    expect(new Headers(h.calls[0]!.init.headers).get('Authorization')).toBe(`Bearer ${TOKEN}`);
  });

  it('reads the classes before the snapshot and shows only what may be shown (MOB-02)', async () => {
    const h = hub(vaultRoutes);
    const view = await new HubSource(h.fetch, TOKEN).vault();
    expect(h.calls.map((c) => c.url)).toEqual(['/api/tasks/areas', '/api/tasks/snapshot', '/api/tasks/next?n=10']);
    expect(view.tasks.map((t) => t.id)).toEqual(['garden/a']);
    expect(view.hiddenAreas).toBe(1);
  });

  it('counts and the next pick only of shown areas: a hidden area adds nothing (MOB-02, MOB-05)', async () => {
    const view = await new HubSource(hub(vaultRoutes).fetch, TOKEN).vault();
    expect(view.counts).toEqual({ open: 2, doing: 1 });
    expect(view.next.map((p) => p.id)).toEqual(['garden/a']);
  });

  it('calls a refused session unpaired', async () => {
    const h = hub({ '/api/tasks/areas': () => json({ error: { code: 'unauthorized' } }, 401) });
    await expect(new HubSource(h.fetch, TOKEN).vault()).rejects.toBeInstanceOf(Unpaired);
  });

  it('calls a failed fetch of a read unreachable', async () => {
    const failing = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    await expect(new HubSource(failing, TOKEN).hello()).rejects.toBeInstanceOf(Unreachable);
  });

  it('says what the hub refused, in its words', async () => {
    const h = hub({ '/api/tasks/areas': () => json({ error: { code: 'engine_unavailable', message: 'not ready' } }, 503) });
    const error = await new HubSource(h.fetch, TOKEN).vault().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HubRefused);
    expect(error).toMatchObject({ status: 503, code: 'engine_unavailable', message: 'not ready' });
  });

  it('sends one operation per request with its client_op_id', async () => {
    const h = hub({ '/api/tasks/ops': () => json({ kind: 'tasks.result', ok: true, results: [{ ok: true, id: 'garden/new' }] }) });
    const outcome = await new HubSource(h.fetch, TOKEN).write('op-12345678', { op: 'new', area: 'garden', title: 'N' });
    expect(outcome).toEqual({ ok: true, id: 'garden/new' });
    expect(JSON.parse(String(h.calls[0]?.init.body))).toEqual({ client_op_id: 'op-12345678', ops: [{ op: 'new', area: 'garden', title: 'N' }] });
    expect(h.calls[0]?.init.method).toBe('POST');
  });

  it('asks for the questions of the self checks, all or of one path', async () => {
    const h = hub({ '/api/tasks/learn_questions': () => json({ kind: 'tasks.learn_questions' }) });
    const source = new HubSource(h.fetch, TOKEN);
    expect(await source.questions()).toEqual({ kind: 'tasks.learn_questions' });
    await source.questions('garden/rust');
    expect(h.calls.map((c) => c.url)).toEqual(['/api/tasks/learn_questions?all=1', '/api/tasks/learn_questions?all=1&path=garden/rust']);
  });

  it('sends whether a question was known as one operation; the refusal of the engine is an answer, a lost one is lost', async () => {
    const op = { op: 'question_answer', id: 'garden/rust', key: 'e9a101d1fe8eea39', known: true } as const;
    const h = hub({ '/api/tasks/ops': () => json({ kind: 'tasks.result', ok: true, results: [{ ok: true }] }) });
    await new HubSource(h.fetch, TOKEN).answerQuestion('op-12345678', op);
    expect(JSON.parse(String(h.calls[0]?.init.body))).toEqual({ client_op_id: 'op-12345678', ops: [op] });
    const gone = hub({ '/api/tasks/ops': () => json({ error: { code: 'not_found', message: 'no', retryable: false } }, 404) });
    expect(await new HubSource(gone.fetch, TOKEN).answerQuestion('op-12345678', op)).toEqual({ ok: false, results: [{ ok: false, error: { code: 'not_found' } }] });
    const old = hub({ '/api/tasks/ops': () => json({ error: { code: 'not_for_devices', message: 'no' } }, 403) });
    await expect(new HubSource(old.fetch, TOKEN).answerQuestion('op-12345678', op)).rejects.toMatchObject({ code: 'not_for_devices' });
    const cut = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    await expect(new HubSource(cut, TOKEN).answerQuestion('op-12345678', op)).rejects.toBeInstanceOf(AnswerLost);
  });

  it("takes the engine's refusal of the whole request as its verdict, not as a failure of the hub", async () => {
    const h = hub({ '/api/tasks/ops': () => json({ error: { code: 'conflict', message: 'changed', retryable: false } }, 409) });
    expect(await new HubSource(h.fetch, TOKEN).write('op-12345678', { op: 'set', id: 'garden/a', patch: { status: 'doing' }, if_match: 'e1' })).toEqual({
      ok: false,
      code: 'conflict',
      message: 'changed',
      retryable: false,
    });
  });

  it("keeps the hub's own refusal of a write a refusal", async () => {
    const h = hub({ '/api/tasks/ops': () => json({ error: { code: 'bad_request', message: 'no' } }, 400) });
    await expect(new HubSource(h.fetch, TOKEN).write('op-12345678', { op: 'new', area: 'garden', title: 'N' })).rejects.toBeInstanceOf(HubRefused);
  });

  it('calls a write whose answer did not come back lost, never unreachable, while the phone is online', async () => {
    const failing = (async () => {
      throw new TypeError('network error');
    }) as typeof fetch;
    await expect(new HubSource(failing, TOKEN).write('op-12345678', { op: 'new', area: 'garden', title: 'N' })).rejects.toBeInstanceOf(AnswerLost);
  });

  it('calls a request lost when the phone went offline while it was out', async () => {
    const state = { onLine: true };
    vi.stubGlobal('navigator', state);
    try {
      const failing = (async () => {
        state.onLine = false;
        throw new TypeError('Failed to fetch');
      }) as typeof fetch;
      const source = () => {
        state.onLine = true;
        return new HubSource(failing, TOKEN);
      };
      await expect(source().write('op-12345678', { op: 'new', area: 'garden', title: 'N' })).rejects.toBeInstanceOf(AnswerLost);
      await expect(source().upload('garden/a', new Blob(['x']), 'a.jpg')).rejects.toBeInstanceOf(AnswerLost);
      await expect(source().testingStart('garden/a', async () => 'h')).rejects.toBeInstanceOf(AnswerLost);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('asks nothing for a write while the phone has no network: it may wait', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    try {
      const sent = vi.fn();
      const source = new HubSource(sent as unknown as typeof fetch, TOKEN);
      await expect(source.write('op-12345678', { op: 'new', area: 'garden', title: 'N' })).rejects.toBeInstanceOf(Unreachable);
      await expect(source.upload('garden/a', new Blob(['x']), 'a.jpg')).rejects.toBeInstanceOf(Unreachable);
      expect(sent).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps the slash of an id and escapes the rest', async () => {
    const h = hub({
      '/api/tasks/areas': areas,
      '/api/tasks/task': () => json({ kind: 'tasks.task', task: { id: 'garden/a', area: 'garden', title: 'A' }, body: '' }),
    });
    await new HubSource(h.fetch, TOKEN).task('garden/a');
    expect(h.calls[1]?.url).toBe('/api/tasks/task?id=garden/a');
  });

  /** A hub that pages `count` contacts of garden after its cut, as `GET /api/tasks/contacts` does for a phone. */
  function contactsHub(count: number): { fetch: typeof fetch; calls: Call[] } {
    const calls: Call[] = [];
    const fetchFn = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = new URL(String(input), 'http://hub.test');
      calls.push({ url: url.pathname + url.search, init });
      if (url.pathname === '/api/tasks/areas') return areas();
      if (url.pathname !== '/api/tasks/contacts') return new Response('{}', { status: 404 });
      const limit = Number(url.searchParams.get('limit') ?? '100');
      const offset = Number(url.searchParams.get('offset') ?? '0');
      const items = [];
      for (let i = offset; i < Math.min(count, offset + limit); i += 1) {
        const n = String(i).padStart(4, '0');
        items.push({ id: `garden/p${n}`, area: 'garden', name: `Person ${n}` });
      }
      const more = offset + limit < count;
      return json({ kind: 'tasks.contacts', items, partial: more, ...(more ? { next_offset: offset + limit } : {}) });
    }) as typeof fetch;
    return { fetch: fetchFn, calls };
  }

  it('reads the contacts of a phone over the pages of the hub (`next_offset`), not only the first', async () => {
    const h = contactsHub(150);
    const read = await new HubSource(h.fetch, TOKEN).contacts();
    expect(read.contacts).toHaveLength(150);
    expect(read.contacts[149]?.name).toBe('Person 0149');
    expect(read.partial).toBe(false);
    expect(h.calls.map((c) => c.url).filter((u) => u.startsWith('/api/tasks/contacts'))).toEqual([
      '/api/tasks/contacts?limit=100&offset=0',
      '/api/tasks/contacts?limit=100&offset=100',
    ]);
  });

  it('stops after ten pages of contacts and says that there are more', async () => {
    const h = contactsHub(1050);
    const read = await new HubSource(h.fetch, TOKEN).contacts();
    expect(read.contacts).toHaveLength(1000);
    expect(read.partial).toBe(true);
    expect(h.calls.filter((c) => c.url.startsWith('/api/tasks/contacts'))).toHaveLength(10);
  });

  it('takes a contact once when a write between two pages shifts the next page over it', async () => {
    const pages: Record<string, unknown> = {
      '0': { kind: 'tasks.contacts', items: [{ id: 'garden/a', area: 'garden', name: 'A' }, { id: 'garden/b', area: 'garden', name: 'B' }], partial: true, next_offset: 2 },
      '2': { kind: 'tasks.contacts', items: [{ id: 'garden/b', area: 'garden', name: 'B' }, { id: 'garden/c', area: 'garden', name: 'C' }], partial: false },
    };
    const shifted = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://hub.test');
      if (url.pathname === '/api/tasks/areas') return areas();
      return json(pages[url.searchParams.get('offset') ?? '0']);
    }) as typeof fetch;
    const read = await new HubSource(shifted, TOKEN).contacts();
    expect(read.contacts.map((c) => c.id)).toEqual(['garden/a', 'garden/b', 'garden/c']);
  });

  it('does not ask again for an offset that does not move on', async () => {
    const calls: string[] = [];
    const stuck = (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith('/api/tasks/areas')) return areas();
      return json({ kind: 'tasks.contacts', items: [{ id: 'garden/a', area: 'garden', name: 'A' }], partial: true, next_offset: 0 });
    }) as typeof fetch;
    const read = await new HubSource(stuck, TOKEN).contacts();
    expect(calls.filter((u) => u.startsWith('/api/tasks/contacts'))).toHaveLength(1);
    expect(read.partial).toBe(true);
  });
});
