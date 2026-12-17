/**
 * The accessibility scan (P1-AD-21, completed by P8-AD-03): axe at WCAG 2.1 AA (axe's default rules, which
 * also hold its best practices) on every screen of `PANEL_ROUTES`, the table the role matrix, the security
 * review and the outage check share, so a new screen is scanned as soon as it has its row, and on the
 * sign-in screens, in both themes, with data loaded: a Super Admin, the demo catalogue and, for the routes
 * that name one, a game with a ready build, a category, a collection, a CMS page, a blog post and a
 * submission seeded for this file (kyp/adminpanel/testing.md section 5). The feature specs also scan their
 * own dialogs and drawers.
 */
import type { Page } from '@playwright/test';

import { resetSignInLimits } from './support/admin-accounts';
import {
  axeViolations,
  expect,
  setTheme,
  test,
  THEMES,
  waitForSettledPage,
} from './support/fixtures';
import { PANEL_ROUTES } from './support/panel-routes';
import {
  deleteSeededItems,
  seedItems,
  withSeededIds,
  type SeededItems,
} from './support/seeded-items';

/** Checks the page in each theme. */
async function expectNoViolations(page: Page): Promise<void> {
  await waitForSettledPage(page);
  for (const theme of THEMES) {
    await setTheme(page, theme);
    await waitForSettledPage(page);
    expect(await axeViolations(page), `${page.url()} in the ${theme} theme`).toEqual([]);
  }
}

/** Routes that are not in `PANEL_ROUTES` but are still screens: the not-found page. */
const EXTRA_SCREENS = ['/a-page-that-does-not-exist'];

const SIGNED_OUT_SCREENS = [
  '/login',
  '/forgot-password',
  `/reset-password?token=${'x'.repeat(32)}`,
];

/** A role id for `:role`: the first row of the roles table. */
async function firstRoleId(page: Page): Promise<string> {
  await page.goto('/system/roles');
  const href = await page.getByRole('table').getByRole('link').first().getAttribute('href');
  return (href ?? '').split('/').pop() ?? '';
}

let seeded: SeededItems;

test.beforeAll(async () => {
  seeded = await seedItems('Axe');
});

test.afterAll(async () => {
  await deleteSeededItems(seeded);
});

/**
 * Every route of the table but the building-blocks gallery, which exists only in development and the
 * tests, shows loading skeletons on purpose and is scanned in both themes by `gallery.spec.ts`.
 */
const SCREENS = [
  ...PANEL_ROUTES.filter((row) => row.developmentOnly !== true).map((row) => row.route),
  ...EXTRA_SCREENS,
];

for (const screen of SCREENS) {
  test(`axe: ${screen}`, async ({ page, signInAs }) => {
    const admin = await signInAs();
    let route = withSeededIds(screen.replace(':me', admin.id), seeded);
    if (route.includes(':role')) {
      route = route.replace(':role', await firstRoleId(page));
    }
    await page.goto(route);
    await expectNoViolations(page);
  });
}

for (const screen of SIGNED_OUT_SCREENS) {
  test(`axe, signed out: ${screen}`, async ({ page }) => {
    await page.goto(screen);
    await expectNoViolations(page);
  });
}

test('axe, signed out: /login/two-factor', async ({ page, signInAs, context }) => {
  // The admin is made through the fixture, then the browser signs in with the form to reach the code step.
  const admin = await signInAs({ twoFactor: true });
  await context.clearCookies();
  await resetSignInLimits();
  await page.goto('/login');
  await page.getByLabel('Email').fill(admin.email);
  await page.getByLabel('Password').fill(admin.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('/login/two-factor');
  await expectNoViolations(page);
});
