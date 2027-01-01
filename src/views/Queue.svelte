<script lang="ts">
  // The writes that wait for the hub, or that it did not take (MOB-07, MOB-09): each with its state in words, and what
  // the user can do about it.
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import { reason, type Lang, type Translate, type TextKey } from '../lib/i18n';
  import { dayText } from '../lib/format';
  import { GONE, type Pending } from '../lib/queue';
  import { modal } from '../lib/modal';
  import { remindText } from '../lib/remind';
  import ExportPick from './ExportPick.svelte';
  import MirrorPart from './MirrorPart.svelte';

  let { app, t, lang }: { app: App; t: Translate; lang: Lang } = $props();
  let forgetting = $state(false);

  function what(item: Pending): string {
    const label = markHidden(item.label);
    switch (item.op.op) {
      case 'new':
        return item.op.files?.length
          ? t('queue.op.new_files', { label, n: item.op.files.length })
          : t('queue.op.new', { label });
      case 'upload':
        return t('queue.op.upload', { label, name: item.op.file.name });
      case 'set':
        if ('status' in item.op.patch) return t('queue.op.set', { label, status: t(`status.${item.op.patch.status}` as TextKey) });
        return remindText(t, label, item.op.patch);
      case 'answer':
        return t('queue.op.answer', { label });
      case 'done':
        return t('queue.op.done', { label });
      case 'node_set':
        return t('queue.op.node_set', { label, state: t(`point.${item.op.state}` as TextKey) });
      case 'meeting_capture':
        return 'asset' in item.op.entry
          ? t('queue.op.upload', { label, name: item.op.entry.asset.split('/').pop() ?? '' })
          : t('queue.op.meeting_capture', { label, text: markHidden(item.op.entry.text) });
      case 'meeting_file':
        return t('queue.op.upload', { label, name: item.op.file.name });
      case 'contact_new':
        return t('queue.op.contact_new', { label });
      case 'contact_set':
        return t('queue.op.contact_set', { label });
      case 'entry_add':
        return t('queue.op.meeting_capture', { label, text: markHidden(item.op.title) });
      case 'decision_answer':
        if ('other' in item.op.choice) return t('queue.op.meeting_capture', { label, text: markHidden(item.op.choice.other) });
        return t('queue.op.decision', { label });
      case 'time_add': {
        const { date, entry } = item.op;
        if ('end' in entry) return t('queue.op.work_span', { label, day: dayText(date), start: entry.start, end: entry.end });
        return t('queue.op.work', { label, day: dayText(date), start: entry.start });
      }
      case 'time_set':
        return t('queue.op.work_end', { label, day: dayText(item.op.id.split('/')[1]!.slice(0, 10)), end: item.op.patch.end });
      case 'entry_set':
        return t('queue.op.node_set', { label, state: t(item.op.done ? 'status.done' : 'status.open') });
      case 'meeting_attend':
        return t(item.op.present ? 'queue.op.attend' : 'queue.op.absent', { label, name: markHidden(item.op.name) });
    }
  }
</script>

