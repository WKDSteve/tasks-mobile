<script lang="ts">
  // The tabs of a view that shows one part at a time. One line that scrolls when it does not fit; one stop for Tab, the
  // arrows go on from there and show the part at once. Each panel is `id="<name>-<part>"`, named by its tab.
  import { partForKey, type Part } from '../lib/parts';

  let { name, label, parts, current, onselect }: { name: string; label: string; parts: readonly Part[]; current: string; onselect: (id: string) => void } = $props();
  let list: HTMLDivElement | undefined = $state();
  /** Something stands beyond the end of the strip: its last visible part fades out. */
  let more = $state(false);
  const measure = (): void => void (more = !!list && list.scrollWidth - list.clientWidth - list.scrollLeft > 2);

  $effect(() => {
    const tab = list?.querySelector<HTMLElement>(`[data-part="${current}"]`);
    if (!list || !tab) return;
    // Only the strip moves, never the page.
    const room = 24;
    if (tab.offsetLeft - room < list.scrollLeft) list.scrollLeft = tab.offsetLeft - room;
    else if (tab.offsetLeft + tab.offsetWidth + room > list.scrollLeft + list.clientWidth) list.scrollLeft = tab.offsetLeft + tab.offsetWidth + room - list.clientWidth;
  });

  $effect(() => {
    void parts;
    if (!list) return;
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(list);
    return () => watch.disconnect();
  });

  function key(event: KeyboardEvent): void {
    const to = event.ctrlKey || event.altKey || event.metaKey ? null : partForKey(parts, current, event.key);
    if (to === null) return;
    event.preventDefault();
    onselect(to);
    list?.querySelector<HTMLElement>(`[data-part="${to}"]`)?.focus();
  }
</script>

<div class="tabs" class:more role="tablist" aria-label={label} tabindex="-1" bind:this={list} onkeydown={key} onscroll={measure}>
  {#each parts as part (part.id)}
    <button
      type="button"
      role="tab"
      id="{name}-tab-{part.id}"
      data-part={part.id}
      aria-selected={part.id === current}
      tabindex={part.id === current ? 0 : -1}
      onclick={() => onselect(part.id)}
      >{part.label}{#if part.count}{' '}<span class="count">{part.count}</span>{/if}</button
    >
  {/each}
</div>

<style>
  .tabs {
    position: relative;
    display: flex;
    overflow-x: auto;
    margin: 8px 12px;
    padding: 4px;
    border-radius: var(--radius-lg);
    background: var(--tone-soft);
  }
  /* Lies over the end of the strip, takes no room and no tap. */
  .more::after {
    content: '';
    position: sticky;
    right: -4px;
    flex: none;
    width: 32px;
    margin-inline-start: -32px;
    background: linear-gradient(to right, transparent, var(--tone-soft));
    pointer-events: none;
  }
  @supports (scrollbar-width: none) {
    .tabs {
      scrollbar-width: none;
    }
  }
  button {
    position: relative;
    flex: 1 0 auto;
    border: 0;
    border-radius: var(--radius-tab);
    background: none;
    color: var(--muted);
    padding-inline: 12px;
  }
  button:focus-visible {
    outline-offset: -3px;
  }
  /* Not by the colour alone: raised and heavier, too. */
  [aria-selected='true'] {
    background: var(--surface);
    color: var(--tone);
    font-weight: 700;
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.25);
  }
  @media (forced-colors: active) {
    [aria-selected='true'] {
      border: 2px solid;
    }
  }
  .count {
    padding: 0 6px;
    border-radius: var(--radius-pill);
    background: var(--tone);
    color: var(--tone-on);
    font-size: 0.75rem;
    font-weight: 700;
  }
</style>
