/**
 * Finding a link that still works. Other specs make and remove their own games, posts and categories while
 * a spec runs, and a cached list can still link to one that is gone.
 */
import type { Page } from '@playwright/test';

/** The first link on the page whose address matches and still answers 200, as a path; `null` when none does. */
export async function firstWorkingLinkPath(page: Page, pattern: RegExp): Promise<string | null> {
  const hrefs = await page
    .locator('a[href]')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
  for (const href of hrefs.filter((candidate) => pattern.test(candidate))) {
    const response = await page.request.get(href);
    if (response.status() === 200) {
      return href;
    }
  }
  return null;
}
