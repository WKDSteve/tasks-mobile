import { test as base, expect, type Page } from '@playwright/test';

// Every test fails when the page wrote an error to the console or threw (MTST-06): a refused CSP, a Trusted Types
// violation and a failed request all show up there first.
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') problems.push(`${message.type()}: ${message.text()}`);
    });
    page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
    await use(page);
    expect(problems, 'console of the page').toEqual([]);
  },
});

export { expect };

/**
 * The page, started and connected to the synthetic vault, on the list (`screen: 'list'`, the default) or where it
 * starts by itself ("Today", `screen: 'start'`).
 */
export async function open(page: Page, path = '/', screen: 'list' | 'start' = 'list'): Promise<void> {
  await page.goto(path);
  await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
  if (screen === 'list') await go(page, 'list');
}

/** Control the synthetic hub of the page (only in the fake build). */
export async function fakeHub(
  page: Page,
  change: { offline?: boolean; loseNextAnswer?: boolean; loseNextUploadAnswer?: boolean; touch?: string; holdTasks?: boolean; releaseTasks?: boolean; deviceLevel?: string | null; runEnd?: Record<string, unknown>; statusOnlyHub?: boolean; requiresCut?: boolean; milestoneRoute?: boolean; finishedRoute?: boolean; reportRoute?: boolean; mediaRoute?: boolean; mediaHeld?: boolean; reportFails?: boolean; orderRoute?: boolean; orderFails?: boolean; forgetSessionOnFinished?: boolean; finishedPartial?: boolean; busyOnFinished?: number; testingProblem?: string | null; pathNeedsResult?: boolean; decisionOther?: boolean; linkedFiles?: boolean; linkedHeld?: boolean; questionRoute?: boolean; questionEngine?: boolean; questionsFail?: boolean; dropNextAnswer?: boolean; questionLimit?: number },
): Promise<void> {
  await page.evaluate((c) => {
    const hub = (
      window as unknown as {
        __fakeHub: { offline: boolean; loseNextAnswer: boolean; loseNextUploadAnswer: boolean; holdTasks: boolean; deviceLevel: string | null; runEnd: Record<string, unknown>; statusOnlyHub: boolean; requiresCut: boolean; milestoneRoute: boolean; finishedRoute: boolean; reportRoute: boolean; mediaRoute: boolean; mediaHeld: boolean; reportFails: boolean; orderRoute: boolean; orderFails: boolean; forgetSessionOnFinished: boolean; finishedPartial: boolean; busyOnFinished: number; testingProblem: string | null; pathNeedsResult: boolean; decisionOther: boolean; linkedFiles: boolean; linkedHeld: boolean; questionRoute: boolean; questionEngine: boolean; questionsFail: boolean; dropNextAnswer: boolean; questionLimit: number; ownAnswers: string[]; touch(id: string): void; releaseTasks(): void };
      }
    ).__fakeHub;
    if (c.offline !== undefined) hub.offline = c.offline;
    if (c.loseNextAnswer !== undefined) hub.loseNextAnswer = c.loseNextAnswer;
    if (c.loseNextUploadAnswer !== undefined) hub.loseNextUploadAnswer = c.loseNextUploadAnswer;
    if (c.touch !== undefined) hub.touch(c.touch);
    if (c.holdTasks !== undefined) hub.holdTasks = c.holdTasks;
    if (c.releaseTasks) hub.releaseTasks();
    if (c.deviceLevel !== undefined) hub.deviceLevel = c.deviceLevel;
    if (c.runEnd !== undefined) hub.runEnd = c.runEnd;
    if (c.statusOnlyHub !== undefined) hub.statusOnlyHub = c.statusOnlyHub;
    if (c.requiresCut !== undefined) hub.requiresCut = c.requiresCut;
    if (c.milestoneRoute !== undefined) hub.milestoneRoute = c.milestoneRoute;
    if (c.finishedRoute !== undefined) hub.finishedRoute = c.finishedRoute;
    if (c.reportRoute !== undefined) hub.reportRoute = c.reportRoute;
    if (c.mediaRoute !== undefined) hub.mediaRoute = c.mediaRoute;
    if (c.mediaHeld !== undefined) hub.mediaHeld = c.mediaHeld;
    if (c.reportFails !== undefined) hub.reportFails = c.reportFails;
    if (c.orderRoute !== undefined) hub.orderRoute = c.orderRoute;
    if (c.orderFails !== undefined) hub.orderFails = c.orderFails;
    if (c.forgetSessionOnFinished !== undefined) hub.forgetSessionOnFinished = c.forgetSessionOnFinished;
    if (c.finishedPartial !== undefined) hub.finishedPartial = c.finishedPartial;
    if (c.busyOnFinished !== undefined) hub.busyOnFinished = c.busyOnFinished;
    if (c.testingProblem !== undefined) hub.testingProblem = c.testingProblem;
    if (c.pathNeedsResult !== undefined) hub.pathNeedsResult = c.pathNeedsResult;
    if (c.decisionOther !== undefined) hub.decisionOther = c.decisionOther;
    if (c.linkedFiles !== undefined) hub.linkedFiles = c.linkedFiles;
    if (c.linkedHeld !== undefined) hub.linkedHeld = c.linkedHeld;
    if (c.questionRoute !== undefined) hub.questionRoute = c.questionRoute;
    if (c.questionEngine !== undefined) hub.questionEngine = c.questionEngine;
    if (c.questionsFail !== undefined) hub.questionsFail = c.questionsFail;
    if (c.dropNextAnswer !== undefined) hub.dropNextAnswer = c.dropNextAnswer;
    if (c.questionLimit !== undefined) hub.questionLimit = c.questionLimit;
  }, change);
}

