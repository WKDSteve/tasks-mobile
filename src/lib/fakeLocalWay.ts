// The way "folder or repository on the phone" of the fake build: a folder that exists only in memory, on the
// synthetic vault. It reads no folder and reaches no network; it counts the writes the synthetic vault took, so the
// page has changes to show and to send. Only in `--mode fake` (e2e/bundle.spec.ts).

import type { LocalOrigin, LocalState, LocalWay } from './localWay';
import type { Op, OpOutcome } from './types';

/** What a test sets on the fake folder. */
export interface FakeLocalControls {
  /** The phone has no network: the page does not ask to send. */
  offline: boolean;
  /** The next send does not go out. */
  failNextSend: boolean;
  /** The person goes back out of the next choice of a folder. */
  cancelNextSetUp: boolean;
  /** The next choice of a folder fails with these words. */
  failNextSetUp: string | null;
  /** The phone cannot say whether it has a network: asking throws. */
  networkUnknown: boolean;
  /** The next deleting of the token and the working copy fails. */
  failNextForget: boolean;
}

/** The part of the synthetic vault the fake folder listens on. */
interface Writes {
  write(clientOpId: string, op: Op): Promise<OpOutcome>;
}

export class FakeLocalWay implements LocalWay, FakeLocalControls {
  offline = false;
  failNextSend = false;
  cancelNextSetUp = false;
  failNextSetUp: string | null = null;
  networkUnknown = false;
  failNextForget = false;
  private state: LocalState | null = null;

  constructor(
    vault: Writes,
    private readonly now: () => Date,
  ) {
    // Every write the vault took is a change of the folder, as a working copy would count it.
    const write = vault.write.bind(vault);
    vault.write = async (clientOpId, op) => {
      const outcome = await write(clientOpId, op);
      if (outcome.ok && this.state) this.state = { ...this.state, changes: this.state.changes + 1 };
      return outcome;
    };
  }

  async current(): Promise<LocalState | null> {
    return this.state ? { ...this.state } : null;
  }

  async setUp(origin: LocalOrigin): Promise<LocalState | null> {
    if (this.cancelNextSetUp) {
      this.cancelNextSetUp = false;
      return null;
    }
    if (this.failNextSetUp !== null) {
      const message = this.failNextSetUp;
      this.failNextSetUp = null;
      throw new Error(message);
    }
    this.state = { origin, at: this.now().toISOString(), changes: 0 };
    return { ...this.state };
  }

  async send(): Promise<LocalState> {
    if (!this.state || this.state.origin !== 'github') throw new Error('nowhere to send to');
    if (this.offline || this.failNextSend) {
      this.failNextSend = false;
      throw new Error('not sent');
    }
    this.state = { ...this.state, at: this.now().toISOString(), changes: 0 };
    return { ...this.state };
  }

  online(): boolean {
    if (this.networkUnknown) throw new Error('network unknown');
    return !this.offline;
  }

  async forget(): Promise<void> {
    if (this.failNextForget) {
      this.failNextForget = false;
      throw new Error('not deleted');
    }
    this.state = null;
  }
}
