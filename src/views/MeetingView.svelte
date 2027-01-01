<script lang="ts">
  import { dayText } from '../lib/format';
  // One meeting, one part at a time (MUI-09): its minutes, agenda, participants or follow-ups. In the head stand its time and place, Join when the hub let the address out (MOB-02), its agenda, its participants when
  // the hub gave them (a public area, or an internal one the PC released), its minutes and its follow-ups, and one
  // field for a line of the minutes: a note, a task, a decision or a question. A photo (the camera) or a voice note (the
  // microphone, asked for only on the button, AND-01) goes into the minutes as well: the file waits on the phone, goes
  // to the meeting, and its line follows. Each write goes through the queue; the minutes and the ticks show it once the
  // hub answered (MOB-07). All text is shown as text, hidden characters made visible (MSEC-05).
  import { onDestroy, tick } from 'svelte';
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import { MAX_FILE_BYTES, sizeText } from '../lib/attach';
  import type { Translate, TextKey } from '../lib/i18n';
  import { shrinkPhoto } from '../lib/photo';
  import { partText } from '../lib/partTexts';
  import { shownPart, type Part } from '../lib/parts';
  import { lineFor, setLine } from '../lib/typed.svelte';
  import { minuteShown } from '../lib/parse';
  import { clock } from '../lib/recorder';
  import { voiceNote } from '../lib/voice.svelte';
  import { CAPTURE_KINDS, type CaptureKind } from '../lib/types';
  import { originalTime } from '../lib/zones';
  import MirrorWords from './MirrorWords.svelte';
  import PartPanel from './PartPanel.svelte';
  import PartTabs from './PartTabs.svelte';

  let { app, t }: { app: App; t: Translate } = $props();

  const meeting = $derived(app.meetingView?.meeting ?? app.openedMeeting);
  const canWrite = $derived(app.may('change'));
  // The line typed for the minutes outlives this screen (typed.svelte.ts); sent empty, it says so at the field.
  const line = {
    get value(): string {
      return lineFor(meeting?.id ?? '');
    },
    set value(text: string) {
      setLine(meeting?.id ?? '', text);
    },
  };
  let attempted = $state(false);
  let lineField: HTMLInputElement | undefined = $state();
  const lineMissing = $derived(attempted && line.value.trim() === '');
  let photoInput: HTMLInputElement | undefined = $state();
  const voice = voiceNote((note) => app.captureMedia({ blob: note, kind: 'voice' }));

  let chosen = $state('minutes');
  const open = (items: readonly { ticked: boolean }[]) => items.filter((x) => !x.ticked).length;
  const parts = $derived.by(() => {
    const view = app.meetingView;
    const out: Part[] = [{ id: 'minutes', label: partText('minutes') }];
    if (!view) return out;
    if (view.agenda.length > 0) out.push({ id: 'agenda', label: partText('agenda'), count: open(view.agenda) });
    if (view.participants.length > 0) out.push({ id: 'people', label: partText('people') });
    if (view.followups.length > 0) out.push({ id: 'followups', label: partText('followups'), count: open(view.followups) });
    return out;
  });
  const part = $derived(shownPart(parts, chosen));
  // What went wrong with a note or a photo is said beside its buttons: that part is shown then.
  $effect(() => {
    if (voice.problem || app.fileProblem) chosen = 'minutes';
  });

  async function add(kind: CaptureKind): Promise<void> {
    if (line.value.trim() === '') {
      attempted = true;
      await tick();
      lineField?.focus();
      return;
    }
    attempted = false;
    if (await app.captureLine(kind, line.value)) line.value = '';
  }

  function picked(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void shrinkPhoto(file).then((blob) => app.captureMedia({ blob, kind: 'photo' }));
  }

  // A recording runs in the foreground only: the page going to the background ends it, and the note is sent.
  $effect(() => {
    const away = () => {
      if (document.visibilityState === 'hidden') void voice.stop();
    };
    document.addEventListener('visibilitychange', away);
    return () => document.removeEventListener('visibilitychange', away);
  });

  // Left while recording: the note is ended and sent into the minutes of this meeting (said, so it is no surprise).
  onDestroy(() => {
    if (!voice.recording) return;
    // Said once the note is in the minutes: a microphone still starting may yet be refused, and then there is none.
    void voice.stop().then((kept) => {
      if (kept) app.notice = { key: 'meeting.media_kept', tone: 'info' };
    });
  });

  function shown(text: string): string {
    const m = minuteShown(text);
    if (m.kind === 'photo') return t('meeting.photo_line', { name: m.text });
    if (m.kind === 'audio') return t('meeting.audio_line', { name: m.text });
    return m.text;
  }
