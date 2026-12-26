import { describe, expect, it, vi } from 'vitest';
import { Shell, tauriInvoke, type Invoke } from './shellBridge';
import { pairingLinkOf, shellDevice } from './shellDevice';
import { ShellSource } from './shellSource';
import { AnswerLost, HubRefused, Unpaired, Unreachable } from './source';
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
    await expect(shellDevice(s.shell).pair('https://pc/#code', 'Fairphone')).resolves.toBe('');
    expect(s.calls).toEqual([{ cmd: 'phone_pair', args: { request: { link: 'https://pc/#code', name: 'Fairphone' } } }]);
  });

  it('is logged in when the shell is paired, unpaired when not, and forgets through the shell', async () => {
    let paired = true;
    const s = shell({ phone_state: () => ({ paired, confirm: true }), phone_forget: () => ({ paired: false }) });
    const device = shellDevice(s.shell);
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
    await expect(start(refuse('cancelled'))).rejects.toMatchObject({ code: 'cancelled' });
    await expect(start(refuse('cancelled'))).rejects.toBeInstanceOf(HubRefused);
    await expect(start(refuse('unreachable'))).rejects.toBeInstanceOf(Unreachable);
    await expect(start(refuse('unpaired'))).rejects.toBeInstanceOf(Unpaired);
    await expect(start(refuse('answer_lost'))).rejects.toBeInstanceOf(AnswerLost);
    // An answer that is none says nothing about whether it started.
    await expect(start(() => null)).rejects.toBeInstanceOf(AnswerLost);
    await expect(start(() => ({ status: 403, body: '{"error":{"code":"level_too_low"}}' }))).rejects.toMatchObject({ code: 'level_too_low' });
  });
});
