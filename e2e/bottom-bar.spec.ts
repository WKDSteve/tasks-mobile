import { expect, openArea, test } from './fixtures';

for (const [locale, width] of ['de-DE', 'en-US'].flatMap((l) => [320, 360, 390].map((w) => [l, w] as const))) {
  test(`at ${width} px no word of a bottom bar runs over its button or is cut (${locale})`, async ({ browser }) => {
    const context = await browser.newContext({ locale, viewport: { width, height: 700 } });
    const page = await context.newPage();
    await page.goto('/');
    const bar = page.locator('nav.bottom');
    for (const area of ['tasks', 'office', 'learn'] as const) {
      if (area !== 'tasks') await openArea(page, area);
      await expect(bar.getByRole('button')).toHaveCount(5);
      const buttons = await bar.getByRole('button').evaluateAll((all) =>
        all.map((button) => {
          const box = button.getBoundingClientRect();
          const name = button.querySelector<HTMLElement>('.name')!;
          const range = document.createRange();
          range.selectNodeContents(name);
          const words = range.getBoundingClientRect();
          return {
            label: name.textContent?.trim(),
            left: words.left - box.left,
            right: box.right - words.right,
            cut: name.scrollWidth - name.clientWidth,
            width: box.width,
            height: box.height,
            edge: box.right,
          };
        }),
      );
      for (const button of buttons) {
        expect(Math.min(button.left, button.right), `${button.label}: the word stays inside`).toBeGreaterThanOrEqual(1);
        expect(button.cut, `${button.label}: the word is whole`).toBeLessThanOrEqual(0);
        expect(Math.min(button.width, button.height), `${button.label}: a finger hits it`).toBeGreaterThanOrEqual(44);
        expect(button.edge, `${button.label}: on the screen`).toBeLessThanOrEqual(width);
      }
      if (process.env['TM_SHOTS']) await page.screenshot({ path: `${process.env['TM_SHOTS']}/bar-${locale.slice(0, 2)}-${width}-${area}.png` });
    }
    await context.close();
  });
}
