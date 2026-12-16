/**
 * Checks for the developer pages opened from an email link with a token (decision 0028 section 8).
 */
import { expect, type Page } from '@playwright/test';

/**
 * The token left the address, and no attribute (a link, a form, an image) and no text of the page holds
 * it. Next.js's inline router data still names the address the page was requested with: it never
 * leaves the page, and the page sends no referrer.
 */
export async function expectTokenGone(page: Page, path: string, token: string): Promise<void> {
  await expect(page).toHaveURL((url) => url.pathname === path && url.search === '');
  const exposed = await page.evaluate((secret) => {
    const found: string[] = [];
    for (const element of document.querySelectorAll('*')) {
      for (const attribute of element.attributes) {
        if (attribute.value.includes(secret)) {
          found.push(`${element.tagName.toLowerCase()}[${attribute.name}]`);
        }
      }
    }
    if (document.body.innerText.includes(secret)) {
      found.push('text');
    }
    return found;
  }, token);
  expect(exposed).toEqual([]);
}