/**
 * Hold the microphone back: `getUserMedia` answers only when the test says so, and then refuses (as a phone does when
 * the person denies the permission) or gives the fake microphone of Chrome. Call before `open`; answer with
 * `refuseMicrophone` or `allowMicrophone`. The streams given out are in `__micStreams` (to see them let go).
 */
export async function holdMicrophone(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const md = navigator.mediaDevices;
    const original = md.getUserMedia.bind(md);
    const w = window as unknown as { __micRefuse: () => void; __micAllow: () => void; __micStreams: MediaStream[] };
    w.__micStreams = [];
    const answered = new Promise<boolean>((resolve) => {
      w.__micRefuse = () => resolve(false);
      w.__micAllow = () => resolve(true);
    });
    md.getUserMedia = async (c) => {
      if (!(await answered)) throw new DOMException('Permission denied', 'NotAllowedError');
      const stream = await original(c);
      w.__micStreams.push(stream);
      return stream;
    };
  });
}

/** The held microphone is allowed now. */
export async function allowMicrophone(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as { __micAllow: () => void }).__micAllow());
}

/** Whether the held microphone gave out a stream and all of them were let go again (their tracks ended). */
export async function microphoneReleased(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const streams = (window as unknown as { __micStreams: MediaStream[] }).__micStreams;
    return streams.length > 0 && streams.every((s) => s.getTracks().every((t) => t.readyState === 'ended'));
  });
}

/** The held microphone refuses now. */
export async function refuseMicrophone(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as { __micRefuse: () => void }).__micRefuse());
}

/**
 * The recorder hands out data on every stop, also right after its start (as a phone may, with the head of the file):
 * then a stop just after the microphone answered would make a note of 0 s. Call before `open`.
 */
export async function recorderGivesDataAtOnce(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const stop = MediaRecorder.prototype.stop;
    MediaRecorder.prototype.stop = function (this: MediaRecorder) {
      this.ondataavailable?.(new BlobEvent('dataavailable', { data: new Blob(['head'], { type: 'audio/webm' }) }));
      stop.call(this);
    };
  });
}

/**
 * The hub is back at the very moment "Send now" is pressed (the page shows what waits). A page without its hub asks
 * again by itself after 5 s, 15 s and 60 s and sends then: between "the hub is back" and a press of its own, the button
 * may be gone.
 */
