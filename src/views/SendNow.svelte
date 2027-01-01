<script lang="ts">
  // "Saved. Send now?" after a task was made in the way "folder or repository on the phone" or the way "Mirror": Send, or Later. Esc and
  // the back gesture are "Later": nothing is lost either way, the changes stay counted in the status bar. A send that
  // did not go out is said here, and the question stays.
  import type { App } from '../lib/app.svelte';
  import type { Lang } from '../lib/i18n';
  import { sendLocal } from '../lib/localWay';
  import { localWayTexts } from '../lib/localWayTexts';
  import { sendMirror } from '../lib/mirror';
  import { modal } from '../lib/modal';

  let { app, lang, changes }: { app: App; lang: Lang; changes: number } = $props();
  const t = $derived(localWayTexts(lang));
  let sending = $state(false);
  let failed = $state(false);

  async function send(): Promise<void> {
    if (sending) return;
    sending = true;
    failed = false;
    try {
      failed = !(await (app.mirror ? sendMirror(app) : sendLocal(app)));
    } finally {
      sending = false;
    }
  }
</script>

<dialog class="ask" aria-labelledby="send-now-title" aria-describedby="send-now-text" aria-busy={sending} data-testid="send-now" use:modal onclose={() => (app.sendAsk = null)}>
  <h1 id="send-now-title">{t('ask.title')}</h1>
  <p id="send-now-text">{changes === 1 ? t('ask.one') : t('ask.many', { n: changes })}</p>
  <!-- The space of the line is kept, so the buttons do not move under the finger when it appears. -->
  <p class="state" class:bad={failed} role="status" data-testid="send-now-state">{sending ? t('ask.sending') : failed ? t('ask.failed') : ''}</p>
  <div class="actions">
    <button disabled={sending} onclick={() => (app.sendAsk = null)} data-testid="send-later">{t('ask.later')}</button>
    <button class="primary" disabled={sending} onclick={() => void send()} data-testid="send-go">{t('ask.send')}</button>
  </div>
</dialog>

<style>
  .ask {
    width: min(92vw, 28rem);
    padding: 12px;
    border: 2px solid var(--accent);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
  }
  .ask::backdrop {
    background: rgb(0 0 0 / 0.5);
  }
  h1 {
    margin: 0 0 6px;
    font-size: 1.1rem;
  }
  .state {
    min-height: 2.8em;
    margin: 6px 0;
    font-size: 0.9rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
  }
</style>
