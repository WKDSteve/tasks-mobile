<script lang="ts">
  // The working order of an area on the phone: the open tasks in the engine's order, each with the engine's reason, and
  // apart what cannot be started (`tasks.work_order`, cut by the hub, MOB-02). Read only: a tap opens the task. Without
  // the PC it shows the order as last read, and says from when it is.
  import { tick, untrack } from 'svelte';
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import { dateTimeText, dayText } from '../lib/format';
  import type { Lang, Translate } from '../lib/i18n';
  import { HubRefused } from '../lib/source';
  import type { TaskBrief } from '../lib/types';
  import { choice, keepOrder, keptOrder, VARIANTS, workOrder, type OrderHeld, type WorkOrder } from '../lib/workOrder';
  import { workOrderTranslator } from '../lib/workOrderTexts';

  let { app, t, lang }: { app: App; t: Translate; lang: Lang } = $props();

  const wt = $derived(workOrderTranslator(lang));

  // By its names: a refreshed snapshot with the same areas changes no choice.
  const areaKey = $derived((app.view?.areas ?? []).map((a) => a.name).join('/'));
  const areas = $derived(areaKey === '' ? [] : areaKey.split('/'));
  const byId = $derived(new Map((app.view?.tasks ?? []).map((task) => [task.id, task])));

  let picked = $state(choice.area);
  let variant = $state(choice.variant);
  // An area that is not shown any more is no choice.
  const area = $derived(areas.includes(picked) ? picked : (areas[0] ?? ''));
  $effect(() => {
    choice.area = area;
    choice.variant = variant;
  });

  type Read = { state: 'loading' | 'offline' | 'refused' | 'failed' } | { state: 'read'; order: WorkOrder; at: string; old: 'no' | 'offline' | 'failed' };
  let read = $state.raw<Read>({ state: 'loading' });
  let again = $state(0);
  const live = $derived(app.connection === 'live');
  const rev = $derived(app.view?.rev ?? '');

  // Read when the question or the vault changes; what stands for the same question stays until the answer is there.
  $effect(() => {
    void again;
    void rev;
    const [a, v, online] = [area, variant, live];
    const shown = new Set(areas);
    if (a === '') return;
    let current = true;
    untrack(() => {
      if (read.state !== 'read' || read.order.area !== a || read.order.variant !== v) read = { state: 'loading' };
    });
    void ask(a, v, online, shown).then((r) => {
      if (current) read = r;
    });
    return () => {
      current = false;
    };
  });

  async function ask(a: string, v: typeof variant, online: boolean, shown: ReadonlySet<string>): Promise<Read> {
    let why: 'offline' | 'failed' = 'offline';
    if (online) {
      try {
        const at = app.now().toISOString();
        const order = await app.workOrder(
          a,
          v,
          (doc) => workOrder(doc, a, v, shown),
          (kept, o) => keepOrder(kept, o, at),
        );
        if (order) return { state: 'read', order, at, old: 'no' };
        why = 'failed';
      } catch (error) {
        // Not released (any more): the copy went with it, nothing of it is shown.
        if (error instanceof HubRefused && (error.code === 'not_for_devices' || error.status === 404)) return { state: 'refused' };
        why = app.connection === 'live' ? 'failed' : 'offline';
      }
    }
    const kept = keptOrder(await app.keptOrders(), a, v, shown, app.now());
    return kept ? { state: 'read', ...kept, old: why } : { state: why };
  }

  // Back from a task opened here: the list stands where it was.
  let placed = false;
  $effect(() => {
    if (read.state !== 'read' || placed) return;
    placed = true;
    const to = choice.scroll;
    choice.scroll = 0;
    if (to > 0) void tick().then(() => window.scrollTo(0, to));
  });

  function openTask(task: TaskBrief): void {
    choice.scroll = window.scrollY;
    void app.openTask(task);
  }

  const name = (id: string): string => markHidden(byId.get(id)?.title ?? id);

  function reason(held: OrderHeld): string {
    const start = byId.get(held.id)?.start;
    return held.code === 'start' && start ? wt('held.start_on', { day: dayText(start, lang) }) : wt(`held.${held.code}`);
  }
