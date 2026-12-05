import { expect, type Page } from '@playwright/test';

import { waitForHydration } from './hydration';

/**
 * Searches the admin users table for one email and waits until the table shows that account only, so the
 * next click does not land on a row the search is about to replace.
 */
export async function searchAdminUsers(page: Page, email: string): Promise<void> {
  const search = page.getByRole('searchbox', { name: 'Search by name or email' });
  await waitForHydration(search);
  await search.fill(email);
  await expect(page).toHaveURL(/[?&]q=/);
  // The header row and the one account.
  await expect(page.getByRole('main').getByRole('table').getByRole('row')).toHaveCount(2);
}
