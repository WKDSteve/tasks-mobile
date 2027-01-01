<script lang="ts" module>
  import type { View } from '../lib/areas';

  // Drawn on 24 by 24 with one line; the name of the target stands below, so a picture says nothing alone.
  const LINES: Record<View | 'queue', string> = {
    today: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4M8 12a4 4 0 1 0 8 0 4 4 0 0 0-8 0',
    list: 'M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1',
    new: 'M12 5v14M5 12h14',
    decide: 'M12 21V11M12 11 6 5M12 11l6-6M6 9V5h4M14 5h4v4',
    day: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h4',
    meetings: 'M5 8a3 3 0 1 0 6 0 3 3 0 0 0-6 0M2 19c0-3 2.5-5 6-5s6 2 6 5M15 5.5a3 3 0 0 1 0 5M17 14.5c3 .5 5 2 5 4.5',
    clock: 'M4 12a8 8 0 1 0 16 0 8 8 0 0 0-16 0M12 7v5l3 2',
    contacts: 'M5 3h14v18H5zM9 10a3 3 0 1 0 6 0 3 3 0 0 0-6 0M8 17c1-2 7-2 8 0',
    next: 'M4 12h15M13 6l6 6-6 6',
    paths: 'M4 18a2 2 0 1 0 4 0 2 2 0 0 0-4 0M16 6a2 2 0 1 0 4 0 2 2 0 0 0-4 0M8 18h6a4 4 0 0 0 0-8h-4a2 2 0 0 1 0-4h6',
    map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
    read: 'M12 6c-2-2-5-2-9-2v14c4 0 7 0 9 2 2-2 5-2 9-2V4c-4 0-7 0-9 2v14',
    queue: 'M7 3h10M7 21h10M8 3c0 5 8 6 8 9s-8 4-8 9M16 3c0 5-8 6-8 9s8 4 8 9',
  };
</script>

<script lang="ts">
  let { name }: { name: View | 'queue' } = $props();
</script>

<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d={LINES[name]} /></svg>
