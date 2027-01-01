<script lang="ts">
  // "Versions" under "Options and device": what this page is made of, in the panel every app of the family shows, and which hub
  // answers on the PC. Loaded with that page; the build knows the rest (`__BUILD__`, vite.config.ts).
  import VersionsPanel from 'appkit-ui/VersionsPanel.svelte';
  import { versionsLabels } from 'appkit-ui/versions';
  import type { Lang } from '../lib/i18n';
  import { modal } from '../lib/modal';
  import { systemOf, versionsOf } from '../lib/versions';
  import { wordOf } from '../lib/versionsTexts';

  let { hub, lang, onclose }: { hub: string; lang: Lang; onclose: () => void } = $props();

  const texts = $derived(
    lang === 'de'
      ? { close: 'Schließen', hub: 'Am PC antwortet tasks-desktop', none: 'Der PC hat noch nicht geantwortet.' }
      : { close: 'Close', hub: 'On the PC answers tasks-desktop', none: 'The PC has not answered yet.' },
  );
  const labels = $derived(versionsLabels((key) => wordOf(lang, key)));
</script>

<dialog aria-labelledby="versions-title" data-testid="versions-dialog" use:modal {onclose}>
  <VersionsPanel versions={versionsOf(__VERSION__, __BUILD__, systemOf(navigator))} {labels} id="versions-title" />
  <p data-testid="versions-hub">
    {#if hub}{texts.hub} <code class="untrusted" translate="no">{hub}</code>{:else}{texts.none}{/if}
  </p>
  <button onclick={(event) => event.currentTarget.closest('dialog')?.close()}>{texts.close}</button>
</dialog>

<style>
  dialog {
    width: min(92vw, 34rem);
    max-height: 85dvh;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 0.5);
  }
  dialog :global(.kit-versions-title) {
    font-size: 1.15rem;
  }
  /* A link of the panel is a target of a finger (MUI-02) and stays in its row. */
  dialog :global(dd a) {
    display: inline-block;
    min-width: 48px;
    padding-block: 12px;
  }
</style>
