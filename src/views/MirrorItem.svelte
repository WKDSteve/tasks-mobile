<script lang="ts">
  // What the list "Waiting" says more of a write that went through the mirror: one that was sent and not answered yet,
  // or, for a conflict, what the PC has now.
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import { dateTimeText, dayText } from '../lib/format';
  import { translator, type Lang, type TextKey } from '../lib/i18n';
  import { restorePcState } from '../lib/mirrorDoc';
  import { mirrorTexts } from '../lib/mirrorTexts';
  import type { Pending } from '../lib/queue';

  let { app, lang, item }: { app: App; lang: Lang; item: Pending } = $props();
  const t = $derived(mirrorTexts(lang));
  const page = $derived(translator(lang));
  const now = $derived(item.state === 'conflict' ? restorePcState(item.current) : null);

  /** What the change was about, as the PC has it. */
  const lines = $derived.by(() => {
    if (!now) return [];
    const { op } = item;
    const status = now.status ? t('now.status', { status: page(`status.${now.status}` as TextKey) }) : '';
    const remind = now.remind ? t('now.remind', { day: `${dayText(now.remind)}${now.remindAt ? ` ${now.remindAt}` : ''}` }) : t('now.no_remind');
    const answer = now.answer === undefined ? t('now.no_answer') : t('now.answer', { answer: markHidden(now.answer) });
    if (op.op === 'set') return 'status' in op.patch ? [status] : [remind, status];
    if (op.op === 'answer') return [answer, status];
    if (now.point) return [`${markHidden(now.point.label)}: ${page(`point.${now.point.state}` as TextKey)}`];
    return [];
  });
</script>

{#if item.state === 'sent'}
  <p class="muted" data-testid="item-sent">{t('item.sent')}{#if !app.mirror} {t('item.sent_away')}{/if}</p>
{:else if now}
  <div data-testid="pc-now">
    <p>
      <strong>{t('now.title')}</strong>{#if now.at}<span class="muted">{' '}({t('now.at', { at: dateTimeText(new Date(now.at).getTime(), lang) })})</span>{/if}:
      <span class="untrusted" translate="no">{markHidden(now.title)}</span>
    </p>
    {#each lines.filter((line) => line !== '') as line (line)}<p class="untrusted">{line}</p>{/each}
  </div>
{/if}

<style>
  p {
    margin: 4px 0;
  }
</style>
