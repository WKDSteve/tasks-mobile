<script lang="ts">
  // Writes that wait for another PC than the one paired now: named, never sent from here. They stay unless the person
  // discards them, asked twice.
  import type { App } from '../lib/app.svelte';
  import type { Lang } from '../lib/i18n';
  import type { Elsewhere, Hubs } from '../lib/shellHubs';
  import { shellText, type ShellTextKey } from '../lib/shellTexts';

  let { app, hubs, waiting, lang }: { app: App; hubs: Hubs; waiting: Elsewhere[]; lang: Lang } = $props();
  const st = (key: ShellTextKey, params?: Record<string, string | number>) => shellText(lang, key, params);

  let asked = $state(false);
  let kept = $state(false);
  // What waits now: asked again on every change of screen, so that nothing is named that "disconnect" has deleted.
  // svelte-ignore state_referenced_locally
  let list = $state(waiting);
  const labels = $derived(list.flatMap((w) => w.labels));

  function look(): void {
    void hubs.waitingElsewhere().then(
      (w) => (list = w),
      () => {},
    );
  }
  $effect(() => {
    void app.screen;
    look();
  });

  async function discard(): Promise<void> {
    await hubs.discardOthers();
    list = [];
  }
</script>

{#if !kept && labels.length > 0}
  <section class="notice" role="status" data-testid="elsewhere">
    <p>{st('elsewhere.intro', { count: labels.length })}</p>
    <ul>
      {#each labels as label, i (i)}<li>{label}</li>{/each}
    </ul>
    <p>
      <button class="primary" type="button" onclick={() => (kept = true)}>{st('elsewhere.keep')}</button>
      {#if asked}
        <button type="button" class="danger" onclick={() => void discard()} data-testid="elsewhere-discard-sure">{st('elsewhere.discard_sure')}</button>
      {:else}
        <button type="button" onclick={() => (asked = true)} data-testid="elsewhere-discard">{st('elsewhere.discard')}</button>
      {/if}
    </p>
  </section>
{/if}
