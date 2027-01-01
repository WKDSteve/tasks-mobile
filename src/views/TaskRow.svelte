<script lang="ts">
  // One task on one line: the priority in front, the title cut at the end of the line, behind it the status as a pill
  // or a short note (a day).
  import { markHidden } from 'appkit-ui/text';

  let {
    id,
    title,
    prio,
    status = null,
    statusText = '',
    note = '',
    open,
  }: { id: string; title: string; prio: number | null; status?: string | null; statusText?: string; note?: string; open: () => void } = $props();
</script>

<li>
  <button class="task" data-id={id} onclick={open}>
    {#if prio !== null}<span class="prio" data-prio={prio}>P{prio}</span>{/if}
    <span class="title untrusted">{markHidden(title)}</span>
    {#if note}<span class="note muted">{note}</span>{/if}
    {#if status && statusText}<span class="pill" data-pill={status}>{statusText}</span>{/if}
  </button>
</li>

<style>
  li:not(:first-child) {
    border-top: 1px solid var(--line);
  }
  .task {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 10px;
    text-align: left;
    border: 0;
    border-radius: 0;
    background: var(--surface);
    padding-inline: 16px;
  }
  .prio {
    flex: none;
    font-weight: 700;
  }
  .prio[data-prio='1'] {
    color: var(--bad);
  }
  .prio[data-prio='2'] {
    color: var(--warn);
  }
  .title {
    flex: 1;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .note,
  .pill {
    flex: none;
    font-size: 0.8rem;
  }
  .pill {
    padding: 1px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
  }
  .pill[data-pill='doing'] {
    color: var(--accent);
    border-color: currentColor;
  }
  .pill[data-pill='decision'] {
    color: var(--tertiary);
    border-color: currentColor;
  }
  .pill[data-pill='blocked'] {
    color: var(--bad);
    border-color: currentColor;
  }
</style>
