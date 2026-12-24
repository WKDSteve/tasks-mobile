<script lang="ts">
  // Who works on the opened task now, on which machine, where and until when: read only. Loaded when a claimed task is
  // opened, not with the start (tools/check-bundle-size.mjs).
  import { claimWords } from '../lib/claimWords';
  import { chooseLang } from '../lib/i18n';
  import type { TaskBrief } from '../lib/types';

  let { claim }: { claim: NonNullable<TaskBrief['claim']> } = $props();
  const lang = chooseLang(navigator.languages);
</script>

<p class="muted untrusted" data-testid="task-claim">{claimWords(claim, lang).join(' · ')}</p>