{#if app.unread > 0}
  {#await import('./QueueLeft.svelte') then left}<left.default {app} {lang} />{:catch}<p role="alert">{t('screen.load_failed')}</p>{/await}
{/if}
{#if app.pending.length === 0}
  <p class="muted">{t('queue.empty')}</p>
{:else}
  <p><button class="primary" onclick={() => void app.sendNow()} disabled={app.busy}>{t('queue.send')}</button></p>
  <ul data-testid="queue">
    {#each app.pending as item (item.clientOpId)}
      <li data-state={item.state}>
        <p class="what untrusted" translate="no">{what(item)}</p>
        <p class:bad={item.state === 'conflict' || item.state === 'refused' || item.state === 'unknown'}>
          {t(item.current === GONE ? 'lists.gone' : (`queue.state.${item.state}` as TextKey))}{#if item.state !== 'conflict' && reason(t, item.message, item.code)}: <span class="untrusted">{markHidden(reason(t, item.message, item.code))}</span>{/if}
        </p>
        {#if item.current === GONE || (item.state === 'refused' && (item.op.op === 'entry_add' || item.op.op === 'upload'))}
          {#await import('./QueueLeft.svelte') then left}<left.default {app} {lang} {item} />{:catch}<!-- its words stand above -->{/await}
        {:else if item.state === 'sent' || item.current instanceof Object}
          <MirrorPart {app} part="item" {item} />
        {:else if item.message && item.state === 'conflict'}
          <!-- The engine's words name versions by hash: there for whoever wants them, not in the way. -->
          <details class="muted">
            <summary>{t('queue.details')}</summary>
            <span class="untrusted">{markHidden(item.message)}</span>
          </details>
        {/if}
        {#if item.state === 'unknown' && item.op.op === 'upload'}
          <!-- The page uploads with `exact=1`: a file sent again that had arrived is answered `exists`, never attached twice. -->
          <p class="muted" data-testid="unknown-upload-help">{t('queue.unknown_upload_help')}</p>
        {:else if item.state === 'unknown'}
          <p class="muted">{t('queue.unknown_help')}</p>
        {:else if item.state === 'conflict' && item.current !== GONE && !item.scope.startsWith('_list-')}
          <p class="muted">{t('queue.conflict_help')}</p>
        {/if}
        {#if item.state !== 'sending'}
          <div class="actions">
            {#if item.state === 'unknown' || item.state === 'refused'}
              <button onclick={() => void app.retry(item.clientOpId)}>{t('queue.retry')}</button>
            {/if}
            <button onclick={() => void app.drop(item.clientOpId)}>{t('queue.drop')}</button>
          </div>
        {/if}
      </li>
    {/each}
  </ul>
{/if}

{#if app.fromFile && !app.paired}
  <p><button class="primary" onclick={() => (app.screen = 'pair')} data-testid="file-pair">{t('file.pair')}</button></p>
{/if}
{#if app.mirrorWay && !app.local}
  <!-- The way "Mirror", first of those without a connection to the PC: loaded only where the page offers it. -->
  <MirrorPart {app} part="card" />
{/if}
<ExportPick {app} {t} />
{#if app.localWay && !app.local && !app.mirror}
  <!-- The way "folder or repository on the phone": loaded only where the page offers it, not part of the start. -->
  {#await import('./LocalWayCard.svelte') then view}<view.default {app} {lang} />{/await}
{/if}

{#if !__SHELL__}
<section class="push" data-testid="push">
  <h2>{t('push.title')}</h2>
  <p class="muted">{t('push.help')}</p>
  <p data-testid="push-state">{t(`push.state.${app.pushState}` as TextKey)}</p>
  {#if app.pushState === 'off'}
    <button onclick={() => void app.enablePush()} disabled={app.busy}>{t('push.enable')}</button>
  {:else if app.pushState === 'on'}
    <button onclick={() => void app.disablePush()} disabled={app.busy}>{t('push.disable')}</button>
  {/if}
</section>

{#await import('./UpdateSetting.svelte') then setting}<setting.default {lang} />{:catch}<!-- the choice of updates is not there without its file -->{/await}
{#await import('./LinkedSetting.svelte') then setting}<setting.default {lang} />{:catch}<!-- the choice is not there without its file -->{/await}
{/if}
{#await import('./Versions.svelte') then versions}<versions.default hub={app.hubVersion} {lang} />{:catch}<!-- the window of the versions is not there without its file -->{/await}

<section class="forget">
  <button onclick={() => (forgetting = true)}>{t('pair.forget')}</button>
  {#if forgetting}
    <!-- Esc and the back gesture close it as "cancel": nothing is deleted. Cancel is first, so the modal focuses it. -->
    <dialog class="confirm" aria-labelledby="forget-text" data-testid="forget-confirm" use:modal onclose={() => (forgetting = false)}>
      <p id="forget-text">{t('pair.forget_confirm')}</p>
      <div class="actions">
        <button onclick={() => (forgetting = false)}>{t('task.cancel')}</button>
        <button class="primary" onclick={() => { forgetting = false; void app.forget(); }}>{t('pair.forget')}</button>
      </div>
    </dialog>
  {/if}
</section>

<style>
  .confirm {
    width: min(92vw, 28rem);
    padding: 12px;
    border: 2px solid var(--accent);
    border-radius: 12px;
    background: var(--surface);
    color: var(--text);
  }
  .confirm::backdrop {
    background: rgb(0 0 0 / 0.5);
  }
  .push h2 {
    font-size: 1rem;
    margin: 0 0 4px;
  }
  .push,
  .forget {
    margin-top: 28px;
    padding-top: 14px;
    border-top: 1px solid var(--line);
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 10px;
  }
  li {
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface);
  }
  li p {
    margin: 4px 0;
  }
  .what {
    font-weight: 600;
  }
  .actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
</style>
