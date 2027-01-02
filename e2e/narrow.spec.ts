import type { Page } from '@playwright/test';
import { atRest, device, expect, go, open, openArea, showPart, smallTargets, taskPart, test } from './fixtures';

// The narrowest phone (320 px) in German, whose words are the longest: every view stays inside the screen, every target
// fits a finger, no word of the page is cut or broken in two, and a "·" between two facts has room on both sides.

test.use({ viewport: { width: 320, height: 700 }, locale: 'de-DE' });

/** What is wrong with the words and the width of the view that is shown. */
async function faults(page: Page): Promise<string[]> {
  await atRest(page);
  return page.evaluate(() => {
    const out: string[] = [];
    const wide = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    if (wide > 0) out.push(`the page scrolls sideways by ${wide}`);
    const title = document.querySelector('header h1')!;
    if (title.scrollWidth > title.clientWidth) out.push(`title cut: ${title.textContent}`);
    // Words of the page; text of the vault (`.untrusted`) may break anywhere, on purpose.
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement!;
      if (!el.checkVisibility() || el.closest('.untrusted, .visually-hidden, svg, option, textarea')) continue;
      const text = node.textContent ?? '';
      for (const word of text.matchAll(/\p{L}+/gu)) {
        const range = document.createRange();
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
        if (lines.size > 1) out.push(`word broken: ${word[0]}`);
      }
    }
    // The chosen value of a select is cut without a sign when the field is too narrow.
    const pen = document.createElement('canvas').getContext('2d')!;
    for (const select of document.querySelectorAll('select')) {
      if (!select.checkVisibility()) continue;
      const style = getComputedStyle(select);
      const chosen = select.selectedOptions[0]?.text ?? '';
      pen.font = style.font;
      const arrow = 20;
      const room = select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - arrow;
      if (pen.measureText(chosen).width > room) out.push(`choice cut: ${chosen}`);
    }
    for (const line of (document.querySelector('main')?.innerText ?? '').split('\n')) if (/\S·|·\S/.test(line.trim())) out.push(`no space at "·": ${line}`);
    const plural = (document.querySelector('main')?.innerText ?? '').match(/(?<![\d.,:])1 (Tasks|Anhänge)\b/);
    if (plural) out.push(`plural of one: ${plural[0]}`);
    return out;
  });
}

const found: Record<string, string[]> = {};

async function look(page: Page, name: string, marker: string): Promise<void> {
  await expect(page.locator(marker).first()).toBeVisible();
  const list = [...(await faults(page)), ...(await smallTargets(page))];
  if (list.length > 0) found[name] = [...new Set(list)];
}

test('every view fits the narrowest phone in German', async ({ page }) => {
  await open(page, '/', 'start');
  await look(page, 'home', '[data-testid="today-tiles"]');
  await page.getByTestId('menu').click();
  await look(page, 'menu', '[data-testid="menu-drawer"]');
  await page.keyboard.press('Escape');

  await go(page, 'list');
  await page.getByTestId('list-filter-toggle').click();
  await look(page, 'list', '[data-testid="task-list"]');
  await page.locator('[data-id="garden/water-the-plants"]').click();
  await look(page, 'task', '[data-testid="task-title"]');
  for (const part of ['remind', 'files', 'code', 'sheets'] as const) {
    await taskPart(page, part);
    await look(page, `task-${part}`, '[data-testid="task-title"]');
  }
  await go(page, 'workorder');
  await look(page, 'workorder', '[data-testid="order-list"]');
  await go(page, 'taskcalendar');
  await look(page, 'taskcalendar', '[data-testid="cal-today"]');
  await go(page, 'decide');
  await look(page, 'decisions', '[data-testid="decisions-left"]');
  await page.locator('.fab').click();
  await look(page, 'capture', 'textarea');
  await go(page, 'checklists');
  await look(page, 'lists', '[data-list]');
  await page.locator('[data-list="_list-einkauf"]').click();
  await look(page, 'checklist', '[data-testid="list-add"]');

  await openArea(page, 'learn');
  await look(page, 'learn', '[data-testid="learn-steps"]');
  await showPart(page, 'learn', 'figures');
  await look(page, 'learn-figures', '[data-testid="learn-live"]');
  await showPart(page, 'learn', 'questions');
  await page.getByTestId('learn-questions-open').click();
  await look(page, 'questions', '[data-testid="questions-start"]');
  await page.getByTestId('questions-start').click();
  await page.getByTestId('question-compare').click();
  await look(page, 'question-card', '[data-testid="question-known"]');
  await go(page, 'paths');
  await look(page, 'paths', '[data-testid="paths"]');
  await page.getByTestId('paths').getByRole('button', { name: /Rust lernen/ }).click();
  await look(page, 'path', '[data-testid="path-title"]');
  await go(page, 'map');
  await look(page, 'map', '[data-boxitem]');
  await showPart(page, 'pathmap', 'list');
  await look(page, 'map-list', '[data-boxitem], main li');
  await go(page, 'read');
  await page.getByTestId('reports-filter').click();
  await look(page, 'reports', '[data-testid="reports-kind"]');
  await page.getByTestId('reports').locator('[data-report]').first().click();
  await look(page, 'report', '[data-testid="report-title"]');

  await openArea(page, 'office');
  await look(page, 'day', '[data-testid="meeting-day"]');
  await showPart(page, 'meetday', 'grid');
  await look(page, 'day-grid', '[data-testid="meetday-grid"]');
  await go(page, 'meetings');
  await look(page, 'meetings', '[data-meeting]');
  await page.locator('[data-meeting="garden/zaun-besprechen"]').click();
  await look(page, 'meeting', '[data-testid="meeting-back"]');
  await showPart(page, 'meeting', 'people');
  await look(page, 'meeting-people', '[data-testid="participants"]');
  await go(page, 'clock');
  await look(page, 'worktime', '[data-testid="worktime-now"]');
  await go(page, 'contacts');
  await look(page, 'contacts', '[data-testid="contacts"]');
  await page.locator('[data-contact="garden/anna-berger"]').click();
  await look(page, 'contact', '[data-testid="contact-name"]');
  await page.getByTestId('contact-edit').click();
  await look(page, 'contactform', '[data-testid="contact-save"]');

  await device(page);
  await look(page, 'device', '[data-device="push"]');
  for (const one of ['push', 'update', 'linked', 'mirror', 'export', 'local'] as const) {
    await device(page, one);
    await look(page, `device-${one}`, '[data-testid="device-back"]');
  }
  await page.locator('footer .waiting').click();
  await look(page, 'queue', 'main .flat');
  await page.goto('/?milestone=garden%2Frelease-1');
  await look(page, 'milestone', '[data-testid="milestone-title"]');

  expect(found).toEqual({});
});

test.describe('in English', () => {
  test.use({ locale: 'en-US' });

  // "the most important" is longer than its German counterpart.
  test('the choices of the working order show their words', async ({ page }) => {
    await open(page);
    await go(page, 'workorder');
    await expect(page.getByTestId('order-list')).toBeVisible();
    expect(await faults(page)).toEqual([]);
  });
});
