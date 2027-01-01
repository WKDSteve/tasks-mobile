<script lang="ts">
  // The area Learn: the next step, the paths, the map and the reports.
  import type { App } from '../lib/app.svelte';
  import type { Lang, Translate } from '../lib/i18n';
  import PathList from '../views/PathList.svelte';

  let { app, t, lang }: { app: App; t: Translate; lang: Lang } = $props();
</script>

{#if app.screen === 'learn'}
  <!-- Fetched ahead at rest, so it opens at once and offline: not part of the start. -->
  {#await import('../views/Learn.svelte') then view}<view.default {app} {t} />{:catch}<p role="alert" data-testid="screen-load-failed"
      >{t('screen.load_failed')}</p
    >{/await}
{:else if app.screen === 'questions'}
  <!-- Read live, like the decisions: loaded when first opened. -->
  {#await import('../views/Questions.svelte') then view}<view.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
      >{t('screen.load_failed')}</p
    >{/await}
{:else if app.screen === 'paths'}
  <PathList {app} {t} />
{:else if app.screen === 'path'}
  <!-- A path is read live, like the contacts: loaded when first opened. -->
  {#await import('../views/PathView.svelte') then view}<view.default {app} {t} />{:catch}<p role="alert" data-testid="screen-load-failed"
      >{t('screen.load_failed')}</p
    >{/await}
{:else if app.screen === 'pathmap'}
  <!-- Loaded when first opened: it is not part of the start, whose size the tunnel pays for (tools/check-bundle-size.mjs). -->
  {#await import('../views/PathMap.svelte') then view}<view.default {app} {t} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
      >{t('screen.load_failed')}</p
    >{/await}
{:else if app.screen === 'reports'}
  {#await import('../views/Reports.svelte') then view}<view.default {app} {lang} />{:catch}<p role="alert" data-testid="screen-load-failed"
      >{t('screen.load_failed')}</p
    >{/await}
{/if}
