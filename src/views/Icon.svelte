<script lang="ts" module>
  // Drawn on 24 by 24 with one line. A picture never stands alone: its control or its line carries the name.
  const LINES = {
    menu: 'M4 7h16M4 12h16M4 17h16',
    search: 'M4 11a7 7 0 1 0 14 0 7 7 0 0 0-14 0M16 16l4.5 4.5',
    filter: 'M4 7h16M7 12h10M10 17h4',
    close: 'M6 6l12 12M18 6 6 18',
    home: 'M4 11 12 4l8 7M6 10v10h12V10M10 20v-5h4v5',
    tasks: 'M5 4h14v16H5zM8.5 12l2.500 2.500 4.500-5',
    lists: 'M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1',
    office: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
    learn: 'M2 9l10-4 10 4-10 4zM6 11v5c3 2.500 9 2.500 12 0v-5M22 9v6',
    device: 'M9 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100',
  };
  export type IconName = keyof typeof LINES;
</script>

<script lang="ts">
  let { name }: { name: IconName } = $props();
</script>

<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d={LINES[name]} /></svg>
