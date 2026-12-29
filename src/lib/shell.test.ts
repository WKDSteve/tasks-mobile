import { describe, expect, it, vi } from 'vitest';
import { Shell, tauriInvoke, type Invoke } from './shellBridge';
import { pairingLinkOf, shellDevice } from './shellDevice';
import { ShellSource } from './shellSource';
import { Hubs } from './shellHubs';
import { AnswerLost, HubRefused, NotStarted, Unpaired, Unreachable } from './source';
import type { Op } from './types';

interface Sent {
  method: string;
  path: string;
  body: string | null;
}

/** A shell whose commands the test answers; every command and what it was given is kept. */
function shell(commands: Record<string, (args?: Record<string, unknown>) => unknown>) {
  const calls: { cmd: string; args?: Record<string, unknown> }[] = [];
  const invoke: Invoke = async (cmd, args) => {
    calls.push({ cmd, args });
    const run = commands[cmd];
    if (!run) throw { kind: 'failed' };
    return run(args);
  };
  return { shell: new Shell(invoke), calls };
}

const answer = (doc: unknown, status = 200, keptAt?: number) => ({ status, contentType: 'application/json', etag: null, body: JSON.stringify(doc), keptAt });

/** A shell that answers every `link_fetch` with `fetched`. */
function source(fetched: (request: Sent) => unknown) {
  const sent: Sent[] = [];
  const s = shell({
    link_fetch: (args) => {
      const request = args!['request'] as Sent;
      sent.push(request);
      return fetched(request);
    },
  });
  return { source: new ShellSource(s.shell), sent, calls: s.calls };
}

const refuse = (kind: string) => () => {
  throw { kind };
};

const A = 'a'.repeat(32);
const B = 'b'.repeat(32);

/** `Hubs` over a map for `localStorage` and without IndexedDB. */
function hubs(start: Record<string, string> = {}) {
  const kept = new Map(Object.entries(start));
  return new Hubs({ get: (k) => kept.get(k) ?? null, set: (k, v) => void kept.set(k, v) }, undefined);
}

describe('what is kept for another hub', () => {
  it('is deleted in every database of it, the working orders too', async () => {
    const dropped: string[] = [];
    const factory = {
      deleteDatabase: (name: string) => {
        dropped.push(name);
        const request = { onsuccess: null as null | (() => void) };
        queueMicrotask(() => request.onsuccess?.());
        return request;
      },
    } as unknown as IDBFactory;
    const kept = new Map<string, string>();
    const h = new Hubs({ get: (k) => kept.get(k) ?? null, set: (k, v) => void kept.set(k, v) }, factory);
    h.select(A);
    h.select(B);
    for (const hub of [A, B]) kept.set(`tasks-mobile.worktime-calendars@${hub}`, 'x');
    await h.discardOthers();
    // What views keep in localStorage goes too, that of the current hub stays.
    expect([A, B].map((hub) => kept.get(`tasks-mobile.worktime-calendars@${hub}`))).toEqual(['', 'x']);
    expect(dropped).toContain(`tasks-mobile-orders@${A}`);
    expect(dropped.every((name) => name.endsWith(`@${A}`))).toBe(true);
  });
});

const op = { op: 'set_status', id: 'garden/a', status: 'open' } as unknown as Op;

describe('the bridge', () => {
  it('is Tauri\'s invoke inside the app and nothing in a browser', () => {
    expect(tauriInvoke({})).toBeNull();
    expect(tauriInvoke({ __TAURI_INTERNALS__: { invoke: () => Promise.resolve() } })).not.toBeNull();
  });

  it('takes a pairing link with the code in its fragment, and nothing else', () => {
    expect(pairingLinkOf('  https://pc.example.ts.net/#appkit-pair=1&app=tasks&code=00ff ')).toBe('https://pc.example.ts.net/#appkit-pair=1&app=tasks&code=00ff');
    expect(pairingLinkOf('http://127.0.0.1:17615/#pair=00ff')).toBe('http://127.0.0.1:17615/#pair=00ff');
    for (const text of ['00ff00ff00ff00ff00ff00ff00ff00ff', 'https://pc.example.ts.net/', 'javascript:alert(1)#x', 'https://a b/#x', `https://x/#${'a'.repeat(600)}`]) {
      expect(pairingLinkOf(text), text).toBeNull();
    }
  });
});

