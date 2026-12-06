<script lang="ts">
  import { focusFirstInvalid } from '../lib/formErrors';
  // Capturing a task, with a photo or a voice note if wanted. The files are shown before the task is made, wait on
  // the phone with it, and are sent once the engine made it (`lib/queue.ts`). The microphone is asked for only when
  // the button is pressed (AND-01), and a recording stops when the page goes to the background.
  //
  // What is typed and chosen lives in `app.form`, not here: another view (Today, the list, Waiting) takes nothing away.
  // A recording still running when the form is left is ended there and kept in the form as a voice note.
  import { onDestroy, tick } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { shrinkPhoto } from '../lib/photo';
  import { MAX_FILE_BYTES, MAX_FILES, MAX_VOICE_MS, sizeText, type AttachmentKind } from '../lib/attach';
  import { formHolds } from '../lib/capture';
  import type { Translate, TextKey } from '../lib/i18n';
  import { beginRecording, clock, type StartingRecording } from '../lib/recorder';

  let { app, t }: { app: App; t: Translate } = $props();
  // The problems of an earlier try belong to that form: a form opened anew starts without them (once, on mounting).
  // svelte-ignore state_referenced_locally
  app.problems = [];

  const form = $derived(app.form);
  let photoInput: HTMLInputElement | undefined = $state();
  // Raw: compared by identity once the microphone answered (a proxy would never be the same object).
  let recording = $state.raw<StartingRecording | null>(null);
  // The microphone records (the stop button shows the clock); before that the recording is still starting.
  let live = $state(false);
  let startedAt = $state(0);
  let elapsed = $state(0);
  let ticker: ReturnType<typeof setInterval> | null = null;
  let micProblem = $state<string | null>(null);

  $effect(() => {
    // The first area that may be written to, until the user picks one (or when the picked one is gone).
    if (!app.areas.includes(form.area) && app.areas.length > 0) form.area = app.areas[0] ?? '';
  });

  function add(blob: Blob, kind: AttachmentKind): void {
    // The form of the app, not of this component: a note that ends after the form was left still lands in it.
    const target = app.form;
    if (app.checkFile({ blob, kind }, target.files.length) !== null) return;
    const id = target.files.reduce((max, f) => Math.max(max, f.id), 0) + 1;
    target.files = [...target.files, { id, blob, kind, url: URL.createObjectURL(blob) }];
    void app.keepForm();
  }

  function remove(id: number): void {
    const gone = form.files.find((f) => f.id === id);
    if (gone) URL.revokeObjectURL(gone.url);
    form.files = form.files.filter((f) => f.id !== id);
    app.fileProblem = null;
    void app.keepForm();
  }

  // What is typed is kept a moment after the last key (the app may be ended in the background at any time).
  let keepTimer: ReturnType<typeof setTimeout> | null = null;
  function typed(): void {
    if (keepTimer !== null) clearTimeout(keepTimer);
    keepTimer = setTimeout(() => {
      keepTimer = null;
      void app.keepForm();
    }, 400);
  }

  function picked(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = '';
    // Scaled down first (photo.ts); the photos go in one after the other, in the order they were picked.
    void (async () => {
      for (const file of files) add(await shrinkPhoto(file), 'photo');
    })();
  }

  function startVoice(): void {
    micProblem = null;
    if (form.files.length >= MAX_FILES) {
      app.checkFile({ blob: new Blob(['x'], { type: 'audio/webm' }), kind: 'voice' }, form.files.length);
      return;
    }
    // The stop button is there at once; the microphone can take seconds to answer (a slow phone, a first start).
    const rec = beginRecording({
      getUserMedia: (c) => navigator.mediaDevices.getUserMedia(c),
      Recorder: MediaRecorder,
    });
    recording = rec;
    live = false;
    elapsed = 0;
    rec.started.then(
      () => {
        // Stopped, discarded or left while it was starting: that recording is over already.
        if (recording !== rec) return;
        live = true;
        startedAt = Date.now();
        ticker = setInterval(() => {
          elapsed = Date.now() - startedAt;
          if (elapsed >= MAX_VOICE_MS) void stopVoice();
        // A quarter of a second: the clock shows whole seconds, and this keeps a late tick within a quarter of one.
        }, 250);
      },
      (error: unknown) => {
        if (recording !== rec) return;
        recording = null;
        micProblem = error instanceof Error ? error.message : String(error);
      },
    );
  }

  async function stopVoice(): Promise<void> {
    const rec = recording;
    if (!rec) return;
    recording = null;
    live = false;
    if (ticker !== null) clearInterval(ticker);
    ticker = null;
    const note = await rec.stop();
    if (note) add(note, 'voice');
  }

  // A recording runs in the foreground only.
  $effect(() => {
    const away = () => {
      if (document.visibilityState === 'hidden') void stopVoice();
    };
    document.addEventListener('visibilitychange', away);
    return () => document.removeEventListener('visibilitychange', away);
  });

  // Left while recording: the note is ended and kept in the form (said, so it is not a surprise later).
  onDestroy(() => {
    if (keepTimer !== null) {
      clearTimeout(keepTimer);
      void app.keepForm();
    }
    if (!recording) return;
    app.notice = { key: 'capture.voice_kept', tone: 'info' };
    void stopVoice();
  });

  function discard(): void {
    const rec = recording;
    recording = null;
    live = false;
    if (ticker !== null) clearInterval(ticker);
    ticker = null;
    // A note being recorded is let go with the rest: the microphone is released, the note is not kept.
    if (rec) void rec.stop();
    micProblem = null;
    app.problems = [];
    app.discardForm();
  }

  // What a send found wrong is said at the field it belongs to, and the focus goes to the first one.
  let formEl: HTMLFormElement | undefined = $state();
  const titleProblems = $derived(app.problems.filter((p) => p.startsWith('title')));
  const contextProblems = $derived(app.problems.filter((p) => p.startsWith('context')));
  const otherProblems = $derived(app.problems.filter((p) => !p.startsWith('title') && !p.startsWith('context')));

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (recording) await stopVoice();
    const ok = await app.capture(
      { area: form.area, title: form.title, context: form.context },
      form.files.map((f) => ({ blob: f.blob, kind: f.kind })),
    );
    if (!ok) {
      await tick();
      focusFirstInvalid(formEl);
      return;
    }
    if (ok) {
      const area = form.area;
      app.discardForm();
      // The next task most likely goes to the same area.
      app.form.area = area;
    }
  }
