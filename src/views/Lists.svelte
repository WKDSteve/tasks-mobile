<script lang="ts">
  // The lists (checklists) the hub gives this phone: a quick line in, a tick, a photo. Which lists a phone sees is the
  // hub's to judge (the class of each list, a private one is not there, MOB-02); the page shows what it is sent and
  // writes only an entry (a new one, ticked or opened again, a photo): never the class of a list. Lists are read
  // while the PC can be reached; a write waits in the queue when it cannot, and the list says so. All text is shown as
  // text, hidden characters made visible (MSEC-05).
  import { untrack } from 'svelte';
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import type { Lang, Translate } from '../lib/i18n';
  import { MAX_FILE_BYTES, sizeText } from '../lib/attach';
  import type { TextKey } from '../lib/i18n';
  import { keepsForm, takeKept } from '../lib/keptTyped';
  import { listTranslator } from '../lib/listsTexts';
  import { addEntry, entryPhoto, pendingTick, tickEntry, waitingFor } from '../lib/listWrites';
  import { shrinkPhoto } from '../lib/photo';
  import type { ListEntry } from '../lib/types';

  let { app, t, lang }: { app: App; t: Translate; lang: Lang } = $props();
  const lt = $derived(listTranslator(lang));
  let line = $state('');
  let photoInput: HTMLInputElement | undefined = $state();
  /** The entry the photo that is being picked is for. */
  let photoFor: ListEntry | null = null;

  const detail = $derived(app.listView);
  // The line typed for a list is carried over the reload of a new version, to the same list.
  $effect(() => {
    if (app.screen !== 'checklist' || detail === null) return;
    const name = `list:${detail.list.id}`;
    untrack(() => {
      if (line === '') line = takeKept(name, { text: '' }).text;
    });
    return keepsForm(name, () => ({ text: line }));
  });
  const canAdd = $derived(app.may('create') && !app.fromFile);
  const canChange = $derived(app.may('change') && !app.fromFile);
  const waiting = $derived(detail === null ? [] : waitingFor(app, detail.list.id));
  /** The words of a write that waits; a tick is shown at its entry. */
  function waits(item: (typeof waiting)[number]): string {
    if (item.op.op === 'entry_add') return item.op.title;
    return item.op.op === 'upload' ? `${item.label}: ${lt('photo')}` : item.label;
  }

  // The tick on its way: once it is sent it waits no more, and the list is not read again yet. Without this the box would
  // jump back to its old state in between.
  let ticking = $state.raw<{ id: string; done: boolean } | null>(null);

  /** A tick that was not taken (no right, a full queue) goes back in the box too. */
  async function tick(entry: ListEntry, box: HTMLInputElement): Promise<void> {
    ticking = { id: entry.id, done: box.checked };
    try {
      if (!(await tickEntry(app, entry, box.checked))) box.checked = entry.done;
    } finally {
      ticking = null;
    }
  }

  async function add(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (await addEntry(app, line)) line = '';
  }

  function picked(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const entry = photoFor;
    photoFor = null;
    if (file && entry) void shrinkPhoto(file).then((blob) => entryPhoto(app, entry, { blob, kind: 'photo' }));
  }

  function takePhoto(entry: ListEntry): void {
    app.fileProblem = null;
    photoFor = entry;
    photoInput?.click();
  }
</script>

