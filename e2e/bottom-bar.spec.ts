import { expect, test } from './fixtures';

for (const [locale, width] of ['de-DE', 'en-US'].flatMap((l) => [320, 360, 390].map((w) => [l, w] as const))) {
  test(`at ${width} px no word of the bottom bar runs over its button (${locale})`, async ({ browser }) => {
    const context = await browser.newContext({ locale, viewport: { width, height: 700 } });
    const page = await context.newPage();
    await page.goto('/');
    const bar = page.locator('nav.bottom');
    await expect(bar.getByRole('button')).toHaveCount(5);
    const buttons = await bar.getByRole('button').evaluateAll((all) =>
      all.map((button) => {
        const box = button.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(button);
        const words = range.getBoundingClientRect();
        return { label: button.textContent?.trim(), left: words.left - box.left, right: box.right - words.right, width: box.width, height: box.height, edge: box.right };
      }),
    );
    for (const button of buttons) {
      expect(Math.min(button.left, button.right), `${button.label}: the word stays inside`).toBeGreaterThanOrEqual(1);
      expect(Math.min(button.width, button.height), `${button.label}: a finger hits it`).toBeGreaterThanOrEqual(44);
      expect(button.edge, `${button.label}: on the screen`).toBeLessThanOrEqual(width - 4);
    }
    if (process.env['TM_SHOTS']) await page.screenshot({ path: `${process.env['TM_SHOTS']}/bar-${locale.slice(0, 2)}-${width}.png` });
    await context.close();
  });
}
