<script lang="ts">
  // The sheet from below that switches between the areas. A choice has no consequence, so a tap on one is enough; the
  // back gesture, Esc and "Close" leave everything as it was.
  import type { App } from '../lib/app.svelte';
  import { AREAS, type Area } from '../lib/areas';
  import { areaText } from '../lib/areaTexts';
  import type { Lang } from '../lib/i18n';
  import { modal } from '../lib/modal';

  let { app, lang, onclose }: { app: App; lang: Lang; onclose: () => void } = $props();
  let dialog: HTMLDialogElement | undefined = $state();

  function choose(area: Area): void {
    dialog?.close();
    // Also the area that is shown: from the queue, a task or a deeper screen it leads to its first target.
    app.goToArea(area);
  }
</script>

<dialog bind:this={dialog} class="sheet" aria-labelledby="areas-title" data-testid="area-sheet" use:modal {onclose}>
  <h2 id="areas-title">{areaText(lang, 'switch')}</h2>
  <ul>
    {#each AREAS.filter((a) => app.targetsOf(a).length > 0) as area (area)}
      <li>
        <button aria-current={area === app.area ? 'true' : undefined} onclick={() => choose(area)} data-area={area}>
          <strong>{areaText(lang, `area.${area}`)}</strong>
          <span class="muted">{areaText(lang, `hint.${area}`)}</span>
        </button>
      </li>
    {/each}
  </ul>
  <button onclick={() => dialog?.close()}>{areaText(lang, 'close')}</button>
</dialog>

<style>
  .sheet {
    box-sizing: border-box;
    width: min(100%, 32rem);
    max-width: none;
    max-height: 85dvh;
    margin: auto auto 0;
    padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
    border: 1px solid var(--line);
    border-bottom: 0;
    border-radius: 16px 16px 0 0;
    background: var(--surface);
    color: var(--text);
    overscroll-behavior: contain;
  }
  .sheet::backdrop {
    background: rgb(0 0 0 / 0.5);
    overflow: hidden;
    overscroll-behavior: contain;
  }
  h2 {
    margin: 0 0 8px;
    font-size: 1rem;
  }
  ul {
    display: grid;
    gap: 8px;
    margin: 0 0 12px;
    padding: 0;
    list-style: none;
  }
  li button {
    display: grid;
    width: 100%;
    min-height: 56px;
    text-align: start;
  }
  /* Not by the colour alone: a wider edge at its start. */
  li button[aria-current] {
    border-color: var(--accent);
    border-inline-start-width: 6px;
    background: var(--accent-soft);
  }
  .sheet > button {
    width: 100%;
  }
</style>
