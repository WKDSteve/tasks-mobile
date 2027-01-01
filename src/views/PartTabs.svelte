<script lang="ts">
  // The tabs of a view that shows one part at a time. One line that scrolls when it does not fit; one stop for Tab, the
  // arrows go on from there and show the part at once. Each panel is `id="<name>-<part>"`, named by its tab.
  import { partForKey, type Part } from '../lib/parts';

  let { name, label, parts, current, onselect }: { name: string; label: string; parts: readonly Part[]; current: string; onselect: (id: string) => void } = $props();
  let list: HTMLDivElement | undefined = $state();

  $effect(() => {
    const tab = list?.querySelector<HTMLElement>(`[data-part="${current}"]`);
    if (!list || !tab) return;
    // Only the strip moves, never the page.
    const room = 24;
    if (tab.offsetLeft - room < list.scrollLeft) list.scrollLeft = tab.offsetLeft - room;
    else if (tab.offsetLeft + tab.offsetWidth + room > list.scrollLeft + list.clientWidth) list.scrollLeft = tab.offsetLeft + tab.offsetWidth + room - list.clientWidth;
  });

  function key(event: KeyboardEvent): void {
    const to = event.ctrlKey || event.altKey || event.metaKey ? null : partForKey(parts, current, event.key);
    if (to === null) return;
    event.preventDefault();
    onselect(to);
    list?.querySelector<HTMLElement>(`[data-part="${to}"]`)?.focus();
  }
</script>

<div class="tabs" role="tablist" aria-label={label} tabindex="-1" bind:this={list} onkeydown={key}>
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
    padding-inline: 6px;
    background: var(--surface);
    border-block: 1px solid var(--line);
  }
  .tabs:first-child,
  :global(.flat-head) + .tabs {
    border-top: 0;
  }
  @supports (scrollbar-width: none) {
    .tabs {
      scrollbar-width: none;
    }
  }
  button {
    position: relative;
    flex: none;
    border: 0;
    border-radius: 0;
    background: none;
    color: var(--muted);
    padding-inline: 10px;
  }
  button:focus-visible {
    outline-offset: -3px;
  }
  [aria-selected='true'] {
    color: var(--accent);
  }
  [aria-selected='true']::after {
    content: '';
    position: absolute;
    inset: auto 10px 0;
    border-bottom: 3px solid var(--accent);
  }
  .count {
    padding: 0 6px;
    border: 1px solid currentColor;
    border-radius: var(--radius-pill);
    font-size: 0.75rem;
    color: var(--tertiary);
  }
</style>