describe('this phone inside the shell', () => {
  it('pairs by handing the link and the name to the shell, and holds no token', async () => {
    const s = shell({ phone_pair: () => ({ paired: true }) });
    await expect(shellDevice(s.shell, hubs(), () => {}).pair('https://pc/#code', 'Fairphone')).resolves.toBe('');
    expect(s.calls).toEqual([{ cmd: 'phone_pair', args: { request: { link: 'https://pc/#code', name: 'Fairphone' } } }]);
  });

  it('opens the storage of the hub it is paired with, and starts over for another one', async () => {
    const data = hubs();
    expect(data.suffix).toBe('');
    let reloads = 0;
    let hub = A;
    const s = shell({ phone_pair: () => ({ paired: true, hub }) });
    const device = shellDevice(s.shell, data, () => (reloads += 1));
    void device.pair('https://pc/#code', 'x');
    await vi.waitFor(() => expect(reloads).toBe(1));
    expect(data.suffix).toBe(`@${A}`);
    await expect(device.pair('https://pc/#code', 'x')).resolves.toBe('');
    hub = B;
    void device.pair('https://pc/#code', 'x');
    await vi.waitFor(() => expect(reloads).toBe(2));
    expect(data.suffix).toBe(`@${B}`);
    // Words that are no id never become a name of a database.
    expect(data.select(null)).toBe(false);
    expect(hubs({ 'tasks-mobile-hub': '../x' }).suffix).toBe('');
  });

  it('is logged in when the shell is paired, unpaired when not, and forgets through the shell', async () => {
    let paired = true;
    const s = shell({ phone_state: () => ({ paired, confirm: true }), phone_forget: () => ({ paired: false }) });
    const device = shellDevice(s.shell, hubs(), () => {});
    await expect(device.login()).resolves.toEqual({ kind: 'session', token: '' });
    await expect(device.canConfirm()).resolves.toBe(true);
    paired = false;
    await expect(device.login()).resolves.toEqual({ kind: 'unpaired' });
    await device.forget();
    expect(s.calls.at(-1)!.cmd).toBe('phone_forget');
  });
});

