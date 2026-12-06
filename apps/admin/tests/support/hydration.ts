import { expect, type Locator } from '@playwright/test';

/**
 * Waits until React has hydrated the element, so what a test types reaches the form state.
 *
 * Panel pages arrive as server-rendered HTML, which the browser shows (and lets you type into) before
 * React takes over. Text typed in that moment stays in the box but never reaches React, so a form looks
 * filled while its state is empty. WebKit hydrates slowly enough for a test to hit this; a person on a
 * slow device can too. React marks each element it has hydrated with a `__reactProps$…` key, which is
 * what this waits for.
 */
export async function waitForHydration(element: Locator): Promise<void> {
  await expect
    .poll(() =>
      element.evaluate((node) => Object.keys(node).some((key) => key.startsWith('__reactProps$'))),
    )
    .toBe(true);
}

/** How long one try of `clickUntil` waits for the click's effect. */
export const CLICK_EFFECT_TIMEOUT_MS = 2_000;

/** How long `clickUntil` keeps trying. */
const CLICK_RETRY_TIMEOUT_MS = 15_000;

/**
 * Clicks until the click has its effect, such as a dialog opening or a file chooser, and returns what
 * `effect` gave.
 *
 * Right after a page loads, Firefox now and then drops a click on an element whose React props are already
 * there (so `waitForHydration` passed): the button takes focus, but its handler never runs. A person would
 * click again; so does this. `effect` starts waiting before each click (so an event is not missed) and must
 * give up within `CLICK_EFFECT_TIMEOUT_MS`. Use it only for effects that come at once (a dialog opening, a
 * file chooser): one slower than that would be clicked twice.
 */
export async function clickUntil<Result>(
  element: Locator,
  effect: () => Promise<Result>,
): Promise<Result> {
  const deadline = Date.now() + CLICK_RETRY_TIMEOUT_MS;
  for (;;) {
    const waiting = effect();
    // When the click itself fails, the effect's failure is not the one to report.
    waiting.catch(() => undefined);
    try {
      await element.click({ timeout: CLICK_EFFECT_TIMEOUT_MS });
      return await waiting;
    } catch (error) {
      if (Date.now() > deadline) {
        throw error;
      }
    }
  }
}
