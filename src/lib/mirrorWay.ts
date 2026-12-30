// The way "Mirror" as the page sees it (MOB-06): the PC leaves what this phone may see at a place both reach, and the
// phone leaves its changes there as wishes; the PC carries them out and leaves a result for each. The page asks this
// interface for documents and hands it wishes. Who carries them (the page itself or an app around it), where that place
// is and how the phone gets in is behind it: no address, no account and no key comes through here, and an
// implementation must not put one into the words of an error.
//
// Today only the fake build has one (`fakeMirror.ts`); a build without one offers nothing of this way and never loads
// what is built on it (`mirror.ts`).

import type { Op } from './types';

/** A change left for the PC. The id is the queue's: the PC carries out each id once, however often it is left. */
export interface Wish {
  id: string;
  op: Op;
  /** When the person made it (ISO time). */
  at: string;
}

export interface MirrorWay {
  /**
   * Make the way ready on this phone, asking the person what it takes; at once where it is ready already. False: the
   * person went back. Throws what went wrong, in words for the person.
   */
  setUp(): Promise<boolean>;
  /** The newest document the PC left, as text; the page checks it (`mirrorDoc.ts`). `Unreachable` when not reached. */
  read(): Promise<string>;
  /** Leave a wish. One that is there already under its id is no error: it was left before. Throws when it is not there. */
  leave(wish: Wish): Promise<void>;
  /** The results the PC left for the wishes with these ids, as texts; none for a wish that has none yet. */
  results(ids: readonly string[]): Promise<string[]>;
  /** Whether the phone has a network right now: without one the page does not ask to send. */
  online(): boolean;
  /** Delete what this way keeps on the phone. */
  forget(): Promise<void>;
}

/** The way as it is in use on this phone. */
export interface MirrorState {
  /** Send every change at once, without asking. */
  always: boolean;
}
