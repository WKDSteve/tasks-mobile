// The hub as the data source inside the Tauri shell: `HubSource` as it is, over the bridge to the shell
// (`ipcFetch`). The page never reaches the network itself; the session is the shell's, so no token is set here. Where
// the bridge says more than a `fetch` can, or less, this file translates:
//
// * the hub does not take this phone any more (`unpaired`, `other_hub`) is a 401, so the page asks for pairing;
// * the copy the shell kept (`X-Kept-At`) counts as "hub not reached": the page shows its own copy with its own age,
//   never a kept answer as a live one;
// * a write that never left (`unreachable`, `not_allowed`) may wait and be sent again; only the rest is "answer lost";
// * the confirmation of a start is the shell's (the key behind the phone's lock), not a header of the page.

import { ipcFetch, KEPT_AT, LinkError } from 'appkit-ui/mobile';
import { HubSource, READ_TIMEOUT_MS } from './hubSource';
import { testingRun } from './parse';
import { ShellError, type Shell } from './shellBridge';
import { AnswerLost, HubRefused, Unpaired, Unreachable } from './source';
import type { OpOutcome, Op, TestingRun, UploadKind } from './types';

const GONE: ReadonlySet<string> = new Set(['unpaired', 'other_hub']);
const NEVER_LEFT: ReadonlySet<string> = new Set(['unreachable', 'not_allowed']);

/** The `fetch` of the page inside the shell. The bridge takes no `signal`, so the time limit is kept here (MSEC-08). */
export function shellFetch(shell: Shell): typeof fetch {
  const over = ipcFetch(shell.bridge);
  return async (input, init) => {
    const signal = init?.signal ?? AbortSignal.timeout(READ_TIMEOUT_MS);
    let stop: () => void = () => {};
    const late = new Promise<never>((_, reject) => {
      stop = () => reject(new LinkError('answer_lost'));
      if (signal.aborted) stop();
      else signal.addEventListener('abort', stop, { once: true });
    });
    let response: Response;
    try {
      response = await Promise.race([over(input, init), late]);
    } catch (error) {
      if (error instanceof LinkError && GONE.has(error.kind)) return new Response('', { status: 401 });
      throw error;
    } finally {
      signal.removeEventListener('abort', stop);
    }
    if (response.headers.has(KEPT_AT)) throw new LinkError('unreachable');
    return response;
  };
}

function neverLeft(error: unknown): unknown {
  if (error instanceof AnswerLost && error.cause instanceof LinkError && NEVER_LEFT.has(error.cause.kind)) {
    return new Unreachable(error.cause);
  }
  return error;
}

export class ShellSource extends HubSource {
  constructor(private readonly shell: Shell) {
    super(shellFetch(shell), '');
  }

  override async write(clientOpId: string, op: Op): Promise<OpOutcome> {
    try {
      return await super.write(clientOpId, op);
    } catch (error) {
      throw neverLeft(error);
    }
  }

  /** The bridge carries no bytes yet, so the page offers no file in this build; one that is there anyway waits. */
  override async upload(id: string, file: Blob, name: string, kind?: UploadKind): Promise<OpOutcome> {
    try {
      return await super.upload(id, file, name, kind);
    } catch (error) {
      throw neverLeft(error);
    }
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
      if (NEVER_LEFT.has(kind)) throw new Unreachable(error);
      // Started or not, nobody knows: not sent again by itself (MOB-07).
      if (kind === 'answer_lost') throw new AnswerLost(error);
      throw new HubRefused(0, kind, kind);
    }
    return testingRun(await this.body(new Response(answer.body, { status: answer.status })));
  }
}
