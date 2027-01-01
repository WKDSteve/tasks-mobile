<script lang="ts">
  // The files on the PC the text of a task links to, below it: the text of a task is shown as it is written, so its
  // links are no links there. A tap asks how to open one (LinkedFile).
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import { pageLang, sizeText } from '../lib/format';
  import { forget, linked, tapped } from '../lib/linked.svelte';
  import { nameOf } from '../lib/linkedFiles';
  import { linkedTranslator } from '../lib/linkedTexts';
  import type { LinkedFile as File } from '../lib/types';
  import LinkedFile from './LinkedFile.svelte';

  let { app, id, files }: { app: App; id: string; files: readonly File[] } = $props();
  const lt = linkedTranslator(pageLang() === 'de' ? 'de' : 'en');

  // By its id alone: the same task read again keeps what is loaded.
  const shownId = $derived(id);
  $effect(() => {
    void shownId;
    return forget;
  });
</script>

<section aria-labelledby="linked-list" data-testid="linked-files">
  <h3 id="linked-list">{lt('list')}</h3>
  <ul>
    {#each files as file (file.link)}
      <li>
        <button aria-haspopup="dialog" onclick={() => tapped({ owner: { kind: 'task', id }, file, place: '', inText: false })}
          ><span class="untrusted">{markHidden(nameOf(file))}</span>{#if file.size !== null}{' '}<span class="muted">({sizeText(file.size)})</span>{/if}</button
        >
      </li>
    {/each}
  </ul>
</section>
{#if linked.asked}<LinkedFile {app} asked={linked.asked} />{/if}

<style>
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 8px;
  }
  button {
    max-width: 100%;
    text-align: left;
  }
</style>
