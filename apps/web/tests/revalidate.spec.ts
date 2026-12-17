/**
 * P1-FE-07: `/internal/revalidate` and the tagged data cache. A page keeps showing cached settings after
 * they change, until the endpoint refreshes the `settings` tag.
 */
import { REVALIDATE_SECRET_HEADER } from '@zappyo/validation';
import { type APIRequestContext } from '@playwright/test';

import { readSiteName, revalidateSecret, storeSiteName } from './support/backend-state';
import { expect, test } from './support/csp-test';

/** The home page's heading is "{site name}: {tagline}". */
function startsWithName(name: string): RegExp {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escaped}:`);
}

function revalidate(
  request: APIRequestContext,
  body: unknown,
  secret: string | null = revalidateSecret(),
): ReturnType<APIRequestContext['post']> {
  return request.post('/internal/revalidate', {
    data: body,
    headers: secret === null ? {} : { [REVALIDATE_SECRET_HEADER]: secret },
  });
}

test.describe('the revalidation endpoint', () => {
  test('answers 401 without the secret or with a wrong one', async ({ request }) => {
    expect((await revalidate(request, { tags: ['settings'] }, null)).status()).toBe(401);
    expect((await revalidate(request, { tags: ['settings'] }, 'wrong-secret')).status()).toBe(401);
  });

  test('answers 400 for an unknown tag', async ({ request }) => {
    const response = await revalidate(request, { tags: ['everything'] });
    expect(response.status()).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { code: 'VALIDATION_ERROR', details: { unknownTags: ['everything'] } },
    });
  });

  test('is not reachable with GET', async ({ request }) => {
    expect((await request.get('/internal/revalidate')).status()).toBe(405);
  });
});

test.describe('cached settings', () => {
  // This test changes shared data, so it runs in one project only.
  test.skip(
    ({ browserName, isMobile }) => browserName !== 'chromium' || isMobile,
    'Desktop Chromium only.',
  );

  test('the page shows new settings right after the settings tag is refreshed, and not before', async ({
    page,
    request,
  }) => {
    const originalName = await readSiteName();
    const changedName = `Zappyo test ${Date.now()}`;
    const heading = page.getByRole('heading', { level: 1 });

    try {
      expect((await revalidate(request, { tags: ['settings'] })).status()).toBe(200);
      await page.goto('/');
      await expect(heading).toHaveText(startsWithName(originalName));

      await storeSiteName(changedName);
      await page.reload();
      await expect(heading).toHaveText(startsWithName(originalName));

      const response = await revalidate(request, { tags: ['settings'] });
      expect(response.status()).toBe(200);
      expect(await response.json()).toEqual({ refreshed: ['settings'] });

      await page.reload();
      await expect(heading).toHaveText(startsWithName(changedName));
    } finally {
      await storeSiteName(originalName);
      await revalidate(request, { tags: ['settings'] });
    }
  });
});
