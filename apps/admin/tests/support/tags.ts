/**
 * Tags in browser tests: creating them through the API as the signed-in admin, finding the ones a test
 * made in the panel, and deleting them after the test (`test.afterEach(deleteTestTags)`), so the shared
 * database does not fill up with test tags.
 */
import { expect, type Page } from '@playwright/test';
import { z } from 'zod';

import { csrfToken } from './categories';
import { ADMIN_TEST_ORIGIN } from './test-servers';

const TagSchema = z.object({ id: z.string(), slug: z.string(), name: z.string() });
const CreatedSchema = z.object({ data: TagSchema });
const ListSchema = z.object({ data: z.array(TagSchema) });

export type TestTag = z.infer<typeof TagSchema>;

/** The ids of the tags each page's test made, to delete when the test ends. */
const madeBy = new WeakMap<Page, Set<string>>();

function track(page: Page, tagId: string): void {
  const ids = madeBy.get(page) ?? new Set<string>();
  ids.add(tagId);
  madeBy.set(page, ids);
}

/** Creates a tag through the API and remembers it, so it is deleted after the test. */
export async function createTestTag(page: Page, name: string): Promise<TestTag> {
  const response = await page.request.post('/api/v1/admin/tags', {
    headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
    data: { name },
  });
  expect(response.status()).toBe(201);
  const created = CreatedSchema.parse(await response.json()).data;
  track(page, created.id);
  return created;
}

/**
 * Finds the one tag whose exact name is `name` (one the test made in the panel) and remembers it, so it is
 * deleted after the test. `null` when there is none.
 */
export async function findTestTag(page: Page, name: string): Promise<TestTag | null> {
  const response = await page.request.get('/api/v1/admin/tags', { params: { q: name } });
  expect(response.status()).toBe(200);
  const found = ListSchema.parse(await response.json()).data.find((tag) => tag.name === name);
  if (found === undefined) {
    return null;
  }
  track(page, found.id);
  return found;
}

/** Deletes the tags the test made. A tag already gone (merged or deleted by the test, 404) counts. */
export async function deleteTestTags({ page }: { page: Page }): Promise<void> {
  const ids = madeBy.get(page);
  if (ids === undefined || ids.size === 0) {
    return;
  }
  const headers = { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) };
  for (const id of [...ids]) {
    const response = await page.request.delete(`/api/v1/admin/tags/${encodeURIComponent(id)}`, {
      headers,
    });
    expect([204, 404], `deleting tag ${id}`).toContain(response.status());
    ids.delete(id);
  }
}