export async function hubBackAndSend(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Send now' }).evaluate(async (button: HTMLButtonElement) => {
    while (button.disabled) await new Promise((next) => setTimeout(next, 10));
    (window as unknown as { __fakeHub: { offline: boolean } }).__fakeHub.offline = false;
    button.click();
  });
}

/** Whatever is moving in has arrived (src/look.css): for a test that measures a place or a colour. */
export async function atRest(page: Page): Promise<void> {
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
}

/** The smallest a control may be, in CSS pixels (MUI-02). */
const MIN_TARGET = 44;

/** The controls of the page smaller than that. A link inside a sentence is none of its own; a tick counts with its label. */
export async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate((min) => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('button, .grip, a[href], input:not([type="hidden"]), select, textarea, summary')) {
      const style = getComputedStyle(el);
      let box = el.getBoundingClientRect();
      // not on the screen: not drawn, or an input hidden behind the button that opens it
      if (box.width <= 1 || box.height <= 1 || style.visibility === 'hidden' || style.opacity === '0') continue;
      if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) box = el.closest('label')?.getBoundingClientRect() ?? box;
      if (el.tagName === 'A' && style.display === 'inline') {
        const rest = (el.parentElement?.textContent ?? '').replace(el.textContent ?? '', '').trim();
        if (rest !== '') continue;
      }
      // half a pixel of rounding is no smaller target
      if (box.width < min - 0.5 || box.height < min - 0.5) {
        const name = el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 30) ?? '';
        out.push(`${el.tagName.toLowerCase()}${el.className ? `.${String(el.className).split(' ')[0]}` : ''} "${name}" ${Math.round(box.width)}x${Math.round(box.height)}`);
      }
    }
    return out;
  }, MIN_TARGET);
}

/** Go to a place through the menu (`data-nav`): the group that holds it is opened first. */
export async function go(page: Page, nav: string): Promise<void> {
  await page.getByTestId('menu').click();
  const drawer = page.getByTestId('menu-drawer');
  const item = drawer.locator(`[data-nav="${nav}"]`);
  await expect(item).toHaveCount(1);
  if (!(await item.isVisible())) await drawer.locator('details').filter({ has: page.locator(`[data-nav="${nav}"]`) }).locator('summary').click();
  await item.click();
  await expect(drawer).toHaveCount(0);
}

/** Switch to an area: its first target. */
export async function openArea(page: Page, area: 'tasks' | 'office' | 'learn'): Promise<void> {
  await go(page, { tasks: 'today', office: 'day', learn: 'next' }[area]);
}

/** Shows a part of the task that is open (`data-part` of its tabs). */
export async function taskPart(page: Page, part: 'text' | 'questions' | 'remind' | 'files' | 'code' | 'sheets'): Promise<void> {
  const tab = page.locator(`#task-tab-${part}`);
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

/** Shows a part of a view that has tabs (`name` of its PartTabs). */
export async function showPart(page: Page, name: string, part: string): Promise<void> {
  const tab = page.locator(`#${name}-tab-${part}`);
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

/** Unfolds a point of the learning path that is open (one at a time). */
export async function unfold(page: Page, point: string): Promise<void> {
  const line = page.locator(`li[data-point="${point}"]`).getByTestId('point-line');
  if ((await line.getAttribute('aria-expanded')) !== 'true') await line.click();
  await expect(line).toHaveAttribute('aria-expanded', 'true');
}

/** Opens "Options and device" from the menu, and one of its pages (`data-device`). */
export async function device(page: Page, one?: 'push' | 'update' | 'linked' | 'mirror' | 'export' | 'local'): Promise<void> {
  // From another screen it shows its overview; on one of its pages "back" leads there.
  await go(page, 'device');
  const back = page.getByTestId('device-back');
  // The view is loaded on its own: wait for it before asking what it shows.
  await expect(page.getByTestId('device')).toBeVisible();
  if (await back.isVisible()) await back.click();
  await expect(page.getByTestId('versions')).toBeVisible();
  if (one) await page.locator(`[data-device="${one}"]`).click();
}
