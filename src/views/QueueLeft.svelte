<script lang="ts">
  // What the queue keeps for the person although it is never sent (loaded when there is some, not with the start): the
  // words and the photo of a write whose list is private or gone meanwhile, those of an entry that was refused, a photo or voice note
  // the PC did not take (its task finished, its area not released any more), and the entries that did not read back. The
  // content stays on this phone: no message and no log names it.
  import type { App } from '../lib/app.svelte';
  import { attachText } from '../lib/attachTexts';
  import type { Lang } from '../lib/i18n';
  import { listTranslator } from '../lib/listsTexts';
  import { hubTooOld } from '../lib/listWrites';
  import { GONE, type Pending } from '../lib/queue';

  /** Without `item`: the entries that did not read back. */
  let { app, lang, item }: { app: App; lang: Lang; item?: Pending } = $props();
  const lt = $derived(listTranslator(lang));
  let said = $state('');
  let photo = $state<string | null>(null);

  const op = $derived(item?.op);
  const text = $derived(op?.op === 'entry_add' ? op.title : null);
  const file = $derived(op?.op === 'upload' ? op.file : null);

  $effect(() => {
    if (!file) return;
    let url: string | null = null;
    let left = false;
    void app.queue.fileStore.get(file.key).then((blob) => {
      if (blob && !left) photo = url = URL.createObjectURL(blob);
    });
    return () => {
      left = true;
      if (url) URL.revokeObjectURL(url);
    };
  });

  async function copy(words: string): Promise<void> {
    said = '';
    try {
      await navigator.clipboard.writeText(words);
      said = lt('copied');
    } catch {
      said = lt('copy_failed');
    }
  }
</script>

{#if item === undefined}
  <section class="unread" data-testid="queue-unread">
    <p class="bad" role="status">{lt('unread_kept', { n: app.unread })}</p>
    <button type="button" onclick={() => void app.dropUnread()}>{lt('unread_drop')}</button>
  </section>
{:else if text !== null}
  {#if hubTooOld(item)}<p>{lt('hub_too_old')}</p>{/if}
  <p><button type="button" onclick={() => void copy(text)}>{lt('copy')}</button> <span role="status">{said}</span></p>
{:else if file && photo}
  {#if item.current !== GONE}<p data-testid="file-left">{attachText(lang, item.code === 'not_found' || item.code === 'not_for_devices' ? 'gone' : 'still_here')}</p>{/if}
  <p><a href={photo} download={file.name}>{attachText(lang, file.kind === 'photo' ? 'save_photo' : 'save_voice')}</a></p>
{/if}

<style>
  .unread {
    margin-block: 12px;
  }
  button,
  a {
    min-height: 48px;
  }
  a {
    display: inline-flex;
    align-items: center;
  }
</style>
