<script lang="ts">
  // The writes that wait for the hub, or that it did not take (MOB-07, MOB-09): each with its state in words, and what
  // the user can do about it.
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import { reason, type Lang, type Translate, type TextKey } from '../lib/i18n';
  import { dayText } from '../lib/format';
  import { GONE, type Pending } from '../lib/queue';
  import { remindText } from '../lib/remind';
  import MirrorPart from './MirrorPart.svelte';

  let { app, t, lang }: { app: App; t: Translate; lang: Lang } = $props();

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

<div class="flat">
{#if app.unread > 0}
  <div class="flat-pad">{#await import('./QueueLeft.svelte') then left}<left.default {app} {lang} />{:catch}<p role="alert">{t('screen.load_failed')}</p>{/await}</div>
{/if}
{#if app.pending.length === 0}
  <p class="muted flat-pad">{t('queue.empty')}</p>
{:else}
  <p class="flat-pad"><button class="primary" onclick={() => void app.sendNow()} disabled={app.busy}>{t('queue.send')}</button></p>
  <ul class="flat-rows" data-testid="queue">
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
            <button class="danger" onclick={() => void app.drop(item.clientOpId)}>{t('queue.drop')}</button>
          </div>
        {/if}
      </li>
    {/each}
  </ul>
{/if}
</div>

<style>
  li {
    padding: 10px 16px;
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
