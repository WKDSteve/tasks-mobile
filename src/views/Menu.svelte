<script lang="ts">
  // The menu: a drawer from the start edge with every place of the app, the areas as groups that fold. A choice has no
  // consequence, so a tap on one is enough; the back gesture, Esc and "Close" leave everything as it was.
  import { untrack } from 'svelte';
  import type { App, Screen } from '../lib/app.svelte';
  import { AREAS, type Area, type Tone, type View } from '../lib/areas';
  import { areaText } from '../lib/areaTexts';
  import type { Lang, Translate } from '../lib/i18n';
  import { modal } from '../lib/modal';
  import Icon, { type IconName } from './Icon.svelte';

  let { app, t, lang, onclose }: { app: App; t: Translate; lang: Lang; onclose: () => void } = $props();
  let dialog: HTMLDialogElement | undefined = $state();

  $effect(() => {
    if (app.connection === 'live') untrack(() => void (app.decisionCount ?? app.countDecisions()));
  });

  /** Which groups stand open: that of the shown area at first, then as the person folds them; a late count changes none. */
  const folds = $state(untrack(() => Object.fromEntries(AREAS.map((area) => [area, area === app.area])) as Record<Area, boolean>));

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
    current: app.screen !== 'queue' && app.screen !== 'device' && app.place.area === area && app.place.view === v && !at('taskcalendar') && !at('workorder'),
    go: () => app.goTo({ area, view: v }),
  });
  const screen = (s: Screen, label: string, go = () => void (app.screen = s)): Item => ({ id: s, label, current: at(s), go });

  const home = $derived(view('tasks', 'today', areaText(lang, 'home')));
  const groups = $derived(
    AREAS.map((area) => {
      const offered = app.targetsOf(area).filter((v) => v !== 'today' && v !== 'new');
      const items = offered.map((v) => view(area, v));
      if (area === 'tasks') {
        // The order of the design: list, working order, calendar, decisions.
        const at = items.findIndex((i) => i.id === 'decide');
        const decide = at < 0 ? [] : items.splice(at, 1);
        if (app.hasWorkOrder) items.push(screen('workorder', t('order.title')));
        items.push(screen('taskcalendar', t('calendar.title')));
        for (const item of decide) items.push({ ...item, label: areaText(lang, 'sec.decide'), count: app.decisionCount ?? undefined });
        if (app.briefOffered) items.push(screen('brief', t('nav.brief')));
        const list = items.find((i) => i.id === 'list');
        if (list) list.count = app.view?.tasks.length;
      }
      return { area, items };
    }).filter((g) => g.items.length > 0),
  );
  const lists = $derived(screen('checklists', t('lists.open'), () => void app.openLists()));
  const device = $derived(screen('device', areaText(lang, 'device')));

  function choose(item: Item): void {
    dialog?.close();
    item.go();
  }
</script>

{#snippet entry(item: Item, icon?: IconName, tone?: Tone)}
  <button data-tone={tone} data-nav={item.id} aria-current={item.current ? 'page' : undefined} onclick={() => choose(item)}>
    {#if icon}<span class="sign"><Icon name={icon} /></span>{/if}
    <span class="label">{item.label}</span>
    {#if item.count !== undefined}<span class="muted">{item.count}</span>{/if}
  </button>
{/snippet}

<dialog bind:this={dialog} class="drawer" aria-label={areaText(lang, 'menu')} data-testid="menu-drawer" use:modal {onclose}>
  <nav aria-label={areaText(lang, 'menu')}>
    <div class="head" data-tone="start">
      <p translate="no">tasks mobile</p>
      <button class="close" aria-label={areaText(lang, 'close')} onclick={() => dialog?.close()}><Icon name="close" /></button>
    </div>
    {@render entry(home, 'home', 'start')}
    {#each groups as group (group.area)}
      <details data-tone={group.area} data-area={group.area} bind:open={folds[group.area]}>
        <summary><span class="sign"><Icon name={group.area} /></span>{areaText(lang, `area.${group.area}`)}</summary>
        {#each group.items as item (item.id)}{@render entry(item)}{/each}
      </details>
      {#if group.area === 'tasks'}{@render entry(lists, 'lists', 'lists')}{/if}
    {/each}
    <div class="foot">{@render entry(device, 'device', 'plain')}</div>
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
  nav {
    display: flex;
    flex-direction: column;
    min-height: 100%;
    padding: 0 8px 8px;
  }
  .head {
    display: flex;
    align-items: center;
    margin: 0 -8px 4px;
  }
  p {
    flex: 1;
    margin: 0;
    padding-inline: 16px;
    font-weight: 700;
  }
  .head .close {
    width: 48px;
    justify-content: center;
    padding: 0;
    border: 0;
  }
  .foot {
    margin-top: auto;
  }
  .label {
    flex: 1;
  }
  button,
  summary {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 52px;
    margin-block: 2px;
    padding: 8px 12px;
    border: 0;
    border-radius: var(--radius);
    background: none;
    text-align: start;
  }
  summary {
    font-weight: 600;
  }
  summary::after {
    content: '›' / '';
    width: 0.6em;
    margin-inline-start: auto;
    color: var(--muted);
  }
  details[open] > summary::after {
    transform: rotate(90deg);
  }
  details button {
    padding-inline-start: 56px;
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
