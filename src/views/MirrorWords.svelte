<script lang="ts">
  // One sentence of the way "Mirror" in a view that has its own texts otherwise: what does not go through the mirror,
  // or is not in it.
  import { chooseLang } from '../lib/i18n';
  import { mirrorTexts, type MirrorTextKey } from '../lib/mirrorTexts';

  let { say, testid }: { say: MirrorTextKey; testid?: string } = $props();
  const t = mirrorTexts(chooseLang(navigator.languages));
</script>

<p class="muted" data-testid={testid}>{t(say)}</p>
