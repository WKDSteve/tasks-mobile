<script lang="ts">
  // Which areas of a repository go to the phone: only what is ticked is loaded. Where the repository does not say
  // what may, nothing is ticked at first. Esc and the back gesture are "Cancel".
  import type { GithubTranslate } from '../lib/githubTexts';
  import { modal } from '../lib/modal';
  import type { Found } from '../lib/phoneVault';

  let { found, t, onchoose }: { found: Found; t: GithubTranslate; /** `null`: the person went back. */ onchoose: (areas: string[] | null) => void } = $props();

  // svelte-ignore state_referenced_locally
  let chosen = $state<string[]>(found.by === 'file' ? found.areas.map((a) => a.name) : []);
  let asked = $state(false);
  const all = $derived(chosen.length === found.areas.length);
  const missing = $derived(asked && chosen.length === 0);
  let result: string[] | null = null;
  let dialog: HTMLDialogElement | undefined = $state();

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    asked = true;
    if (chosen.length === 0) return;
    result = [...chosen];
    dialog?.close();
  }
</script>

<dialog bind:this={dialog} aria-labelledby="areas-title" aria-describedby="areas-text" data-testid="area-choice" use:modal onclose={() => onchoose(result)}>
  <form onsubmit={submit} novalidate>
    <h1 id="areas-title">{t('areas.title')}</h1>
    <p id="areas-text">{t(found.by === 'file' ? 'areas.file' : 'areas.person')}</p>
    {#if found.closed > 0}<p class="muted" data-testid="areas-closed">{found.closed === 1 ? t('areas.closed_one') : t('areas.closed', { n: found.closed })}</p>{/if}
    <fieldset aria-describedby="areas-missing">
      <legend class="visually-hidden">{t('areas.legend')}</legend>
      {#if found.areas.length > 1}
        <label class="all">
          <input type="checkbox" checked={all} indeterminate={!all && chosen.length > 0} onchange={(e) => (chosen = e.currentTarget.checked ? found.areas.map((a) => a.name) : [])} />
          <span>{t('areas.all')}</span>
        </label>
      {/if}
      {#each found.areas as area (area.name)}
        <label>
          <input type="checkbox" value={area.name} bind:group={chosen} />
          <span translate="no">{area.name}</span>
          <span class="muted">{area.files === 1 ? t('areas.files_one') : t('areas.files', { n: area.files })}</span>
        </label>
      {/each}
    </fieldset>
    <!-- Its line is kept, so the buttons do not move when it appears. -->
    <p class="bad state" id="areas-missing" role="alert">{missing ? t('areas.none') : ''}</p>
    <div class="actions">
      <button type="button" onclick={() => dialog?.close()}>{t('areas.cancel')}</button>
      <button class="primary" type="submit" data-testid="areas-load">{t('areas.load')}</button>
    </div>
  </form>
</dialog>

<style>
  dialog {
    width: min(92vw, 30rem);
    max-height: 86dvh;
    padding: 16px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--surface);
    color: var(--text);
  }
  dialog:modal {
    overscroll-behavior: contain;
  }
  dialog::backdrop {
    overflow: hidden;
    overscroll-behavior: contain;
  }
  h1 {
    margin: 0 0 8px;
    font-size: 1.2rem;
  }
  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
  }
  label {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 48px;
    margin: 0;
    border-top: 1px solid var(--line);
  }
  label > span:first-of-type {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .all {
    font-weight: 600;
  }
  input {
    flex: none;
    width: 1.35em;
    min-height: 0;
    aspect-ratio: 1;
    margin: 0;
    accent-color: var(--accent);
  }
  .state {
    min-height: 1.45em;
    margin: 8px 0;
  }
  /* Always in reach, also under a long list. */
  .actions {
    position: sticky;
    bottom: -16px;
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
    margin: 0 -16px -16px;
    padding: 12px 16px;
    background: var(--surface);
  }
</style>