</script>

<div class="flat">
  <button class="flat-back" onclick={() => (app.screen = app.meetingReturn)} data-testid="meeting-back"
    >← {app.meetingReturn === 'meetingday' ? t('meetday.back') : t('meetings.back')}</button
  >

{#if meeting}
  <div class="flat-head">
    <h2 class="untrusted" data-testid="meeting-title">{#if meeting.icon}<span aria-hidden="true">{meeting.icon} </span>{/if}{markHidden(meeting.title)}</h2>
    <p class="muted">
      {dayText(meeting.date)}{#if meeting.time} · {meeting.time}{#if meeting.end}–{meeting.end}{/if}{/if}{#if originalTime(meeting)}
        <span data-testid="original-time">({markHidden(originalTime(meeting))})</span>{/if}{#if meeting.location} · {markHidden(meeting.location)}{/if}
      {#if meeting.status === 'cancelled'} · {t('meeting.cancelled')}{/if}
    </p>
    {#if meeting.online}
      <p>
        <a class="join" href={meeting.online} target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" data-testid="join"
          >{t('meeting.join')}{#if meeting.onlineService} · {meeting.onlineService}{/if}</a
        >
      </p>
    {/if}
    {#if voice.recording && part !== 'minutes'}
      <!-- The microphone is on: that is said, and ended, from every part. -->
      <p><button type="button" class="recording num" onclick={() => { chosen = 'minutes'; void voice.stop(); }} data-testid="meeting-voice-running">● {voice.live ? t('capture.voice_stop', { time: clock(voice.elapsed) }) : t('capture.voice_starting')}</button></p>
    {/if}
  </div>
  {#if app.meetingView === null && app.mirror}
    <div class="flat-pad"><MirrorWords say="missing" /></div>
  {:else if app.meetingView === null}
    <p class="muted flat-pad" role="status">{app.connection === 'live' ? t('paths.loading') : t('meetings.unread')}</p>
  {:else}
    {#if parts.length > 1}<PartTabs name="meeting" label={partText('parts')} {parts} current={part} onselect={(id) => (chosen = id)} />{/if}
    <PartPanel name="meeting" id="minutes" current={part} alone={parts.length === 1}>
      {#if parts.length === 1}<h3>{t('meeting.minutes')}</h3>{/if}
      {#if app.meetingView.minutes.length === 0}
        <p class="muted">{t('meeting.minutes_none')}</p>
      {:else}
        <ul class="plain" data-testid="minutes">
          {#each app.meetingView.minutes as m, i (`${m.at}:${i}`)}<li class="untrusted"><span class="at">{m.at}</span> {markHidden(shown(m.text))}</li>{/each}
        </ul>
      {/if}
      {#if canWrite && meeting.status !== 'cancelled'}
        <form class="capture" onsubmit={(e) => { e.preventDefault(); void add('text'); }}>
          <label>
            <span>{t('meeting.line')}</span>
            <input bind:this={lineField} bind:value={line.value} maxlength="2000" data-testid="minutes-line" aria-invalid={lineMissing ? 'true' : undefined} aria-describedby={lineMissing ? 'minutes-line-error' : undefined} />
          </label>
          {#if lineMissing}<p class="bad" id="minutes-line-error">{t('form.missing')}</p>{/if}
          <div class="actions">
            {#each CAPTURE_KINDS as kind (kind)}
              <button type="button" class:primary={kind === 'text'} disabled={app.busy} onclick={() => void add(kind)}
                >{t(`meeting.kind.${kind}` as TextKey)}</button
              >
            {/each}
          </div>
        </form>
        {#if app.mirror}
        <MirrorWords say="files" testid="no-files" />
        {:else if !__SHELL__}
        <div class="actions media" role="group" aria-label={t('meeting.media')}>
          <input
            bind:this={photoInput}
            class="hidden-input"
            type="file"
            accept="image/*"
            capture="environment"
            tabindex="-1"
            aria-hidden="true"
            onchange={picked}
            data-testid="meeting-photo-input"
          />
          <button type="button" onclick={() => photoInput?.click()} disabled={app.busy || voice.recording !== null} data-testid="meeting-photo"
            >{t('capture.photo')}</button
          >
          {#if voice.recording}
            <button
              type="button"
              class="recording num"
              onclick={() => void voice.stop()}
              data-testid="meeting-voice-stop"
              data-state={voice.live ? 'recording' : 'starting'}
            >
              ● {voice.live ? t('capture.voice_stop', { time: clock(voice.elapsed) }) : t('capture.voice_starting')}
            </button>
          {:else}
            <button type="button" onclick={() => voice.start()} disabled={app.busy} data-testid="meeting-voice">{t('capture.voice')}</button>
          {/if}
        </div>
        <p class="muted note">{t('capture.files_limit', { n: 1, size: sizeText(MAX_FILE_BYTES) })}</p>
        {/if}
        {#if voice.problem}
          <p class="bad" role="alert" data-testid="mic-problem">{t('capture.mic_failed', { message: voice.problem })}</p>
        {/if}
        {#if app.fileProblem}
          <p class="bad" role="alert" data-testid="file-problem">
            {t(`capture.file_problem.${app.fileProblem}` as TextKey, { n: 1, size: sizeText(MAX_FILE_BYTES) })}
          </p>
        {/if}
      {:else if !canWrite}
        <p class="muted">{t('rights.change_none', { level: app.level ?? '' })}</p>
      {/if}
    </PartPanel>
    {#if app.meetingView.agenda.length > 0}
      <PartPanel name="meeting" id="agenda" current={part}>
        <ul class="plain">
          {#each app.meetingView.agenda as a (a.n)}<li class="untrusted">{a.ticked ? '✓' : '○'} {markHidden(a.text)}</li>{/each}
        </ul>
      </PartPanel>
    {/if}
    {#if app.meetingView.participants.length > 0}
      <PartPanel name="meeting" id="people" current={part}>
        <ul class="plain" data-testid="participants">
          {#each app.meetingView.participants as p (p.n)}
            <li class="untrusted">
              {#if canWrite && meeting.status !== 'cancelled'}
                <label class="person">
                  <input
                    type="checkbox"
                    checked={p.present}
                    disabled={app.busy}
                    aria-label={t('meeting.present', { name: p.name })}
                    onchange={(e) => {
                      const box = e.currentTarget as HTMLInputElement;
                      const want = box.checked;
                      // The tick shows what the hub said, not what was clicked (MOB-07): it follows the next read.
                      box.checked = p.present;
                      void app.attend(p.name, want);
                    }}
                    data-person={p.name}
                  />
                  <span>{markHidden(p.name)}</span>
                </label>
              {:else}
                {p.present ? '✓' : '○'} {markHidden(p.name)}
              {/if}
            </li>
          {/each}
        </ul>
      </PartPanel>
    {/if}
    {#if app.meetingView.followups.length > 0}
      <PartPanel name="meeting" id="followups" current={part}>
        <ul class="plain">
          {#each app.meetingView.followups as f (f.n)}<li class="untrusted">{f.ticked ? '✓' : '○'} {markHidden(f.text)}{#if f.task} → <span translate="no">{f.task}</span>{/if}</li>{/each}
        </ul>
      </PartPanel>
    {/if}
  {/if}
{/if}
</div>

<style>
  .plain {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 4px;
  }
  .at {
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }
  .join {
    display: inline-block;
    padding: 10px 16px;
    border-radius: var(--radius);
    border: 1px solid var(--accent);
    background: var(--accent-soft);
    color: inherit;
    text-decoration: none;
    font-weight: 600;
  }
  .capture {
    display: grid;
    gap: 6px;
    margin-top: 8px;
  }
  .capture label {
    display: grid;
    gap: 4px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .media {
    margin-top: 8px;
  }
  .person {
    margin: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 48px;
  }
  .person input {
    width: 22px;
    height: 22px;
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
</style>
