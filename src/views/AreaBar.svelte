<script lang="ts">
  // The bar at the lower edge: the targets of the area that is shown, and what waits for the PC as the last of every bar.
  import { type Snippet, untrack } from 'svelte';
  import BottomBar from 'appkit-ui/BottomBar.svelte';
  import type { App } from '../lib/app.svelte';
  import type { View } from '../lib/areas';
  import { areaText } from '../lib/areaTexts';
  import type { Lang, Translate } from '../lib/i18n';
  import BarIcon from './BarIcon.svelte';

  let { app, t, lang }: { app: App; t: Translate; lang: Lang } = $props();

  // The bar of the tasks has its way to the decisions from the start, not only after the list was open: it must not
  // move under a finger later.
  $effect(() => {
    if (app.connection === 'live' && app.area === 'tasks') untrack(() => void (app.decisionCount ?? app.countDecisions()));
  });

  const waiting = $derived(app.pending.length + app.unread);
  const items = $derived.by(() => {
    const icons: Record<View, Snippet> = { today, list, new: toNew, decide, day, meetings, clock, contacts, next, paths, map, read };
    return [
      ...app.targetsOf(app.area).map((view) => ({
        id: view,
        label: areaText(lang, `view.${view}`),
        icon: icons[view],
        current: app.screen !== 'queue' && app.place.view === view,
        onselect: () => app.goTo({ area: app.area, view }),
      })),
      { id: 'queue', label: t('nav.queue'), icon: queue, current: app.screen === 'queue', onselect: () => void (app.screen = 'queue') },
    ];
  });
</script>

{#snippet today()}<BarIcon name="today" />{/snippet}
{#snippet list()}<BarIcon name="list" />{/snippet}
{#snippet toNew()}<BarIcon name="new" />{/snippet}
{#snippet decide()}<BarIcon name="decide" />{/snippet}
{#snippet day()}<BarIcon name="day" />{/snippet}
{#snippet meetings()}<BarIcon name="meetings" />{/snippet}
{#snippet clock()}<BarIcon name="clock" />{/snippet}
{#snippet contacts()}<BarIcon name="contacts" />{/snippet}
{#snippet next()}<BarIcon name="next" />{/snippet}
{#snippet paths()}<BarIcon name="paths" />{/snippet}
{#snippet map()}<BarIcon name="map" />{/snippet}
{#snippet read()}<BarIcon name="read" />{/snippet}
{#snippet queue()}
  {#if waiting > 0}<span class="badge" data-testid="queue-count">{waiting}</span>{:else}<BarIcon name="queue" />{/if}
{/snippet}

<nav class="bottom" aria-label={areaText(lang, `area.${app.area}`)}>
  <!-- The bar draws the count as its icon, which is not read aloud. -->
  {#if waiting > 0}<p class="unseen">{t('nav.queue')}: {waiting}</p>{/if}
  <!-- Never more than five, so the kit's word for the rest is not needed. -->
  <BottomBar {items} t={(key) => key} />
</nav>

<style>
  .bottom {
    position: fixed;
    inset: auto 0 0;
  }
  /* The kit cuts a name at its box, which is too low for a g. */
  .bottom :global(.name) {
    line-height: 1.4;
  }
  .unseen {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    margin: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .badge {
    min-width: 22px;
    padding: 0 6px;
    border-radius: 999px;
    background: var(--accent);
    color: var(--accent-text);
    font-size: 0.85rem;
  }
</style>
