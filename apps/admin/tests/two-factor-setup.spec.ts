/**
 * P1-AD-07: two-factor enrolment against the real API. A new admin scans (here: reads the key), confirms
 * with a code, sees the recovery codes once and cannot continue until the box is ticked; the new secret
 * then works for the next sign-in.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import {
  createTestAdmin,
  resetSignInLimits,
  totpCode,
  upcomingTotpCode,
  type TestAdmin,
} from './support/admin-accounts';
import { watchForViolations } from './support/csp-watch';

/** Signs in with the password; a new admin is sent to the setup wizard. */
async function signInToSetup(page: Page, admin: TestAdmin): Promise<void> {
  await page.goto('/login?next=%2Faccount');
  await page.getByLabel('Email').fill(admin.email);
  await page.getByLabel('Password').fill(admin.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('/two-factor/setup?next=%2Faccount');
}

/** The key as the wizard shows it, without the spaces between the groups. */
async function readSecret(page: Page): Promise<string> {
  const grouped = await page.locator('code').textContent();
  return (grouped ?? '').replace(/\s/g, '');
}

test.beforeEach(async () => {
  await resetSignInLimits();
});

test('a new admin enrols, saves the codes and continues; the secret works at the next sign-in', async ({
  page,
}) => {
  const violations = await watchForViolations(page);
  const admin = await createTestAdmin({ enrolTwoFactor: false });
  await signInToSetup(page, admin);

  await expect(
    page.getByRole('img', { name: 'QR code to scan with your authenticator app' }),
  ).toBeVisible();
  const secret = await readSecret(page);
  expect(secret).toMatch(/^[A-Z2-7]{16,}$/);
  await page.getByRole('button', { name: 'Next' }).click();

  // A wrong code keeps the admin on step 2.
  await page.getByLabel('Six-digit code').pressSequentially('000000');
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'That code is not correct. Check the time on your phone and try again.',
  );
  await expect(page.getByText('Step 2 of 3')).toBeVisible();

  await page.getByLabel('Six-digit code').pressSequentially(totpCode(secret));
  await expect(page.getByRole('heading', { name: 'Save your recovery codes' })).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem'),
  ).toHaveCount(10);
  const continueButton = page.getByRole('button', { name: 'Continue' });
  await expect(continueButton).toBeDisabled();
  await page.getByRole('checkbox', { name: 'I have saved these codes' }).check();
  await continueButton.click();
  await expect(page).toHaveURL('/account');
  // The QR code is a data: image: allowed by the policy, like everything else on the wizard.
  expect(await violations()).toEqual([]);

  // The confirmed secret is the admin's two-factor from now on.
  await page.context().clearCookies();
  await resetSignInLimits();
  await page.goto('/login');
  await page.getByLabel('Email').fill(admin.email);
  await page.getByLabel('Password').fill(admin.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('/login/two-factor');
  await page.getByLabel('Six-digit code').pressSequentially(upcomingTotpCode(secret));
  await expect(page).toHaveURL('/');
});

test('the Download button saves the recovery codes as a text file', async ({ page }) => {
  const admin = await createTestAdmin({ enrolTwoFactor: false });
  await signInToSetup(page, admin);
  await expect(page.locator('code')).not.toBeEmpty();
  const secret = await readSecret(page);
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('Six-digit code').pressSequentially(totpCode(secret));
  const firstCode = await page
    .getByRole('list', { name: 'Recovery codes' })
    .getByRole('listitem')
    .first()
    .textContent();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('zappyo-admin-recovery-codes.txt');
  const stream = await download.createReadStream();
  let text = '';
  for await (const chunk of stream) {
    text += String(chunk);
  }
  expect(text).toContain(`\n${firstCode ?? 'missing'}\n`);
});

test('the setup wizard has no accessibility violations in either theme', async ({ page }) => {
  const admin = await createTestAdmin({ enrolTwoFactor: false });
  await signInToSetup(page, admin);
  for (const theme of ['dark', 'light']) {
    await page.evaluate((name) => {
      document.documentElement.dataset.theme = name;
    }, theme);
    await expect(page.locator('code')).not.toBeEmpty();
    // Next.js streams the <title> of a page behind an async layout: wait for it before axe looks.
    await expect(page).toHaveTitle(/Set up two-factor/);
    // Colours fade to the new theme: let them finish, or axe measures a colour half-way.
    await page.waitForFunction(() => document.getAnimations().length === 0);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  }
});
