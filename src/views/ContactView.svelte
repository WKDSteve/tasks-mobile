<script lang="ts">
  // One contact: who the person is, and how to reach them: a number is a `tel:` link, an address a `mailto:` link, both
  // large enough to hit with a thumb (and only when the hub gave them: a public area, or an internal one the PC
  // released). The notes and the meetings of the contact follow, one part at a time (MUI-09). A number or an address is never put into a notice; the
  // links carry only what `plainPhone` and `plainEmail` let through (no `;`, no `?`). All text is shown as text, hidden
  // characters made visible (MSEC-05).
  import { markHidden } from 'appkit-ui/text';
  import type { App } from '../lib/app.svelte';
  import type { Translate } from '../lib/i18n';
  import { partText } from '../lib/partTexts';
  import { shownPart, type Part } from '../lib/parts';
  import MirrorWords from './MirrorWords.svelte';
  import PartPanel from './PartPanel.svelte';
  import PartTabs from './PartTabs.svelte';

  let { app, t }: { app: App; t: Translate } = $props();

  const contact = $derived(app.contactView?.contact ?? app.openedContact);
  let chosen = $state('notes');
  const parts = $derived.by(() => {
    const out: Part[] = [];
    if (app.contactView?.notes) out.push({ id: 'notes', label: partText('notes') });
    if (app.contactView && app.contactView.history.length > 0) out.push({ id: 'meetings', label: partText('meetings') });
    return out;
  });
  const part = $derived(shownPart(parts, chosen));
  /** The digits and the leading `+` of a number: what a `tel:` link needs. */
  const dial = (number: string) => number.replace(/[^0-9+]/g, '');
</script>

<div class="flat">
<button class="flat-back" onclick={() => (app.screen = 'contacts')}>← {t('contacts.back')}</button>

{#if contact}
  <div class="flat-head">
    <div class="name">
      <h2 class="untrusted" data-testid="contact-name">{markHidden(contact.name)}</h2>
      {#if app.may('change')}<button data-testid="contact-edit" onclick={() => app.openContactForm(contact)}>{t('contact.edit')}</button>{/if}
    </div>
    <p class="muted untrusted">
      {contact.area}{#if contact.org}{' · '}{markHidden(contact.org)}{/if}{#if contact.role}{' · '}{markHidden(contact.role)}{/if}{#if contact.tz}{' · '}{contact.tz}{/if}
    </p>
    {#if contact.tags.length > 0}<p class="muted untrusted">{contact.tags.map(markHidden).join(' · ')}</p>{/if}
    {#if !contact.data}<p class="muted" role="status">{t('contact.no_data')}</p>{/if}
  </div>
  {#if contact.data}
    <ul class="flat-rows" data-testid="reach">
      {#each contact.phones as number (number)}
        <li><a class="link" href={`tel:${dial(number)}`} data-testid="tel">{t('contact.call', { number })}</a></li>
      {/each}
      {#each contact.emails as address (address)}
        <li><a class="link" href={`mailto:${address}`} data-testid="mailto">{t('contact.mail', { address })}</a></li>
      {/each}
    </ul>
  {/if}
  {#if app.contactView === null && app.mirror}
    <div class="flat-pad"><MirrorWords say="missing" /></div>
  {:else if app.contactView === null}
    <p class="muted flat-pad" role="status">{app.connection === 'live' ? t('paths.loading') : t('contacts.unread')}</p>
  {:else if parts.length > 0}
    {@const alone = parts.length === 1}
    {#if !alone}<PartTabs name="contact" label={partText('parts')} {parts} current={part} onselect={(id) => (chosen = id)} />{/if}
    {#if app.contactView.notes !== ''}
      <PartPanel name="contact" id="notes" current={part} {alone}>
        {#if alone}<h3>{t('contact.notes')}</h3>{/if}
        <p class="untrusted notes">{markHidden(app.contactView.notes)}</p>
      </PartPanel>
    {/if}
    {#if app.contactView.history.length > 0}
      <PartPanel name="contact" id="meetings" current={part} {alone}>
        {#if alone}<h3>{t('contact.history')}</h3>{/if}
        <ul class="plain">
          {#each app.contactView.history as h (h.id)}<li class="untrusted">{markHidden(h.title)}{#if h.present}{' · '}{t('contact.present')}{/if}</li>{/each}
        </ul>
      </PartPanel>
    {/if}
  {/if}
{/if}
</div>

<style>
  .name {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .name h2 {
    margin: 0;
    min-width: 0;
    font-size: 1.25rem;
    overflow-wrap: anywhere;
  }
  .name button {
    flex: none;
  }
  .flat-head p {
    margin: 4px 0 0;
  }
  .plain {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 6px;
  }
  .link {
    display: block;
    padding: 12px 16px;
    min-height: 48px;
    box-sizing: border-box;
    overflow-wrap: anywhere;
  }
  .link:focus-visible {
    outline-offset: -3px;
  }
  .notes {
    margin: 0;
    white-space: pre-wrap;
  }
</style>
