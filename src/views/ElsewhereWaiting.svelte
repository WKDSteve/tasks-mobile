<script lang="ts">
  // Writes that wait for another PC than the one paired now: named, never sent from here. They stay unless the person
  // discards them, asked twice.
  import type { Lang } from '../lib/i18n';
  import type { Elsewhere, Hubs } from '../lib/shellHubs';
  import { shellText, type ShellTextKey } from '../lib/shellTexts';

  let { hubs, waiting, lang }: { hubs: Hubs; waiting: Elsewhere[]; lang: Lang } = $props();
  const st = (key: ShellTextKey, params?: Record<string, string | number>) => shellText(lang, key, params);

  let asked = $state(false);
  let gone = $state(false);
  let kept = $state(false);
  const labels = $derived(waiting.flatMap((w) => w.labels));

  async function discard(): Promise<void> {
    await hubs.discardOthers();
    gone = true;
  }
</script>

{#if !gone && !kept && labels.length > 0}
  <section class="notice" role="status" data-testid="elsewhere">
    <p>{st('elsewhere.intro', { count: labels.length })}</p>
    <ul>
      {#each labels as label, i (i)}<li>{label}</li>{/each}
    </ul>
    <p>
      <button class="primary" type="button" onclick={() => (kept = true)}>{st('elsewhere.keep')}</button>
      {#if asked}
        <button type="button" onclick={() => void discard()} data-testid="elsewhere-discard-sure">{st('elsewhere.discard_sure')}</button>
      {:else}
        <button type="button" onclick={() => (asked = true)} data-testid="elsewhere-discard">{st('elsewhere.discard')}</button>
      {/if}
    </p>
  </section>
{/if}
