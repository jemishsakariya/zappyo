/**
 * Helpers for screenshot tests. The sidebar's "Categories" group lists whatever categories exist, and other
 * tests create categories while screenshots are drawn, so screenshots hide that group. It keeps its space,
 * so nothing else on the page moves.
 */
import type { Page } from '@playwright/test';

export async function hideSidebarCategories(page: Page): Promise<void> {
  await page.locator('nav[aria-labelledby="sidebar-categories"]').evaluateAll((groups) => {
    for (const group of groups) {
      if (group instanceof HTMLElement) {
        group.style.visibility = 'hidden';
      }
    }
  });
}

/** The sticky header stays at the top of the page, so it does not cover the content in a screenshot. */
export async function unstickHeader(page: Page): Promise<void> {
  await page.getByRole('banner').evaluate((header) => {
    if (header instanceof HTMLElement) {
      header.style.position = 'static';
    }
  });
}
