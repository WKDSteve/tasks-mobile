// The hub as the data source inside the Tauri shell: `HubSource` as it is, over the bridge to the shell
// (`ipcFetch`). The page never reaches the network itself; the session is the shell's, so no token is set here. Where
// the bridge says more than a `fetch` can, or less, this file translates:
//
// * the hub does not take this phone any more (`unpaired`, `other_hub`) is a 401, so the page asks for pairing;
// * the copy the shell kept (`X-Kept-At`) counts as "hub not reached" for a read: the page shows its own copy with its
//   own age, never a kept answer as a live one. A write answered from a copy is "answer lost": it is not sent again;
// * only a write the shell says never left (`NEVER_LEFT`) may wait and be sent again; every other failure is "answer
//   lost", whatever `navigator.onLine` says: the hub does not tell two posts of one write apart;
// * the confirmation of a start is the shell's (the key behind the phone's lock), not a header of the page.

import { ipcFetch, KEPT_AT, LinkError } from 'appkit-ui/mobile';
import { HubSource, READ_TIMEOUT_MS } from './hubSource';
import { testingRun } from './parse';
import { ShellError, type Shell } from './shellBridge';
import { AnswerLost, Blocked, NotStarted, Unpaired, Unreachable, type Blockade } from './source';
import type { OpOutcome, Op, TestingRun, UploadKind } from './types';

const GONE: ReadonlySet<string> = new Set(['unpaired', 'other_hub']);
/**
 * Words of the shell that come before anything is sent. `failed` and `too_large` can come after. `appkit-ui/mobile`
 * knows fewer words than the shell says, so `shellFetch` reads `BLOCKADES` itself.
 */
const NEVER_LEFT: ReadonlySet<string> = new Set(['unreachable', 'not_allowed', 'cancelled', 'no_confirm', 'app_too_old', 'hub_too_old', 'refused']);

const BLOCKADES: ReadonlySet<string> = new Set<Blockade>(['app_too_old', 'hub_too_old', 'refused']);

/** The `fetch` of the page inside the shell. The bridge takes no `signal`, so the time limit is kept here (MSEC-08). */
export function shellFetch(shell: Shell): typeof fetch {
  return async (input, init) => {
    // The shell's own word, which `ipcFetch` would read as `failed` when it does not know it.
    let word = '';
    const over = ipcFetch(async (request) => {
      try {
        return await shell.bridge(request);
      } catch (error) {
        word = String((error as { kind?: unknown } | null)?.kind);
        throw error;
      }
    });
    const signal = init?.signal ?? AbortSignal.timeout(READ_TIMEOUT_MS);
    // Over before the shell was asked: it never left.
    if (signal.aborted) throw new LinkError('unreachable');
    const reads = (init?.method ?? 'GET').toUpperCase() === 'GET';
    let stop: () => void = () => {};
    const late = new Promise<never>((_, reject) => {
      stop = () => reject(new LinkError('answer_lost'));
      signal.addEventListener('abort', stop, { once: true });
    });
    let response: Response;
    try {
      response = await Promise.race([over(input, init), late]);
    } catch (error) {
      if (error instanceof LinkError && GONE.has(error.kind)) return new Response('', { status: 401 });
      if (BLOCKADES.has(word)) throw new Blocked(word as Blockade);
      throw error;
    } finally {
      signal.removeEventListener('abort', stop);
    }
    if (response.headers.has(KEPT_AT)) throw new LinkError(reads ? 'unreachable' : 'answer_lost');
    return response;
  };
}

/** Whether a write may wait is the shell's word (`HubSource` alone knows only what the browser says). */
function byTheShell(error: unknown): unknown {
  if (!(error instanceof AnswerLost) && !(error instanceof Unreachable)) return error;
  const cause = error.cause;
  const neverLeft = cause instanceof Blocked || (cause instanceof LinkError && NEVER_LEFT.has(cause.kind));
  return neverLeft ? new Unreachable(cause) : new AnswerLost(cause);
}

export class ShellSource extends HubSource {
  constructor(private readonly shell: Shell) {
    super(shellFetch(shell), '');
  }

  /** Inside the shell only the shell says whether a request left, not `navigator.onLine`. */
  protected override cannotLeave(): boolean {
    return false;
  }

  override async write(clientOpId: string, op: Op): Promise<OpOutcome> {
    try {
      return await super.write(clientOpId, op);
    } catch (error) {
      throw byTheShell(error);
    }
  }

  /** The bridge carries no bytes yet, so the page offers no file in this build; one that is there anyway waits. */
  override async upload(id: string, file: Blob, name: string, kind?: UploadKind): Promise<OpOutcome> {
    try {
      return await super.upload(id, file, name, kind);
    } catch (error) {
      throw byTheShell(error);
    }
  }

  /** Nor does it carry the bytes of a recording: the page says that the video is not on the phone. */
  override recording(): Promise<Response> {
    return Promise.resolve(new Response('', { status: 403 }));
  }

  /** The session is the shell's and ends with `phone_forget`. */
  override signOut(): Promise<void> {
    return Promise.resolve();
  }

  /** The shell asks for the fingerprint or screen lock and signs; the page's own confirmation is not used. */
  override async testingStart(id: string): Promise<TestingRun> {
    let answer: { status: number; body: string };
    try {
      answer = await this.shell.trigger('/api/tasks/testing_start', JSON.stringify({ id }));
    } catch (error) {
      const kind = error instanceof ShellError ? error.kind : 'failed';
      if (GONE.has(kind)) throw new Unpaired();
      if (kind === 'unreachable' || kind === 'not_allowed') throw new Unreachable(error);
      // Stopped on the phone before anything was sent: the PC did not refuse anything.
      if (NEVER_LEFT.has(kind)) throw new NotStarted(kind);
      // Started or not, nobody knows: not sent again by itself (MOB-07).
      throw new AnswerLost(error);
    }
    return testingRun(await this.body(new Response(answer.body, { status: answer.status })));
  }
}