</script>

{#snippet title(id: string)}
  {@const task = byId.get(id)}
  {#if task}
    <button class="title untrusted" onclick={() => openTask(task)}><span class="lines">{name(id)}</span></button>
  {:else}
    <span class="title untrusted plain"><span class="lines">{name(id)}</span></span>
  {/if}
{/snippet}

<p><button onclick={() => (app.screen = 'list')}>← {wt('back')}</button></p>

<h2>{t('order.title')}</h2>
<p class="muted">{wt('intro')}</p>

<div class="choose">
  <div>
    <label for="order-area">{wt('area')}</label>
    <select id="order-area" value={area} onchange={(e) => (picked = e.currentTarget.value)}>
      {#each areas as a (a)}<option value={a}>{a}</option>{/each}
    </select>
  </div>
  <div>
    <label for="order-variant">{wt('variant')}</label>
    <select id="order-variant" bind:value={variant}>
      {#each VARIANTS as v (v)}<option value={v}>{wt(`variant.${v}`)}</option>{/each}
    </select>
  </div>
</div>

<div role="status">
  {#if read.state === 'loading'}
    <p class="muted">{wt('loading')}</p>
  {:else if read.state !== 'read'}
    <p class="note" data-testid="order-{read.state}">{wt(read.state)}</p>
  {:else if read.old !== 'no'}
    <p class="note" data-testid="order-old">{wt(read.old === 'offline' ? 'as_of' : 'as_of_failed', { time: dateTimeText(Date.parse(read.at), lang) })}</p>
  {/if}
</div>
{#if live && (read.state === 'failed' || (read.state === 'read' && read.old === 'failed'))}
  <p><button data-testid="order-retry" onclick={() => (again += 1)}>{wt('retry')}</button></p>
{/if}

{#if read.state === 'read'}
  {@const order = read.order}
  {#if order.partial}<p class="note" data-testid="order-partial">{wt('partial')}</p>{/if}
  {#if order.entries.length === 0}
    <p class="muted" data-testid="order-none">{wt('none')}</p>
  {:else}
    <ol data-testid="order-list">
      {#each order.entries as entry, i (entry.id)}
        <li data-id={entry.id}>
          <span class="n" aria-hidden="true">{i + 1}</span>
          <div class="what">
            {@render title(entry.id)}
            <!-- The engine's own words, always English. -->
            {#if entry.why}<span class="why muted untrusted" lang="en">{markHidden(entry.why)}</span>{/if}
          </div>
        </li>
      {/each}
    </ol>
  {/if}
  {#if order.held.length > 0}
    <h3>{wt('held')} <span class="muted">({order.held.length})</span></h3>
    <ul data-testid="order-held">
      {#each order.held as held (held.id)}
        <li data-id={held.id} data-code={held.code}>
          <div class="what">
            {@render title(held.id)}
            <span class="why muted">{reason(held)}</span>
            {#if held.waits_for.length > 0}
              <span class="why muted untrusted">{wt('waits_for', { tasks: held.waits_for.map(name).join(', ') })}</span>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
  {/if}
{/if}

<style>
  h2 {
    font-size: 1.1rem;
    margin: 0 0 4px;
  }
  h3 {
    font-size: 1rem;
    margin: 20px 0 8px;
  }
  .choose {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    margin: 10px 0;
  }
  .choose div {
    display: grid;
    gap: 4px;
    min-width: 0;
  }
  .choose label {
    font-size: 0.9rem;
  }
  .note {
    padding: 8px 10px;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--surface);
  }
  ol,
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 6px;
  }
  li {
    display: flex;
    gap: 8px;
  }
  .n {
    flex: none;
    min-width: 1.8em;
    padding-top: 12px;
    text-align: right;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }
  .what {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 2px;
  }
  .title {
    width: 100%;
    text-align: left;
    font-weight: 600;
  }
  /* Apart from the padding of the button: a fourth line would show in it. */
  .lines {
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .plain {
    padding: 10px 12px;
  }
  .why {
    padding: 0 12px 4px;
    font-size: 0.88rem;
    overflow-wrap: anywhere;
  }
</style>
