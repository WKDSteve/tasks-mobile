<script lang="ts">
  // The way "Mirror" among the ways that need no connection to the PC, the first of them: set up, or, while it is in
  // use, its setting and the way back. Loaded only where the page offers it.
  import type { App } from '../lib/app.svelte';
  import type { Lang } from '../lib/i18n';
  import { leaveMirror, setAlways, useMirror } from '../lib/mirror';
  import { mirrorTexts } from '../lib/mirrorTexts';

  let { app, lang }: { app: App; lang: Lang } = $props();
  const t = $derived(mirrorTexts(lang));
  let busy = $state(false);
  let problem = $state<string | null>(null);
  let lost = $state(false);

  async function run(step: () => Promise<void>): Promise<void> {
    if (busy) return;
    busy = true;
    problem = null;
    try {
      await step();
    } finally {
      busy = false;
    }
  }
</script>

<section class="mirror" aria-labelledby="mirror-title" aria-busy={busy} data-testid="mirror-way" data-used={app.mirror !== null}>
  <h2 id="mirror-title">{t('card.title')}</h2>
  {#if app.mirror}
    <p>{t('card.used')}</p>
    <label class="always">
      <input
        type="checkbox"
        checked={app.mirror.always}
        onchange={(e) => {
          const always = e.currentTarget.checked;
          void setAlways(app, always).then((kept) => (lost = !kept));
        }}
        aria-describedby="mirror-always-help"
        data-testid="mirror-always"
      />
      {t('card.always')}
    </label>
    <p class="muted" id="mirror-always-help">{t('card.always_help')}</p>
    {#if lost}<p class="bad" role="alert">{t('card.lost')}</p>{/if}
    <p><button disabled={busy} onclick={() => void run(() => leaveMirror(app))} data-testid="mirror-leave">{t('card.leave')}</button></p>
  {:else}
    <p class="muted">{t('card.hint')}</p>
    <p><button class="primary" disabled={busy} onclick={() => void run(async () => void (problem = await useMirror(app)))} data-testid="mirror-use">{t('card.go')}</button></p>
    {#if problem !== null}
      <p class="bad" role="alert" data-testid="mirror-problem">{t('card.failed', { message: problem })}</p>
    {/if}
  {/if}
</section>

<style>
  .mirror {
    margin-top: 28px;
    padding-top: 14px;
    border-top: 1px solid var(--line);
  }
  h2 {
    margin: 0 0 6px;
    font-size: 1rem;
  }
  .always {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 48px;
  }
  /* The whole box is the target of a finger (MUI-02), as every control. */
  .always input {
    width: 48px;
    height: 48px;
    margin: 0;
    padding: 0;
    accent-color: var(--accent);
  }
</style>
