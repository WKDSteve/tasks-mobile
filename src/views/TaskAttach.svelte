<script lang="ts">
  // "Attach a photo or a voice note" at an open task: the same picker, recorder and queue as in the capture form and in
  // a meeting, no new permission (the microphone is asked for only on its button, AND-01). A file belongs to the task
  // that was shown when it was picked or when the recording began. Loaded with the opened task.
  import { onDestroy } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import { MAX_FILE_BYTES, sizeText, type AttachmentKind } from '../lib/attach';
  import { attachToTask, filesFor } from '../lib/attachTask';
  import { attachText, type AttachTextKey } from '../lib/attachTexts';
  import { chooseLang, type TextKey, type Translate } from '../lib/i18n';
  import { shrinkPhoto } from '../lib/photo';
  import { clock } from '../lib/recorder';
  import type { TaskBrief } from '../lib/types';
  import { voiceNote } from '../lib/voice.svelte';

  let { app, t, task }: { app: App; t: Translate; task: TaskBrief } = $props();
  const lang = chooseLang(navigator.languages);
  const at = (key: AttachTextKey, params?: Record<string, string | number>) => attachText(lang, key, params);

  let photoInput: HTMLInputElement | undefined = $state();
  let photoFor: TaskBrief | null = null;
  let voiceFor: TaskBrief | null = null;
  const attach = (to: TaskBrief | null, blob: Blob, kind: AttachmentKind) => (to ? attachToTask(app, to, { blob, kind }) : false);
  const voice = voiceNote((note) => attach(voiceFor, note, 'voice'));
  const files = $derived(filesFor(app, task.id));

  // What went wrong with a file of another form is not said here.
  // svelte-ignore state_referenced_locally
  app.fileProblem = null;

  function pickPhoto(): void {
    app.fileProblem = null;
    photoFor = task;
    photoInput?.click();
  }

  function picked(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const to = photoFor ?? task;
    if (file) void shrinkPhoto(file).then((blob) => attach(to, blob, 'photo'));
  }

  function startVoice(): void {
    app.fileProblem = null;
    voiceFor = task;
    voice.start();
  }

  // A recording runs in the foreground only: the page going to the background ends it, and the note is attached.
  $effect(() => {
    const away = () => {
      if (document.visibilityState === 'hidden') void voice.stop();
    };
    document.addEventListener('visibilitychange', away);
    return () => document.removeEventListener('visibilitychange', away);
  });

  // Left while recording: the note is ended and attached to its task (the notice says so). One the phone could not keep
  // is said as well: the place that names it is gone.
  onDestroy(() => {
    if (!voice.recording) return;
    void voice.stop().then((kept) => {
      if (!kept && app.fileProblem) app.notice = { key: `capture.file_problem.${app.fileProblem}` as TextKey, params: { n: 1, size: sizeText(MAX_FILE_BYTES) }, tone: 'error' };
    });
  });
</script>

<section class="attach" aria-labelledby="attach-title" data-testid="task-attach">
  <h3 id="attach-title">{at('title')}</h3>
  <div class="actions">
    <input bind:this={photoInput} class="hidden-input" type="file" accept="image/*" tabindex="-1" aria-hidden="true" onchange={picked} data-testid="task-photo-input" />
    <button type="button" onclick={pickPhoto} disabled={app.busy || voice.recording !== null} data-testid="task-photo">{t('capture.photo')}</button>
    {#if voice.recording}
      <button type="button" class="recording num" onclick={() => void voice.stop()} data-testid="task-voice-stop" data-state={voice.live ? 'recording' : 'starting'}>
        ● {voice.live ? t('capture.voice_stop', { time: clock(voice.elapsed) }) : t('capture.voice_starting')}
      </button>
    {:else}
      <button type="button" onclick={startVoice} disabled={app.busy} data-testid="task-voice">{t('capture.voice')}</button>
    {/if}
  </div>
  <p class="muted note">{at('limit', { size: sizeText(MAX_FILE_BYTES) })}</p>
  {#if voice.problem}
    <p class="bad" role="alert" data-testid="mic-problem">{t('capture.mic_failed', { message: voice.problem })}</p>
  {/if}
  {#if app.fileProblem}
    <p class="bad" role="alert" data-testid="file-problem">{t(`capture.file_problem.${app.fileProblem}` as TextKey, { n: 1, size: sizeText(MAX_FILE_BYTES) })}</p>
  {/if}
  {#if files.length > 0}
    <h4>{at('waiting')}</h4>
    <ul data-testid="task-files">
      {#each files as item (item.clientOpId)}
        {#if item.op.op === 'upload'}
          <li data-state={item.state}>
            {at(item.op.file.kind, { size: sizeText(item.op.file.size) })} <span class:muted={item.state === 'waiting' || item.state === 'sending'} class:bad={item.state !== 'waiting' && item.state !== 'sending'}>({t(`queue.state.${item.state}`)})</span>
          </li>
        {/if}
      {/each}
    </ul>
    <button type="button" onclick={() => (app.screen = 'queue')} data-testid="task-files-look">{at('look')}</button>
  {/if}
</section>

<style>
  .attach {
    margin-top: 14px;
  }
  h3 {
    margin-bottom: 4px;
  }
  h4 {
    margin: 10px 0 4px;
    font-size: 1rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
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
  ul {
    list-style: none;
    padding: 0;
    margin: 0 0 8px;
    display: grid;
    gap: 4px;
  }
</style>
