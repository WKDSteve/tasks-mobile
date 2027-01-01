<script lang="ts">
  // The menu: a drawer from the start edge with every place of the app, the areas as groups that fold. A choice has no
  // consequence, so a tap on one is enough; the back gesture, Esc and "Close" leave everything as it was.
  import { untrack } from 'svelte';
  import type { App, Screen } from '../lib/app.svelte';
  import { AREAS, type Area, type View } from '../lib/areas';
  import { areaText } from '../lib/areaTexts';
  import type { Lang, Translate } from '../lib/i18n';
  import { modal } from '../lib/modal';

  let { app, t, lang, onclose }: { app: App; t: Translate; lang: Lang; onclose: () => void } = $props();
  let dialog: HTMLDialogElement | undefined = $state();

  $effect(() => {
    if (app.connection === 'live') untrack(() => void (app.decisionCount ?? app.countDecisions()));
  });

  interface Item {
    id: string;
    label: string;
    count?: number | undefined;
    current: boolean;
    go: () => void;
  }

  const at = (screen: Screen): boolean => app.screen === screen;
  const view = (area: Area, v: View, label = areaText(lang, `view.${v}`)): Item => ({
    id: v,
    label,
    current: app.screen !== 'queue' && app.place.area === area && app.place.view === v && !at('taskcalendar') && !at('workorder'),
    go: () => app.goTo({ area, view: v }),
  });
  const screen = (s: Screen, label: string, go = () => void (app.screen = s)): Item => ({ id: s, label, current: at(s), go });

  const home = $derived(view('tasks', 'today', areaText(lang, 'home')));
  const groups = $derived(
    AREAS.map((area) => {
      const offered = app.targetsOf(area).filter((v) => v !== 'today' && v !== 'new');
      const items = offered.map((v) => view(area, v));
      if (area === 'tasks') {
        if (app.hasWorkOrder) items.push(screen('workorder', t('order.title')));
        items.push(screen('taskcalendar', t('calendar.title')));
        if (app.briefOffered) items.push(screen('brief', t('nav.brief')));
        const decide = items.find((i) => i.id === 'decide');
        if (decide) decide.count = app.decisionCount ?? undefined;
      }
      return { area, items };
    }).filter((g) => g.items.length > 0),
  );
  const lists = $derived(screen('checklists', t('lists.open'), () => void app.openLists()));
  const device = $derived(screen('queue', areaText(lang, 'device')));

  function choose(item: Item): void {
    dialog?.close();
    item.go();
  }
</script>

{#snippet entry(item: Item)}
  <button data-nav={item.id} aria-current={item.current ? 'page' : undefined} onclick={() => choose(item)}>
    <span>{item.label}</span>
    {#if item.count !== undefined}<span class="muted">{item.count}</span>{/if}
  </button>
{/snippet}

<dialog bind:this={dialog} class="drawer" aria-label={areaText(lang, 'menu')} data-testid="menu-drawer" use:modal {onclose}>
  <nav aria-label={areaText(lang, 'menu')}>
    <p translate="no">tasks mobile</p>
    {@render entry(home)}
    {#each groups as group (group.area)}
      <details data-area={group.area} open={group.area === app.area}>
        <summary>{areaText(lang, `area.${group.area}`)}</summary>
        {#each group.items as item (item.id)}{@render entry(item)}{/each}
      </details>
    {/each}
    {@render entry(lists)}
    {@render entry(device)}
    <button class="close" onclick={() => dialog?.close()}>{areaText(lang, 'close')}</button>
  </nav>
</dialog>

<style>
  .drawer {
    box-sizing: border-box;
    width: min(85%, 22rem);
    height: 100dvh;
    max-width: none;
    max-height: none;
    margin: 0 auto 0 0;
    padding: env(safe-area-inset-top) 0 env(safe-area-inset-bottom);
    border: 0;
    border-inline-end: 1px solid var(--line);
    background: var(--surface);
    color: var(--text);
    overscroll-behavior: contain;
  }
  .drawer::backdrop {
    background: rgb(0 0 0 / 0.5);
    overflow: hidden;
    overscroll-behavior: contain;
  }
  p {
    margin: 0;
    padding: 14px 16px;
    border-bottom: 1px solid var(--line);
    font-weight: 700;
  }
  button,
  summary {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-height: 48px;
    padding: 10px 16px;
    border: 0;
    border-bottom: 1px solid var(--line);
    border-radius: 0;
    background: none;
    text-align: start;
  }
  summary {
    font-weight: 600;
    justify-content: start;
  }
  summary::before {
    content: '›';
  }
  details[open] > summary::before {
    content: '⌄';
  }
  details button {
    padding-inline-start: 36px;
  }
  /* Not by the colour alone: heavier, too. */
  button[aria-current] {
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 700;
  }
  :focus-visible {
    outline-offset: -3px;
  }
</style>