</script>

{#if app.fromFile}
  <p class="muted" data-testid="file-read-only">{t('file.read_only')}</p>
{/if}
{#if !app.may('create')}
  <p class="muted" data-testid="no-create">{t('rights.create_none', { level: app.level ?? '' })}</p>
{:else}
<form onsubmit={submit} oninput={typed} novalidate aria-busy={app.busy} bind:this={formEl}>
  {#if form.fromShare}
    <p class="muted" data-testid="from-share">{t('capture.shared')}</p>
  {/if}
  {#if app.areas.length === 0}
    <p class="bad">{t('capture.no_area')}</p>
  {/if}
  <label for="cap-title">{t('capture.title')}</label>
  <input id="cap-title" type="text" maxlength="400" enterkeyhint="next" bind:value={form.title} aria-invalid={titleProblems.length > 0 || undefined} aria-describedby={titleProblems.length > 0 ? 'cap-title-problems' : undefined} />
  {#if titleProblems.length > 0}
    <ul class="bad" id="cap-title-problems" role="alert" data-testid="problems">
      {#each titleProblems as problem (problem)}<li>{t(`capture.problem.${problem}` as TextKey)}</li>{/each}
    </ul>
  {/if}

  <label for="cap-area">{t('capture.area')}</label>
  <select id="cap-area" bind:value={form.area}>
    {#each app.areas as a (a)}
      <option value={a}>{a}</option>
    {/each}
  </select>

  <label for="cap-context">{t('capture.context')}</label>
  <textarea id="cap-context" maxlength="4000" bind:value={form.context} aria-invalid={contextProblems.length > 0 || undefined} aria-describedby={contextProblems.length > 0 ? 'cap-context-problems' : undefined}></textarea>
  {#if contextProblems.length > 0}
    <ul class="bad" id="cap-context-problems" role="alert" data-testid="problems-context">
      {#each contextProblems as problem (problem)}<li>{t(`capture.problem.${problem}` as TextKey)}</li>{/each}
    </ul>
  {/if}

  {#if !app.may('change')}
  <p class="muted" data-testid="no-files">{t('rights.files_none', { level: app.level ?? '' })}</p>
  {:else}
  <div class="attach">
    <input
      bind:this={photoInput}
      id="cap-photo"
      class="hidden-input"
      type="file"
      accept="image/*"
      tabindex="-1"
      aria-hidden="true"
      onchange={picked}
      data-testid="photo-input"
    />
    <button type="button" onclick={() => photoInput?.click()} disabled={form.files.length >= MAX_FILES || recording !== null}>{t('capture.photo')}</button>
    {#if recording}
      <button type="button" class="recording num" onclick={() => void stopVoice()} data-testid="voice-stop" data-state={live ? 'recording' : 'starting'}>
        ● {live ? t('capture.voice_stop', { time: clock(elapsed) }) : t('capture.voice_starting')}
      </button>
    {:else}
      <button type="button" onclick={startVoice} disabled={form.files.length >= MAX_FILES} data-testid="voice-start">{t('capture.voice')}</button>
    {/if}
  </div>
  <p class="muted note">{t('capture.files_limit', { n: MAX_FILES, size: sizeText(MAX_FILE_BYTES) })}</p>
  {/if}

  {#if micProblem}
    <p class="bad" role="alert" data-testid="mic-problem">{t('capture.mic_failed', { message: micProblem })}</p>
  {/if}
  {#if app.fileProblem}
    <p class="bad" role="alert" data-testid="file-problem">
      {t(`capture.file_problem.${app.fileProblem}` as TextKey, { n: MAX_FILES, size: sizeText(MAX_FILE_BYTES) })}
    </p>
  {/if}

  {#if form.files.length > 0}
    <ul class="files" data-testid="attachments">
      {#each form.files as file (file.id)}
        <li data-kind={file.kind}>
          {#if file.kind === 'photo'}
            <img src={file.url} width="64" height="64" decoding="async" alt={t('capture.file_photo', { size: sizeText(file.blob.size) })} />
          {:else}
            <audio controls src={file.url}></audio>
          {/if}
          <span class="muted">{t(file.kind === 'photo' ? 'capture.file_photo' : 'capture.file_voice', { size: sizeText(file.blob.size) })}</span>
          <button type="button" onclick={() => remove(file.id)} aria-label={t('capture.file_remove')}>✕</button>
        </li>
      {/each}
    </ul>
  {/if}

  {#if otherProblems.length > 0}
    <ul class="bad" role="alert" data-testid="problems-other">
      {#each otherProblems as problem (problem)}
        <li>{t(`capture.problem.${problem}` as TextKey)}</li>
      {/each}
    </ul>
  {/if}

  <p class="actions">
    <button class="primary" type="submit" disabled={app.busy || app.areas.length === 0}>{t('capture.save')}</button>
    {#if formHolds(form) || recording}
      <button type="button" onclick={discard} data-testid="capture-discard">{t('capture.discard')}</button>
    {/if}
  </p>
</form>
{/if}

<style>
  .actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .attach {
    display: flex;
    gap: 8px;
    margin-top: 12px;
    flex-wrap: wrap;
  }
  .hidden-input {
    display: none;
  }
  .recording {
    border-color: var(--bad);
    color: var(--bad);
  }
  .note {
    font-size: 0.88rem;
    margin: 6px 0;
  }
  .files {
    list-style: none;
    padding: 0;
    margin: 8px 0;
    display: grid;
    gap: 8px;
  }
  .files li {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 8px;
    padding: 6px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface);
  }
  .files img {
    width: 64px;
    height: 64px;
    object-fit: cover;
    border-radius: 6px;
  }
  .files audio {
    max-width: 160px;
  }
</style>
