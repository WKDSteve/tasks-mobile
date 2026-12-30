<script lang="ts">
  // On Today in the way "Mirror": the button that sends what is on this phone only. A send that did not go out is said
  // beside it; what did go out is counted in the status line until the PC answered.
  import type { App } from '../lib/app.svelte';
  import { chooseLang } from '../lib/i18n';
  import { sendMirror, unsent } from '../lib/mirror';
  import { mirrorTexts } from '../lib/mirrorTexts';

  let { app }: { app: App } = $props();
  const t = mirrorTexts(chooseLang(navigator.languages));
  const waiting = $derived(unsent(app.pending));
  let sending = $state(false);
  let failed = $state(false);

  async function send(): Promise<void> {
    if (sending) return;
    sending = true;
    failed = false;
    try {
      failed = !(await sendMirror(app));
    } finally {
      sending = false;
    }
  }
</script>

{#if waiting > 0}
  <p>
    <button class="primary" disabled={sending} aria-busy={sending} onclick={() => void send()} data-testid="mirror-send"
      >{waiting === 1 ? t('send.one') : t('send.many', { n: waiting })}</button
    >
  </p>
{/if}
<p class:bad={failed} role="status" data-testid="mirror-send-state">{sending ? t('send.sending') : failed ? t('send.failed') : ''}</p>

<style>
  p {
    margin: 0 0 8px;
  }
  p:empty {
    margin: 0;
  }
</style>
