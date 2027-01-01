<script lang="ts">
  // A milestone reached, opened from its notice (`milestone`): a small congratulation, then what it is (title, the day
  // it was reached, its parts). The notice carried the id only (PWA-06); the rest is read from the hub, cut for this
  // phone (a part of an area not released is said, never named). Whether it is reached is the engine's (MOB-05): one
  // that was opened again since says so instead of cheering. Without the details (offline, or a hub that does not
  // give them yet) the congratulation stays, with why the rest is missing.
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import type { Lang } from '../lib/i18n';
  import { milestoneTranslator } from '../lib/milestoneTexts';

  let { app, lang }: { app: App; lang: Lang } = $props();

  const mt = $derived(milestoneTranslator(lang));
  const longDay = $derived(new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }));
  const at = (day: string) => new Date(`${day}T12:00:00Z`);

  const m = $derived(app.milestoneView);
  const cheer = $derived(m === null || m.reached !== null);
</script>

<p><button onclick={() => (app.screen = 'today')}>← {mt('back')}</button></p>

{#if cheer}
  <section class="cheer" aria-labelledby="milestone-cheer" data-testid="milestone-cheer">
    <p class="burst" aria-hidden="true">🎉</p>
    <h2 id="milestone-cheer">{mt('cheer')} {mt('reached')}</h2>
    {#if m}
      <p class="name untrusted" data-testid="milestone-title">{markHidden(m.title)}</p>
    {/if}
  </section>
{:else if m}
  <h2 class="untrusted" data-testid="milestone-title">{mt('title')}: {markHidden(m.title)}</h2>
  <p class="note" role="note" data-testid="milestone-not-reached">{mt('not_reached')}</p>
{/if}

{#if m}
  {#if m.summary}<p class="untrusted">{markHidden(m.summary)}</p>{/if}
  <ul class="facts">
    {#if m.reached}<li>{mt('reached_on', { date: longDay.format(at(m.reached)) })}</li>{/if}
    {#if m.due}<li>{mt('due', { date: longDay.format(at(m.due)) })}</li>{/if}
    <li>{mt('members', { done: m.progress.membersDone, total: m.progress.members })}</li>
  </ul>
  {#if m.members.length > 0}
    <ul class="members" data-testid="milestone-members">
      {#each m.members as member, i (i)}
        <li class:open={!member.done}>
          <span aria-hidden="true">{member.done ? '✓' : '○'}</span>
          {#if member.title !== null}<span class="untrusted">{markHidden(member.title)}</span>{:else}<span class="muted">{mt('member_hidden')}</span>{/if}
          <span class="muted">({mt(member.done ? 'member_done' : 'member_open')})</span>
        </li>
      {/each}
    </ul>
  {/if}
{:else if app.milestoneMissing}
  <p class="muted" data-testid="milestone-missing">{mt(app.milestoneMissing)}</p>
{:else}
  <p class="muted" role="status">{mt('loading')}</p>
{/if}

<style>
  .cheer {
    text-align: center;
    padding: 16px;
    margin-block: 8px 16px;
    border: 2px solid var(--ok);
    border-radius: var(--radius);
    background: var(--surface);
  }
  .cheer h2 {
    margin: 4px 0;
    color: var(--ok);
  }
  .burst {
    font-size: 3rem;
    margin: 0;
    line-height: 1.2;
  }
  @media (prefers-reduced-motion: no-preference) {
    .burst {
      animation: pop 600ms ease-out both;
    }
  }
  @keyframes pop {
    from {
      transform: scale(0.4) rotate(-20deg);
      opacity: 0;
    }
    70% {
      transform: scale(1.15) rotate(6deg);
      opacity: 1;
    }
    to {
      transform: scale(1);
    }
  }
  .name {
    font-weight: 600;
    font-size: 1.15rem;
    margin: 4px 0 0;
  }
  .note {
    border-left: 4px solid var(--warn);
    padding: 8px 12px;
    background: var(--surface-2);
  }
  .facts,
  .members {
    padding-inline-start: 0;
    list-style: none;
    display: grid;
    gap: 6px;
  }
  .members li.open {
    color: var(--warn);
  }
  @media (forced-colors: active) {
    .cheer {
      border-color: CanvasText;
    }
  }
</style>
