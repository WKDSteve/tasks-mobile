// The voice note a view records (the capture form, a meeting). The stop button is there at once, because the
// microphone can take seconds to answer (a slow phone, a first start); the clock runs once it records, the time limit
// ends it, and a microphone that did not start is said, also when the recording was stopped while it was starting.
// A stop before the microphone records cancels: the microphone is let go and nothing is kept (no note of 0 s).
// A function with local state, not a class: its fields would each need a getter and a setter in the start of the page.

import { MAX_VOICE_MS } from './attach';
import { beginRecording, type StartingRecording } from './recorder';

export interface Voice {
  /** The recording, from the press of the button on (also while the microphone is still starting). */
  readonly recording: StartingRecording | null;
  /** The microphone records (the stop button shows the clock); before that the recording is still starting. */
  readonly live: boolean;
  readonly elapsed: number;
  /** Why the microphone did not start, while no new recording began. */
  readonly problem: string | null;
  start(): void;
  /** Ends the recording; whether a note was kept (none when it was still starting: that is a cancel). */
  stop(): Promise<boolean>;
  /** Lets a recording go without keeping it (the microphone is released) and forgets why one did not start. */
  drop(): void;
}

/** `keep` takes a recorded note and says whether it went in (into the form, into the minutes). */
export function voiceNote(keep: (note: Blob) => boolean | Promise<boolean>): Voice {
  // Raw: compared by identity once the microphone answered (a proxy would never be the same object).
  let recording = $state.raw<StartingRecording | null>(null);
  let live = $state(false);
  let elapsed = $state(0);
  let problem = $state<string | null>(null);
  let ticker: ReturnType<typeof setInterval> | null = null;

  function end(): StartingRecording | null {
    const rec = recording;
    recording = null;
    live = false;
    if (ticker !== null) clearInterval(ticker);
    ticker = null;
    return rec;
  }

  async function stop(): Promise<boolean> {
    const recorded = live;
    const rec = end();
    if (!rec) return false;
    const note = await rec.stop();
    return recorded && note !== null && (await keep(note));
  }

  function start(): void {
    problem = null;
    const rec = beginRecording({
      getUserMedia: (c) => navigator.mediaDevices.getUserMedia(c),
      Recorder: MediaRecorder,
    });
    recording = rec;
    live = false;
    elapsed = 0;
    rec.started.then(
      () => {
        // Stopped, dropped or left while it was starting: that recording is over already.
        if (recording !== rec) return;
        live = true;
        const startedAt = Date.now();
        ticker = setInterval(() => {
          elapsed = Date.now() - startedAt;
          if (elapsed >= MAX_VOICE_MS) void stop();
        // A quarter of a second: the clock shows whole seconds, and this keeps a late tick within a quarter of one.
        }, 250);
      },
      (error: unknown) => {
        // A stop while it was starting does not hide why the microphone did not start; a new recording does.
        if (recording === rec) recording = null;
        else if (recording) return;
        problem = error instanceof Error ? error.message : String(error);
      },
    );
  }

  return {
    get recording() {
      return recording;
    },
    get live() {
      return live;
    },
    get elapsed() {
      return elapsed;
    },
    get problem() {
      return problem;
    },
    start,
    stop,
    drop: () => {
      void end()?.stop();
      problem = null;
    },
  };
}
