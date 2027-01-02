<script lang="ts">
  // The working order of an area on the phone: the open tasks in the engine's order, each with the engine's reason, and
  // apart what cannot be started (`tasks.work_order`, cut by the hub, MOB-02). A tap opens the task. With the PC there a
  // task is moved by a button (or by its grip), and the move can be taken back; an order the PC changed meanwhile wins.
  // Without the PC the page shows the order as last read, says from when it is, and moves nothing.
  import { tick, untrack } from 'svelte';
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import { dateTimeText, dayText } from '../lib/format';
  import type { Lang, Translate } from '../lib/i18n';
  import { modal } from '../lib/modal';
  import { CONFIRM_ABOVE, moveOp, reordered, type Reordered, type ReorderOp } from '../lib/reorder';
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

  type Said = 'moved' | 'undone' | 'moved_on_pc' | 'not_possible' | 'waits_first' | 'no_place' | 'too_old' | 'move_failed' | 'no_version';
  let arranging = $state(false);
  let moving = $state(false);
  let said = $state<Said | null>(null);
  /** The task the refusal of the engine is about (`waits_first`, `no_place`). */
  let saidTask = $state('');
  /** The way back of the last move, and the order it left: taken back only while the order is still that one. */
  let undo = $state.raw<{ op: ReorderOp; ids: string[] } | null>(null);
  let asked = $state.raw<{ op: ReorderOp; writes: number; ids: string[] } | null>(null);
  const movable = $derived(app.hasReorder && app.may('change') && live && variant === 'default' && read.state === 'read' && read.old === 'no');

  /** Whether moving is to be had here at all (in the variant it works in or not). */
  const offered = $derived(app.hasReorder && app.may('change') && live && read.state === 'read' && read.old === 'no' && read.order.entries.length > 1);

  const idsOf = (o: WorkOrder): string[] => o.entries.map((e) => e.id);
  const sameOrder = (a: string[], b: string[]): boolean => a.length === b.length && a.every((id, i) => id === b[i]);

  // What was said and the way back belong to one area.
  $effect(() => {
    void area;
    void variant;
    untrack(() => {
      said = null;
      undo = null;
      asked = null;
    });
  });

  /** The order as the PC has it now, shown; false (and said) when it is not the one the person looked at. */
  async function unchanged(seen: string[]): Promise<boolean> {
    const now = await ask(area, variant, true, new Set(areas));
    read = now;
    if (now.state === 'read' && now.old === 'no' && sameOrder(idsOf(now.order), seen)) return true;
    said = now.state === 'read' && now.old === 'no' ? 'moved_on_pc' : 'move_failed';
    undo = null;
    return false;
  }

  function refusal(code: string): Said {
    if (code === 'conflict') return 'moved_on_pc';
    if (code === 'not_for_devices' || code === 'level_too_low') return 'too_old';
    return code === 'invalid_argument' ? 'not_possible' : 'move_failed';
  }

  /** Say why the engine said no: its reason when the hub passes it, else what the code tells. */
  function say(result: Extract<Reordered, { ok: false }>): void {
    saidTask = result.why?.task ?? '';
    said = result.why ? (result.why.rule === 'waits_for' ? 'waits_first' : 'no_place') : refusal(result.code);
  }

  async function guarded(step: () => Promise<void>): Promise<void> {
    if (moving) return;
    moving = true;
    said = null;
    try {
      await step();
    } catch (error) {
      // Whether it arrived is not known: the order is read again and shows it.
      said = error instanceof HubRefused ? refusal(error.code) : 'move_failed';
      undo = null;
      again += 1;
    } finally {
      moving = false;
    }
  }

  /** Write a move that was checked; `back` when it takes the last one back. */
  async function write(op: ReorderOp, back: boolean): Promise<void> {
    const result = reordered(await app.reorder(op, false), op);
    if (!result.ok) {
      say(result);
      again += 1;
      return;
    }
    await app.refresh();
    const now = await ask(area, variant, true, new Set(areas));
    read = now;
    said = back ? 'undone' : 'moved';
    undo = !back && result.inverse && now.state === 'read' ? { op: result.inverse, ids: idsOf(now.order) } : null;
  }

  function move(id: string, to: number): void {
    if (read.state !== 'read' || !movable) return;
    const seen = idsOf(read.order);
    void guarded(async () => {
      if (!(await unchanged(seen))) return;
      const etag = byId.get(id)?.etag;
      if (!etag) {
        said = 'no_version';
        return;
      }
      const op = moveOp(seen, id, to, area, etag);
      if (!op) return;
      const would = reordered(await app.reorder(op, true), op);
      if (!would.ok) say(would);
      else if (would.writes > CONFIRM_ABOVE) asked = { op, writes: would.writes, ids: seen };
      else await write(op, false);
    });
  }

  function confirmed(): void {
    const step = asked;
    asked = null;
    if (!step) return;
    void guarded(async () => {
      if (await unchanged(step.ids)) await write(step.op, false);
    });
  }

  function takeBack(): void {
    const last = undo;
    if (!last) return;
    void guarded(async () => {
      if (await unchanged(last.ids)) await write(last.op, true);
    });
  }

  // The grip: only beside the buttons. The row under the finger when it is lifted is the place.
  let dragged = $state<string | null>(null);
  function drop(event: PointerEvent): void {
    const id = dragged;
    dragged = null;
    if (id === null || read.state !== 'read') return;
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-testid="order-list"] > li');
    const to = idsOf(read.order).indexOf(row?.getAttribute('data-id') ?? '');
    if (to >= 0) move(id, to);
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
<!-- While the order is changed, the room belongs to the list. -->
{#if !(arranging && movable)}<p class="muted">{wt('intro')}</p>{/if}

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

<!-- One line that stays in sight while the list is scrolled: what happened, the way back, and in or out of arranging. -->
<div class="said">
  <div role="status">
    {#if said}<p class="note" data-testid="order-said">{wt(said, { task: name(saidTask) })}</p>{/if}
  </div>
  {#if undo && movable}
    <button data-testid="order-undo" disabled={moving} onclick={takeBack}>{wt('undo')}</button>
  {/if}
  {#if offered && variant === 'default'}
    <button data-testid="order-arrange" onclick={() => (arranging = !arranging)}>{wt(arranging ? 'done' : 'arrange')}</button>
  {/if}
</div>
{#if offered && variant !== 'default'}<p class="muted">{wt('arrange_default')}</p>{/if}

{#if asked}
  <dialog class="confirm" aria-labelledby="order-ask" data-testid="order-confirm" use:modal onclose={() => (asked = null)}>
    <p id="order-ask">{wt('confirm', { n: asked.writes })}</p>
    <div class="actions">
      <button onclick={() => (asked = null)}>{wt('cancel')}</button>
      <button class="primary" onclick={confirmed}>{wt('move')}</button>
    </div>
  </dialog>
{/if}

{#if read.state === 'read'}
  {@const order = read.order}
  {#if order.partial}<p class="note" data-testid="order-partial">{wt('partial')}</p>{/if}
  {#if order.entries.length === 0}
    <p class="muted" data-testid="order-none">{wt('none')}</p>
  {:else}
    <ol data-testid="order-list">
      {#each order.entries as entry, i (entry.id)}
        {#if arranging && movable}
          <!-- One line a task: the grip (for a finger only; the buttons do the same), the title, the moves. -->
          <li class="arrange" data-id={entry.id}>
            <span
              class="grip"
              class:held={dragged === entry.id}
              data-testid="order-grip"
              aria-hidden="true"
              onpointerdown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                dragged = entry.id;
              }}
              onpointerup={drop}
              onpointercancel={() => (dragged = null)}>≡</span>
            <span class="what untrusted"><span class="lines two">{name(entry.id)}</span></span>
            <button disabled={moving || i === 0} aria-label={wt('up_of', { task: name(entry.id) })} onclick={() => move(entry.id, i - 1)}>↑</button>
            <button disabled={moving || i === order.entries.length - 1} aria-label={wt('down_of', { task: name(entry.id) })} onclick={() => move(entry.id, i + 1)}>↓</button>
            <button disabled={moving || i === 0} aria-label={wt('top_of', { task: name(entry.id) })} onclick={() => move(entry.id, 0)}>⤒</button>
          </li>
        {:else}
        <li data-id={entry.id}>
          <span class="n" aria-hidden="true">{i + 1}</span>
          <div class="what">
            {@render title(entry.id)}
            <!-- The engine's own words, always English. -->
            {#if entry.why}<span class="why muted untrusted" lang="en">{markHidden(entry.why)}</span>{/if}
          </div>
        </li>
        {/if}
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
  /* The longer words are those of the second choice: on a narrow phone it takes a line of its own. */
  .choose {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 10px 0;
  }
  .choose div {
    display: grid;
    flex: 2 1 6.5rem;
    gap: 4px;
    min-width: 0;
  }
  .choose div + div {
    flex: 3 1 12rem;
  }
  .choose select {
    padding-inline: 8px;
  }
  .choose label {
    font-size: 0.9rem;
  }
  .note {
    padding: 8px 10px;
    border-radius: var(--radius-sm);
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
  .said {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    gap: 8px;
    align-items: center;
    background: var(--bg);
  }
  .said [role='status'] {
    flex: 1;
    min-width: 0;
  }
  .said button {
    flex: none;
    min-height: 48px;
  }
  li.arrange {
    gap: 4px;
    align-items: center;
  }
  li.arrange .what {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  li.arrange button {
    flex: none;
    width: 48px;
    min-height: 48px;
    padding: 0;
  }
  .lines.two {
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }
  .grip {
    flex: none;
    display: grid;
    place-items: center;
    min-width: 48px;
    min-height: 48px;
    border: 1px dashed var(--line);
    border-radius: var(--radius-sm);
    touch-action: none;
    user-select: none;
    cursor: grab;
  }
  .grip.held {
    border-style: solid;
    background: var(--surface);
  }
  .why {
    padding: 0 12px 4px;
    font-size: 0.88rem;
    overflow-wrap: anywhere;
  }
</style>
