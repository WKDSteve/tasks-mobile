<script lang="ts">
  // The status line in the way "Mirror" (MUI-05): from when what is shown is, as the PC wrote it, whether the mirror can
  // be reached, and what is still on its way: not sent, or sent and not answered.
  import type { App } from '../lib/app.svelte';
  import { dateTimeText } from '../lib/format';
  import type { Lang } from '../lib/i18n';
  import { unsent } from '../lib/mirror';
  import { mirrorLine, mirrorTexts } from '../lib/mirrorTexts';

  let { app, lang }: { app: App; lang: Lang } = $props();
  const waiting = $derived(unsent(app.pending));
  const sent = $derived(app.pending.filter((i) => i.state === 'sent').length);
  const at = $derived(app.viewAt ? dateTimeText(new Date(app.viewAt).getTime(), lang) : null);
</script>

<span class="muted" data-testid="mirror-status" data-waiting={waiting} data-sent={sent}
  >◫ {mirrorLine(mirrorTexts(lang), at, app.connection === 'offline', waiting, sent)}</span
>
