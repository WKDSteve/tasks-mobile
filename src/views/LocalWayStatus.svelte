<script lang="ts">
  // The status line in the way "folder or repository on the phone" (MOB-06): it names the way, where the vault came
  // from, from when it is, and how many changes have not been sent.
  import { dateTimeText } from '../lib/format';
  import type { Lang } from '../lib/i18n';
  import type { LocalState } from '../lib/localWay';
  import { localWayTexts, statusLine } from '../lib/localWayTexts';

  let { way, lang }: { way: LocalState; lang: Lang } = $props();
  const text = $derived(statusLine(localWayTexts(lang), way.origin, dateTimeText(new Date(way.at).getTime(), lang), way.changes));
</script>

<span class="muted" data-testid="local-status" data-origin={way.origin} data-changes={way.changes}>▣ {text}</span>
