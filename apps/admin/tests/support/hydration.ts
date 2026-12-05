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
