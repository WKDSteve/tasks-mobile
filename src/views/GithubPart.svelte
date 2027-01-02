<script lang="ts">
  // The vault from GitHub, where this app has that way: on the pairing page beside the other ways, and under "Options
  // and device" once a vault is loaded. Its view, with the panel of the kit, is loaded with it.
  import type { App } from '../lib/app.svelte';
  import type { Lang } from '../lib/i18n';
  import { GithubWay } from '../lib/phoneVault';

  /** `ruled`: below other ways of the same page, with a line above and their size of heading. */
  let { app, lang, ruled = false }: { app: App; lang: Lang; ruled?: boolean } = $props();
</script>

{#if app.localWay instanceof GithubWay}
  <div class="local" class:ruled data-testid="local-way">
    {#await import('./GithubVault.svelte') then view}<view.default {app} way={app.localWay} {lang} />{:catch error}<p class="bad" role="alert">{String(error)}</p>{/await}
  </div>
{/if}

<style>
  .ruled {
    margin-top: 28px;
    padding-top: 14px;
    border-top: 1px solid var(--line);
  }
  .ruled :global(h2) {
    margin: 0 0 6px;
    font-size: 1rem;
  }
  .local :global(h3) {
    margin: 16px 0 6px;
    font-size: 1rem;
  }
</style>
