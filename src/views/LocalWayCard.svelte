<script lang="ts">
  // The card "folder or repository on the phone" on the pairing page: the way to a vault that lives on the phone,
  // beside pairing and the export file, which stay as they are. Loaded only where the page offers the way.
  import type { App } from '../lib/app.svelte';
  import type { Lang } from '../lib/i18n';
  import { setUpLocal, type LocalOrigin } from '../lib/localWay';
  import { localWayTexts } from '../lib/localWayTexts';

  let { app, lang }: { app: App; lang: Lang } = $props();
  const t = $derived(localWayTexts(lang));
  let busy = $state(false);
  let problem = $state<string | null>(null);

  async function setUp(origin: LocalOrigin): Promise<void> {
    if (busy) return;
    busy = true;
    problem = null;
    try {
      problem = await setUpLocal(app, origin);
    } finally {
      busy = false;
    }
  }
</script>

<section class="local" aria-labelledby="local-way-title" aria-busy={busy} data-testid="local-way">
  <h2 id="local-way-title">{t('card.title')}</h2>
  <p class="muted">{t('card.hint')}</p>
  <div class="actions">
    <button disabled={busy} onclick={() => void setUp('folder')} data-testid="local-folder">{t('card.folder')}</button>
    <button disabled={busy} onclick={() => void setUp('github')} data-testid="local-github">{t('card.github')}</button>
  </div>
  {#if problem !== null}
    <p class="bad" role="alert" data-testid="local-way-problem">{t('card.failed', { message: problem })}</p>
  {/if}
</section>

<style>
  .local {
    margin-top: 28px;
    padding-top: 14px;
    border-top: 1px solid var(--line);
  }
  h2 {
    margin: 0 0 6px;
    font-size: 1rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
</style>