{#if app.screen === 'checklist'}
  <p><button onclick={() => void app.openLists()}>← {lt('back')}</button></p>
  {#if detail === null}
    <p class="muted" role="status">{app.connection === 'live' ? t('paths.loading') : t('lists.needs_pc')}</p>
  {:else}
    <h2 class="untrusted" data-testid="list-title">{markHidden(detail.list.title)}</h2>
    {#if canAdd}
      <form class="add" onsubmit={add}>
        <label
          >{lt('new_entry')}
          <input type="text" bind:value={line} maxlength="400" autocomplete="off" enterkeyhint="done" data-testid="list-line" />
        </label>
        <button type="submit" class="primary" disabled={app.busy || line.trim() === ''} data-testid="list-add">{lt('add')}</button>
      </form>
    {/if}
    <input
      bind:this={photoInput}
      class="hidden-input"
      type="file"
      accept="image/*"
      capture="environment"
      tabindex="-1"
      aria-hidden="true"
      onchange={picked}
      data-testid="list-photo-input"
    />
    {#if app.fileProblem}
      <p class="bad" role="alert" data-testid="list-photo-problem">{t(`capture.file_problem.${app.fileProblem}` as TextKey, { n: 1, size: sizeText(MAX_FILE_BYTES) })}</p>
    {/if}
    {#if waiting.length > 0}
      <section aria-labelledby="list-waiting" data-testid="list-waiting">
        <h3 id="list-waiting">{lt('waiting')}</h3>
        <ul>
          {#each waiting as item (item.clientOpId)}
            <li data-state={item.state}><span class="untrusted">{markHidden(waits(item))}</span> <span class="muted">({item.state === 'waiting' ? lt('waits') : t(`queue.state.${item.state}`)})</span></li>
          {/each}
        </ul>
        <button type="button" onclick={() => (app.screen = 'queue')}>{lt('look')}</button>
      </section>
    {/if}
    {#if detail.entries.length === 0}
      <p class="muted">{lt(detail.partial ? 'entries_need_pc' : 'empty')}</p>
    {:else}
      <ul class="entries">
        {#each detail.entries as entry (entry.id)}
          <li style:margin-inline-start={`${entry.depth * 16}px`}>
            <label class="tick">
              <input
                type="checkbox"
                checked={pendingTick(app, entry) ?? (ticking?.id === entry.id ? ticking.done : entry.done)}
                disabled={app.busy || !canChange}
                onchange={(e) => void tick(entry, e.currentTarget)}
                data-entry={entry.id}
              />
              <span class="untrusted" class:done={entry.done}>{markHidden(entry.title)}</span>
            </label>
            {#if entry.text !== ''}<p class="muted untrusted text">{markHidden(entry.text)}</p>{/if}
            {#if canChange}
              {#if !__SHELL__}<button type="button" class="photo" disabled={app.busy} onclick={() => takePhoto(entry)} data-photo={entry.id}>{lt('photo')}</button>{/if}
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
    {#if detail.partial && detail.entries.length > 0}<p class="muted" role="status">{lt('partial')}</p>{/if}
  {/if}
{:else}
  <p><button onclick={() => (app.screen = 'today')}>← {t('nav.today')}</button></p>
  <section aria-labelledby="lists-title" data-testid="lists">
    <h2 id="lists-title">{lt('title')}</h2>
    {#if app.listsRefused}
      <p class="muted" role="status">{lt('refused')}</p>
    {:else if app.lists === null}
      <p class="muted">{lt('unread')}</p>
    {:else if app.lists.length === 0}
      <p class="muted">{lt('none')}</p>
    {:else}
      {#if app.listsKept}<p class="muted" role="status">{lt('kept')}</p>{/if}
      <ul class="rows">
        {#each app.lists as l (l.id)}
          <li>
            <button class="row" data-list={l.id} onclick={() => void app.openList(l)}>
              <span class="title untrusted">{markHidden(l.title)}</span>
              {#if !app.listsKept}<span class="muted">{lt('count', { open: l.open, total: l.total })}</span>{/if}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/if}

<style>
  ul {
    list-style: none;
    padding: 0;
    margin: 0 0 8px;
    display: grid;
    gap: 6px;
  }
  .row {
    width: 100%;
    display: grid;
    gap: 2px;
    text-align: left;
    padding: 10px 12px;
    min-height: 48px;
  }
  .title {
    font-weight: 600;
  }
  h3 {
    font-size: 1rem;
    margin: 0 0 4px;
  }
  .add {
    display: grid;
    gap: 6px;
    margin-block-end: 12px;
  }
  .add label {
    display: grid;
    gap: 4px;
  }
  .tick {
    display: flex;
    gap: 10px;
    align-items: center;
    min-height: 48px;
  }
  .tick input {
    inline-size: 24px;
    block-size: 24px;
  }
  .done {
    text-decoration: line-through;
    opacity: 0.7;
  }
  .text {
    margin: 0 0 4px 34px;
  }
  .photo {
    min-height: 48px;
    margin-inline-start: 34px;
  }
  .hidden-input {
    display: none;
  }
</style>
