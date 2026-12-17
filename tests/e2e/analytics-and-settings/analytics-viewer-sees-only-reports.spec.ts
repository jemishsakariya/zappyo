/**
 * P7-PL-03: an admin whose only permission is `analytics.view` opens every analytics report and nothing
 * else. A Super Admin makes the role through the API (as the Roles screen does) in a browser context of
 * their own; a new admin holds it alone. Each report opens with its numbers; every other screen sends the
 * admin to the no-access page, and the API refuses their reads and writes elsewhere. The role is removed
 * afterwards. The full role matrix of the seeded roles stays in the admin panel's own tests
 * (`apps/admin/tests/role-matrix.spec.ts`).
 */
import { expect, test, type Page } from '@playwright/test';
import { requiredEnv } from '@admin-tests/test-env';
import pg from 'pg';
import { z } from 'zod';

import { ADMIN_TEST_ORIGIN, createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { utcToday } from '../fixtures/analytics';
import { adminHeaders, uniqueSuffix } from '../fixtures/public-site';

/** Every report, by its address and its heading. */
const REPORTS = [
  { path: '/analytics', heading: 'Analytics' },
  { path: '/analytics/games', heading: 'Games' },
  { path: '/analytics/errors', heading: 'Load errors' },
  { path: '/analytics/categories', heading: 'Categories' },
  { path: '/analytics/search', heading: 'Search' },
  { path: '/analytics/devices', heading: 'Devices' },
  { path: '/analytics/traffic-sources', heading: 'Traffic sources' },
];

/** Screens that need another permission. */
const OTHER_SCREENS = [
  '/games',
  '/categories',
  '/ads',
  '/submissions',
  '/system/settings/general',
  '/system/audit-log',
  '/system/roles',
];

const CreatedRoleSchema = z.object({ data: z.object({ id: z.string(), key: z.string() }) });

/** Takes the role from whoever holds it, so it can be deleted (a held role cannot be). */
async function releaseRole(roleId: string): Promise<void> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    await client.query('delete from admin_user_roles where role_id = $1', [roleId]);
  } finally {
    await client.end();
  }
}

/** The report has its numbers: its heading, nothing loading and no error. */
async function expectReport(page: Page, heading: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Try again/ })).toHaveCount(0);
}

test('an admin with only analytics.view opens every report and nothing else', async ({
  browser,
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const managerContext = await browser.newContext({ baseURL: ADMIN_TEST_ORIGIN });
  let roleId: string | null = null;
  try {
    await signInThroughApi(managerContext, await createTestAdmin());
    const manager = await managerContext.newPage();
    const created = await manager.request.post('/api/v1/admin/roles', {
      headers: await adminHeaders(manager),
      data: { name: `Analytics only ${uniqueSuffix()}`, permissions: ['analytics.view'] },
    });
    expect(created.status(), await created.text()).toBe(201);
    const role = CreatedRoleSchema.parse(await created.json()).data;
    roleId = role.id;

    await signInThroughApi(context, await createTestAdmin({ roles: [role.key] }));
    for (const report of REPORTS) {
      await page.goto(report.path);
      // The report may write its date range into the address.
      await expect(page, report.path).toHaveURL(new RegExp(`${report.path}(\\?.*)?$`));
      await expectReport(page, report.heading);
    }

    for (const path of OTHER_SCREENS) {
      await page.goto(path);
      await expect(page, path).toHaveURL('/no-access');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'You do not have access to this page',
      );
    }

    // The API agrees: the reports answer, other reads and every write are refused.
    const today = utcToday();
    const reportAnswer = await page.request.get(
      `/api/v1/admin/analytics/overview?from=${today}&to=${today}`,
    );
    expect(reportAnswer.status()).toBe(200);
    for (const path of [
      '/api/v1/admin/games',
      '/api/v1/admin/dashboard',
      '/api/v1/admin/audit-logs',
    ]) {
      expect((await page.request.get(path)).status(), path).toBe(403);
    }
    const write = await page.request.put('/api/v1/admin/settings/analytics', {
      headers: await adminHeaders(page),
      data: { values: { minimumVisitors: 1 }, updatedAt: null },
    });
    expect(write.status(), await write.text()).toBe(403);
  } finally {
    if (roleId !== null) {
      await releaseRole(roleId);
      const manager = managerContext.pages()[0];
      if (manager !== undefined) {
        const deleted = await manager.request.delete(`/api/v1/admin/roles/${roleId}`, {
          headers: await adminHeaders(manager),
        });
        expect(deleted.status(), await deleted.text()).toBe(204);
      }
    }
    await managerContext.close();
  }
});
