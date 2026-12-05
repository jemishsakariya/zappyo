/**
 * Playwright fixtures for the admin tests (kyp/adminpanel/testing.md section 2). `signInAs` makes a test
 * admin with the given built-in roles and signs the browser in through the real API; with
 * `twoFactor: true` the admin has two-factor on and the sign-in types a code made from its secret, as an
 * authenticator app would.
 */
import { expect, test as base, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

import {
  createTestAdmin,
  resetSignInLimits,
  signInThroughApi,
  type TestAdmin,
  type TestAdminOptions,
} from './admin-accounts';

export type AdminFixtures = {
  /** A new admin, signed in in this test's browser. */
  signInAs: (options?: TestAdminOptions) => Promise<TestAdmin>;
};

export const test = base.extend<AdminFixtures>({
  // Playwright's own name for this argument is `use`; it is not a React hook.
  signInAs: async ({ context }, provide) => {
    await resetSignInLimits();
    await provide(async (options = {}) => {
      const admin = await createTestAdmin(options);
      await signInThroughApi(context, admin);
      return admin;
    });
  },
});

export { expect };

export const THEMES = ['dark', 'light'] as const;

/** Waits until the page has loaded its data: no skeletons left and no colour fade running. */
export async function waitForSettledPage(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // Most screens go quiet once their data is in. A few keep asking (the two-factor step checks its
  // session), so a quiet network is waited for only a short while.
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => undefined);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => !(animation instanceof CSSTransition)),
  );
}

/** Switches the theme the way the toggle does, on the page as it is. */
export async function setTheme(page: Page, theme: (typeof THEMES)[number]): Promise<void> {
  await page.evaluate((value) => {
    document.documentElement.dataset.theme = value;
  }, theme);
}

/** Axe's findings on the page, as "rule: help" lines; an empty list passes. */
export async function axeViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations.map(
    (violation) =>
      `${violation.id}: ${violation.help} (${violation.nodes.map((node) => node.target.join(' ')).join(', ')})`,
  );
}
