<script lang="ts" module>
  import type { View } from '../lib/panZoom';

  // Where the map stood when a path was opened from it: the next time the map is drawn (back from the path) it stands
  // there again, once, and only when it holds the same boxes in the same places; any later time it shows the whole map.
  let kept: { boxes: string; view: View } | null = null;
</script>

<script lang="ts">
  // The competence map drawn: boxes and arrows (`layoutPathMap`), one finger moves it, two fingers zoom, a tap on a
  // path's box opens the path. The drawing is for the eye only (aria-hidden); the paths follow as a list of buttons
  // with name and stage, each with what the drawing shows of it (what it needs and is needed for, hard or soft, met or
  // open, a circle), for the keyboard and a screen reader, shown when a key reaches it.
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import { fit, PanZoom, wheelFactor } from '../lib/panZoom';
  import { BOX, clipText, type MapBox, type MapLayout } from '../lib/pathMapLayout';
  import type { MapTranslate } from '../lib/pathMapTexts';
  import type { PathStage } from '../lib/types';

  let {
    app,
    mt,
    layout,
    describe,
    stage,
  }: {
    app: App;
    mt: MapTranslate;
    layout: MapLayout;
    /** What a path's box says beyond its name and stage (`describeRow`). */
    describe: (id: string, cycle: boolean) => string;
    /** The stage of a path in words, as the list says it ("waiting on ..."). */
    stage: (id: string) => string;
  } = $props();

  const SYMBOL: Record<PathStage, string> = { done: '✓', doing: '◐', waiting: '🔒', idle: '○', parked: '‖' };
  /** About the characters of a title that fit a box; the whole title is in the list of boxes. */
  const FIT = 18;

  let canvas: HTMLDivElement | undefined = $state();
  let vw = $state(0);
  let vh = $state(0);
  const pz = new PanZoom();
  let view = $state<View>({ x: 0, y: 0, k: 1 });
  let downBox: string | null = null;

  /** The boxes and their places: the map is placed anew when they change. */
  const boxes = $derived(layout.boxes.map((b) => `${b.key}@${b.x},${b.y}`).join(' '));
  let placed = '';

  // Show the whole map once its place is known, or where it stood when a path was opened from it.
  $effect(() => {
    if (vw <= 0 || vh <= 0 || placed === boxes) return;
    placed = boxes;
    pz.view = kept?.boxes === boxes ? kept.view : fit(layout.width, layout.height, vw, vh);
    kept = null;
    view = pz.view;
  });

  // The size of the place, followed by hand: \`bind:clientWidth\` would pull its helper into the start of the page.
  $effect(() => {
    const el = canvas;
    if (!el) return;
    const take = () => {
      vw = el.clientWidth;
      vh = el.clientHeight;
    };
    take();
    const watch = new ResizeObserver(take);
    watch.observe(el);
    return () => watch.disconnect();
  });

  // A wheel zooms about the pointer; registered by hand, since it must not scroll the page (not passive).
  $effect(() => {
    const el = canvas;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      const factor = wheelFactor(e.deltaY, e.deltaMode);
      if (factor === 1) return;
      e.preventDefault();
      pz.zoomBy(factor, local(e));
      view = pz.view;
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  });

  function local(e: { clientX: number; clientY: number }) {
    const r = canvas!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function down(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    downBox = (e.target as Element | null)?.closest('[data-box]')?.getAttribute('data-box') ?? null;
    pz.pointerDown(e.pointerId, local(e));
    try {
      canvas?.setPointerCapture(e.pointerId);
    } catch {
      // A pointer that is gone already: its up or the lost capture ends it.
    }
  }

  function move(e: PointerEvent) {
    if (pz.pointerMove(e.pointerId, local(e))) view = pz.view;
  }

  function up(e: PointerEvent, cancelled = false) {
    const tap = pz.pointerUp(e.pointerId, cancelled);
    view = pz.view;
    if (!tap || downBox === null) return;
    const box = layout.boxes.find((b) => b.key === downBox);
    if (box?.path) open(box);
  }

  function open(box: MapBox) {
    if (!box.path) return;
    kept = { boxes, view: pz.view };
    void app.openPath(box.path, 'pathmap');
  }

  function zoom(factor: number) {
    pz.zoomBy(factor, { x: vw / 2, y: vh / 2 });
    view = pz.view;
  }

  function showAll() {
    pz.view = fit(layout.width, layout.height, vw, vh);
    view = pz.view;
  }

  /** The second line of a box: the stage of a path, else what kind of requirement it is (named as in the list). */
  function second(b: MapBox): string {
    if (b.kind === 'path') return b.stage === null ? '' : `${SYMBOL[b.stage]} ${mt(`stage.${b.stage}`)}${b.softOpen ? ' !' : ''}`;
    return mt(b.kind === 'project' ? 'box_project' : b.kind === 'absent' ? 'box_path' : b.kind === 'hidden' ? 'hidden' : 'unknown');
  }
  const paths = $derived(layout.boxes.filter((b) => b.path !== null));
</script>

<div class="tools">
  <button onclick={() => zoom(1 / 1.25)} aria-label={mt('zoom_out')} data-testid="pathmap-zoom-out">−</button>
  <button onclick={() => zoom(1.25)} aria-label={mt('zoom_in')} data-testid="pathmap-zoom-in">+</button>
  <button onclick={showAll} data-testid="pathmap-fit">{mt('zoom_fit')}</button>
</div>
<p class="muted hint">{mt('map_hint')}</p>

<div
  class="canvas"
  role="img"
  aria-label={mt('map_label')}
  bind:this={canvas}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={(e) => up(e)}
  onpointercancel={(e) => up(e, true)}
  onlostpointercapture={(e) => up(e, true)}
  data-testid="pathmap-canvas"
  style="--map-h: {Math.max(200, layout.height)}px"
  data-k={view.k.toFixed(3)}
>
  <svg width="100%" height="100%" aria-hidden="true" focusable="false">
    <defs>
      {#each ['met', 'open', 'bad'] as tone (tone)}
        <marker id="pm-arrow-{tone}" class="arrow {tone}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" />
        </marker>
      {/each}
    </defs>
    <g transform="translate({view.x} {view.y}) scale({view.k})">
      {#each layout.edges as e (e.key)}
        {@const tone = e.bad ? 'bad' : e.met ? 'met' : 'open'}
        <path class="edge {tone}" class:soft={e.gate === 'soft'} d={e.d} marker-end="url(#pm-arrow-{tone})" data-edge={e.key} />
      {/each}
      {#each layout.boxes as b (b.key)}
        <g class="box" transform="translate({b.x} {b.y})" data-box={b.key} data-kind={b.kind} data-stage={b.stage ?? 'none'} class:cycle={b.cycle}>
          <rect class="frame" width={BOX.w} height={BOX.h} rx="8" />
          {#if b.kind === 'path'}<rect class="stripe" width="6" height={BOX.h} rx="3" />{/if}
          <text x="14" y="24" class="title">{#if b.path?.icon}{`${b.path.icon} `}{/if}{b.title === '' ? '?' : markHidden(clipText(b.title, FIT))}</text>
          <text x="14" y="46" class="stage">{second(b)}</text>
        </g>
      {/each}
    </g>
  </svg>
</div>

<section class="boxlist" aria-label={mt('boxes')} data-testid="pathmap-boxes">
  <h3>{mt('boxes')}</h3>
  <ul>
    {#each paths as b, i (b.key)}
      {@const id = b.path?.id ?? ''}
      {@const about = describe(id, b.cycle)}
      {@const word = stage(id)}
      <li>
        <button class="untrusted" onclick={() => open(b)} data-boxitem={id} aria-describedby={about ? `pathmap-about-${i}` : undefined}
          >{markHidden(b.title)}{word ? `, ${markHidden(word)}` : ''}</button
        >
        {#if about}<p class="untrusted muted" id="pathmap-about-{i}">{markHidden(about)}</p>{/if}
      </li>
    {/each}
  </ul>
</section>

<style>
  .tools {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .tools button {
    min-width: 44px;
    min-height: 44px;
  }
  .hint {
    margin-block: 4px 8px;
  }
  .canvas {
    height: min(65dvh, 560px, var(--map-h));
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--surface);
    overflow: hidden;
    touch-action: none;
    user-select: none;
    cursor: grab;
  }
  svg {
    display: block;
  }
  .edge {
    fill: none;
    stroke-width: 2;
  }
  .edge.soft {
    stroke-dasharray: 6 4;
  }
  .edge.met,
  .arrow.met path {
    stroke: var(--muted);
  }
  .edge.open {
    stroke: var(--warn);
  }
  .edge.bad {
    stroke: var(--bad);
  }
  .arrow.met path {
    fill: var(--muted);
  }
  .arrow.open path {
    fill: var(--warn);
  }
  .arrow.bad path {
    fill: var(--bad);
  }
  .frame {
    fill: var(--surface-2);
    stroke: var(--line);
    stroke-width: 1.5;
  }
  .box[data-kind='hidden'] .frame,
  .box[data-kind='unknown'] .frame,
  .box[data-kind='project'] .frame {
    fill: var(--surface);
    stroke-dasharray: 5 4;
  }
  .box.cycle .frame {
    stroke: var(--bad);
    stroke-width: 2.5;
  }
  .box[data-kind='path'] {
    cursor: pointer;
  }
  .stripe {
    fill: var(--line);
  }
  .box[data-stage='done'] .stripe {
    fill: var(--ok);
  }
  .box[data-stage='doing'] .stripe {
    fill: var(--accent);
  }
  .box[data-stage='waiting'] .stripe {
    fill: var(--warn);
  }
  text {
    fill: var(--text);
    font-size: 13px;
  }
  .title {
    font-weight: 600;
  }
  .stage {
    fill: var(--muted);
  }
  .box[data-stage='done'] .stage {
    fill: var(--ok);
  }
  .box[data-stage='doing'] .stage {
    fill: var(--accent);
  }
  .box[data-stage='waiting'] .stage {
    fill: var(--warn);
  }
  /* For the keyboard and a screen reader: out of sight until a key reaches it. */
  .boxlist:not(:focus-within) {
    position: absolute;
    inset-inline: 0;
    height: 0;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .boxlist ul {
    list-style: none;
    padding: 0;
    display: grid;
    gap: 8px;
  }
  .boxlist button {
    width: 100%;
    min-height: 44px;
    text-align: left;
  }
  @media (forced-colors: active) {
    .frame,
    .edge {
      stroke: CanvasText;
    }
    text {
      fill: CanvasText;
    }
  }
</style>
