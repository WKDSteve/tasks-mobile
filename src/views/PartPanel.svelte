<script lang="ts">
  // The panel of one part (PartTabs). Every panel stays in the page, so nothing typed or chosen in it is lost when
  // another part is shown. With `alone` there is no tab list: the panel is a plain block.
  import type { Snippet } from 'svelte';

  let { name, id, current, alone = false, flush = false, children }: { name: string; id: string; current: string; alone?: boolean; flush?: boolean; children: Snippet } = $props();
</script>

<div
  role={alone ? undefined : 'tabpanel'}
  id="{name}-{id}"
  aria-labelledby={alone ? undefined : `${name}-tab-${id}`}
  hidden={current !== id}
  class:flush
>
  {@render children()}
</div>

<style>
  div {
    padding: 14px 16px;
  }
  div.flush {
    padding: 0;
  }
  div > :global(:first-child) {
    margin-top: 0;
  }
</style>
