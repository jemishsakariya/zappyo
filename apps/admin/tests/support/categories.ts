/**
 * Categories in browser tests: creating them through the API as the signed-in admin, and deleting them
 * again after the test. The tests share one database, which allows at most 500 categories, so every
 * category a test makes is removed when the test ends (`test.afterEach(deleteTestCategories)`).
 */
import { expect, type Page } from '@playwright/test';
import { z } from 'zod';

import { ADMIN_TEST_ORIGIN } from './test-servers';

const SessionSchema = z.object({ data: z.object({ csrfToken: z.string() }) });
const CreatedSchema = z.object({ data: z.object({ id: z.string(), slug: z.string() }) });

/** The ids of the categories each page's test made, to delete when the test ends. */
const madeBy = new WeakMap<Page, Set<string>>();

/** The signed-in admin's CSRF token, which every change through the API sends. */
export async function csrfToken(page: Page): Promise<string> {
  return SessionSchema.parse(await (await page.request.get('/api/v1/admin/auth/session')).json())
    .data.csrfToken;
}

/** Remembers a category the test made another way (through the form), so it is deleted after the test. */
export function trackTestCategory(page: Page, categoryId: string): void {
  const ids = madeBy.get(page) ?? new Set<string>();
  ids.add(categoryId);
  madeBy.set(page, ids);
}

/** Creates a category through the API and remembers it, so it is deleted after the test. */
export async function createTestCategory(
  page: Page,
  body: { name: string } & Record<string, unknown>,
): Promise<{ id: string; slug: string }> {
  const response = await page.request.post('/api/v1/admin/categories', {
    headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
    data: body,
  });
  expect(response.status()).toBe(201);
  const created = CreatedSchema.parse(await response.json()).data;
  trackTestCategory(page, created.id);
  return created;
}

/**
 * Deletes the categories the test made. A category with subcategories cannot be deleted, and a test may
 * have moved its categories under each other, so each round deletes what it can and the next round tries
 * the rest. A category already gone (404) counts as deleted.
 */
export async function deleteTestCategories({ page }: { page: Page }): Promise<void> {
  const remaining = madeBy.get(page);
  if (remaining === undefined || remaining.size === 0) {
    return;
  }
  const headers = { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) };
  for (let round = 0; round < 4 && remaining.size > 0; round += 1) {
    for (const id of [...remaining]) {
      const response = await page.request.delete(
        `/api/v1/admin/categories/${encodeURIComponent(id)}`,
        { headers },
      );
      if (response.status() === 204 || response.status() === 404) {
        remaining.delete(id);
      }
    }
  }
  expect([...remaining], 'categories the test could not delete').toEqual([]);
}
