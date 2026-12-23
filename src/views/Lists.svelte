<script lang="ts">
  // The lists (checklists) the hub gives this phone: a quick line in, a tick, a photo. Which lists a phone sees is the
  // hub's to judge (the class of each list, a private one is not there, MOB-02); the page shows what it is sent and
  // writes only an entry (a new one, ticked or opened again, a photo): never the class of a list. Everything is read and
  // written while the PC can be reached, nothing waits in the queue. All text is shown as text, hidden characters made
  // visible (MSEC-05).
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import type { Lang, Translate } from '../lib/i18n';
  import { listTranslator } from '../lib/listsTexts';
  import { shrinkPhoto } from '../lib/photo';
  import type { ListEntry } from '../lib/types';

  let { app, t, lang }: { app: App; t: Translate; lang: Lang } = $props();
  const lt = $derived(listTranslator(lang));
  let line = $state('');
  let photoInput: HTMLInputElement | undefined = $state();
  /** The entry the photo that is being picked is for. */
  let photoFor: ListEntry | null = null;

  const detail = $derived(app.listView);
  const canAdd = $derived(app.may('create') && app.connection === 'live');
  const canChange = $derived(app.may('change') && app.connection === 'live');

  async function add(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (await app.addEntry(line)) line = '';
  }

  function picked(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const entry = photoFor;
    photoFor = null;
    if (file && entry) void shrinkPhoto(file).then((blob) => app.entryPhoto(entry, { blob, kind: 'photo' }));
  }

  function takePhoto(entry: ListEntry): void {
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
    {#if detail.entries.length === 0}
      <p class="muted">{lt('empty')}</p>
    {:else}
      <ul class="entries">
        {#each detail.entries as entry (entry.id)}
          <li style:margin-inline-start={`${entry.depth * 16}px`}>
            <label class="tick">
              <input
                type="checkbox"
                checked={entry.done}
                disabled={app.busy || !canChange}
                onchange={(e) => void app.tickEntry(entry, e.currentTarget.checked)}
                data-entry={entry.id}
              />
              <span class="untrusted" class:done={entry.done}>{markHidden(entry.title)}</span>
            </label>
            {#if entry.text !== ''}<p class="muted untrusted text">{markHidden(entry.text)}</p>{/if}
            {#if canChange}
              <button type="button" class="photo" disabled={app.busy} onclick={() => takePhoto(entry)} data-photo={entry.id}>{lt('photo')}</button>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
    {#if detail.partial}<p class="muted" role="status">{lt('partial')}</p>{/if}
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
      <ul class="rows">
        {#each app.lists as l (l.id)}
          <li>
            <button class="row" data-list={l.id} onclick={() => void app.openList(l)}>
              <span class="title untrusted">{markHidden(l.title)}</span>
              <span class="muted">{lt('count', { open: l.open, total: l.total })}</span>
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
