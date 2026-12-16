/**
 * P1-AD-21: axe on every Phase 1 screen, and the Phase 3 screens (P3-AD-09), in both themes (kyp/adminpanel/testing.md section 5), with its
 * data loaded. The feature specs also scan their own screens and dialogs; this file makes sure no screen is
 * missed. A new screen adds a row.
 */
import type { Page } from '@playwright/test';

import { resetSignInLimits, type TestAdmin } from './support/admin-accounts';
import {
  axeViolations,
  expect,
  setTheme,
  test,
  THEMES,
  waitForSettledPage,
} from './support/fixtures';

/** Checks the page in each theme. */
async function expectNoViolations(page: Page): Promise<void> {
  await waitForSettledPage(page);
  for (const theme of THEMES) {
    await setTheme(page, theme);
    await waitForSettledPage(page);
    expect(await axeViolations(page), `${page.url()} in the ${theme} theme`).toEqual([]);
  }
}

/** Screens of a signed-in Super Admin. `:me` is their own account, `:role` the first role. */
const PANEL_SCREENS = [
  '/',
  '/account',
  '/account/two-factor',
  '/no-access',
  '/system/admin-users',
  '/system/admin-users/new',
  '/system/admin-users/:me',
  '/system/roles',
  '/system/roles/new',
  '/system/roles/:role',
  // Phase 3 (P3-AD-09): the screens that decide what the public site shows.
  '/homepage',
  '/collections',
  '/collections/new',
  '/system/settings/players',
  '/a-page-that-does-not-exist',
];

const SIGNED_OUT_SCREENS = [
  '/login',
  '/forgot-password',
  `/reset-password?token=${'x'.repeat(32)}`,
];

async function firstRoleId(page: Page): Promise<string> {
  await page.goto('/system/roles');
  const href = await page.getByRole('table').getByRole('link').first().getAttribute('href');
  return (href ?? '').split('/').pop() ?? '';
}

function fill(route: string, admin: TestAdmin, roleId: string): string {
  return route.replace(':me', admin.id).replace(':role', roleId);
}

for (const screen of PANEL_SCREENS) {
  test(`axe: ${screen}`, async ({ page, signInAs }) => {
    const admin = await signInAs();
    const roleId = screen.includes(':role') ? await firstRoleId(page) : '';
    await page.goto(fill(screen, admin, roleId));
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