describe('the hub over the bridge', () => {
  const areas = { kind: 'tasks.areas', areas: [] };

  it('asks routes of the app only, without a session of its own', async () => {
    const h = source(() => answer(areas));
    await h.source.lists().catch(() => {});
    expect(h.sent).toEqual([{ method: 'GET', path: '/api/tasks/checklists', body: null, ifNoneMatch: null }]);
    await h.source.signOut();
    expect(h.sent).toHaveLength(1);
  });

  it('asks for pairing when the hub does not take the phone any more', async () => {
    for (const kind of ['unpaired', 'other_hub']) {
      await expect(source(refuse(kind)).source.level(), kind).rejects.toBeInstanceOf(Unpaired);
    }
  });

  it('never takes the copy the shell kept for a live answer', async () => {
    const h = source(() => answer({ kind: 'tasks.device', level: 'change' }, 200, 1_798_000_000));
    await expect(h.source.level()).rejects.toBeInstanceOf(Unreachable);
  });

  it('keeps why the shell may not sign in: a write waits, and nothing calls it lost', async () => {
    for (const why of ['app_too_old', 'hub_too_old', 'refused']) {
      for (const attempt of [source(refuse(why)).source.level(), source(refuse(why)).source.write('op-1', op)]) {
        const error = await attempt.catch((e: unknown) => e);
        expect(error, why).toBeInstanceOf(Unreachable);
        expect((error as Unreachable).cause, why).toMatchObject({ why });
      }
    }
  });

  it('counts a write answered from the kept copy as lost: it is not sent again', async () => {
    const h = source(() => answer({ kind: 'tasks.ops', results: [] }, 200, 1_798_000_000));
    await expect(h.source.write('op-1', op)).rejects.toBeInstanceOf(AnswerLost);
  });

  it('calls a lost answer lost also when the phone says it is offline', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    try {
      await expect(source(refuse('answer_lost')).source.write('op-1', op)).rejects.toBeInstanceOf(AnswerLost);
      await expect(source(refuse('unreachable')).source.write('op-1', op)).rejects.toBeInstanceOf(Unreachable);
      await expect(source(refuse('answer_lost')).source.upload('garden/a', new Blob(['x']), 'a.jpg')).rejects.toBeInstanceOf(Unreachable);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('lets a write wait that was stopped before it was sent', async () => {
    for (const kind of ['cancelled', 'not_allowed', 'unreachable']) {
      await expect(source(refuse(kind)).source.write('op-1', op), kind).rejects.toBeInstanceOf(Unreachable);
    }
    for (const kind of ['failed', 'too_large', 'other']) {
      await expect(source(refuse(kind)).source.write('op-1', op), kind).rejects.toBeInstanceOf(AnswerLost);
    }
  });

  it('asks the working order over the bridge, and a refusal stays a refusal', async () => {
    const h = source(() => answer({ kind: 'tasks.work_order' }));
    await h.source.workOrder('garden', 'default');
    expect(h.sent.map((r) => [r.method, r.path])).toEqual([['GET', '/api/tasks/work_order?area=garden&variant=default']]);
    const no = source(() => answer({ error: { code: 'not_found' } }, 404));
    await expect(no.source.workOrder('vault', 'default')).rejects.toBeInstanceOf(HubRefused);
  });

  it('does not ask the shell for a write whose time is up already', async () => {
    const spy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());
    try {
      const h = source(() => answer({}));
      await expect(h.source.write('op-1', op)).rejects.toBeInstanceOf(Unreachable);
      expect(h.sent).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });

  it('keeps a write that never left, and calls only the rest lost', async () => {
    await expect(source(refuse('unreachable')).source.write('op-1', op)).rejects.toBeInstanceOf(Unreachable);
    await expect(source(refuse('answer_lost')).source.write('op-1', op)).rejects.toBeInstanceOf(AnswerLost);
    await expect(source(refuse('too_large')).source.write('op-1', op)).rejects.toBeInstanceOf(AnswerLost);
  });

  it('keeps a file waiting: the bridge carries no bytes', async () => {
    const h = source(() => answer({}));
    await expect(h.source.upload('garden/a', new Blob(['x']), 'photo.jpg')).rejects.toBeInstanceOf(Unreachable);
    expect(h.sent).toEqual([]);
  });

  it('gives up on a shell that does not answer', async () => {
    vi.useFakeTimers();
    try {
      // `AbortSignal.timeout` is not faked: the limit of this read is replaced by one the test ends.
      const controller = new AbortController();
      const spy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
      const h = source(() => new Promise(() => {}));
      const read = h.source.level();
      const failed = expect(read).rejects.toBeInstanceOf(Unreachable);
      controller.abort();
      await failed;
      spy.mockRestore();
    } finally {
      vi.useRealTimers();
    }
  });

  it('starts test sheets through the shell, which confirms with the lock of the phone', async () => {
    const s = shell({ link_trigger: () => ({ status: 200, body: JSON.stringify({ kind: 'tasks.testing_run', available: true, run: null }) }) });
    await expect(new ShellSource(s.shell).testingStart('garden/a')).resolves.toEqual({ available: true, run: null });
    expect(s.calls).toEqual([{ cmd: 'link_trigger', args: { request: { path: '/api/tasks/testing_start', body: '{"id":"garden/a"}' } } }]);
  });

  it('says what became of a start', async () => {
    const start = (run: () => unknown) => new ShellSource(shell({ link_trigger: run }).shell).testingStart('garden/a');
    for (const kind of ['cancelled', 'no_confirm', 'refused', 'app_too_old']) {
      await expect(start(refuse(kind)), kind).rejects.toBeInstanceOf(NotStarted);
    }
    for (const kind of ['failed', 'too_large']) await expect(start(refuse(kind)), kind).rejects.toBeInstanceOf(AnswerLost);
    await expect(start(refuse('unreachable'))).rejects.toBeInstanceOf(Unreachable);
    await expect(start(refuse('unpaired'))).rejects.toBeInstanceOf(Unpaired);
    await expect(start(refuse('answer_lost'))).rejects.toBeInstanceOf(AnswerLost);
    // An answer that is none says nothing about whether it started.
    await expect(start(() => null)).rejects.toBeInstanceOf(AnswerLost);
    await expect(start(() => ({ status: 403, body: '{"error":{"code":"level_too_low"}}' }))).rejects.toMatchObject({ code: 'level_too_low' });
  });
});
