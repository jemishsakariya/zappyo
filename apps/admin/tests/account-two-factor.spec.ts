/**
 * P1-AD-22: optional two-factor on My account, against the real API (decision 0019). Two-factor is off for
 * a new admin; they turn it on with the wizard (scan, confirm, save the recovery codes once), after which
 * sign-in asks for the code. Turning it off needs the password, after which the password alone signs in.
 */
import { expect, test, type Page } from '@playwright/test';

import {
  createTestAdmin,
  resetSignInLimits,
  signInThroughApi,
  totpCode,
  upcomingTotpCode,
  type TestAdmin,
} from './support/admin-accounts';
import { watchForViolations } from './support/csp-watch';
import { AxeBuilder } from './support/axe';

/** The key as the wizard shows it, without the spaces between the groups. */
async function readSecret(page: Page): Promise<string> {
  const key = page.getByRole('main').locator('code');
  await expect(key).not.toBeEmpty();
  return ((await key.textContent()) ?? '').replace(/\s/g, '');
}

/** Signs out in the browser and signs in again with the form. */
async function signInAgainWithForm(page: Page, admin: TestAdmin): Promise<void> {
  await page.context().clearCookies();
  await resetSignInLimits();
  await page.goto('/login');
  await page.getByLabel('Email').fill(admin.email);
  await page.getByLabel('Password').fill(admin.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/** Waits for colour fades to end, or axe measures a colour half-way. */
async function waitForTransitions(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => !(animation instanceof CSSTransition)),
  );
}

function twoFactorSection(page: Page) {
  return page.getByRole('region', { name: /Two-factor sign-in/ });
}

test.beforeEach(async () => {
  await resetSignInLimits();
});

test('a new admin turns two-factor on from My account; the next sign-in asks for the code', async ({
  page,
  context,
}) => {
  const violations = await watchForViolations(page);
  const admin = await createTestAdmin();
  await signInThroughApi(context, admin);

  await page.goto('/');
  await page.getByRole('button', { name: /^Account menu for / }).click();
  await page.getByRole('menuitem', { name: 'My account' }).click();
  await expect(page).toHaveURL('/account');
  await expect(twoFactorSection(page).getByText('Off', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Turn on two-factor' }).click();
  await expect(page).toHaveURL('/account/two-factor');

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
  const doneButton = page.getByRole('button', { name: 'Done' });
  await expect(doneButton).toBeDisabled();
  await page.getByRole('checkbox', { name: 'I have saved these codes' }).check();
  await doneButton.click();
  await expect(page).toHaveURL('/account');
  await expect(page.getByText('Two-factor is on.')).toBeVisible();
  await expect(twoFactorSection(page).getByText('On', { exact: true })).toBeVisible();
  await expect(twoFactorSection(page)).toContainText('Recovery codes left: 10 of 10.');
  // The QR code is a data: image: allowed by the policy, like everything else on these pages.
  expect(await violations()).toEqual([]);

  // The confirmed secret is the admin's two-factor from now on.
  await signInAgainWithForm(page, admin);
  await expect(page).toHaveURL('/login/two-factor');
  await page.getByLabel('Six-digit code').pressSequentially(upcomingTotpCode(secret));
  await expect(page).toHaveURL('/');
});

test('the Download button saves the recovery codes as a text file', async ({ page, context }) => {
  await signInThroughApi(context, await createTestAdmin());
  await page.goto('/account/two-factor');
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

test('turning two-factor off needs the password; then the password alone signs in', async ({
  page,
  context,
}) => {
  const admin = await createTestAdmin({ twoFactor: true });
  await signInThroughApi(context, admin);
  await page.goto('/account');
  await expect(twoFactorSection(page).getByText('On', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Turn off two-factor' }).click();
  const dialog = page.getByRole('dialog', { name: 'Turn off two-factor?' });
  await dialog.getByLabel('Your password').fill('not-the-password');
  await dialog.getByRole('button', { name: 'Turn off two-factor' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('That password is not correct.');

  await dialog.getByLabel('Your password').fill(admin.password);
  await dialog.getByRole('button', { name: 'Turn off two-factor' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Two-factor is off.')).toBeVisible();
  await expect(twoFactorSection(page).getByText('Off', { exact: true })).toBeVisible();

  await signInAgainWithForm(page, admin);
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { name: `Welcome, ${admin.displayName}` })).toBeVisible();
});

test('My account, its dialog and the setup wizard pass axe in both themes', async ({
  page,
  context,
}) => {
  await signInThroughApi(context, await createTestAdmin({ twoFactor: true }));
  for (const theme of ['dark', 'light']) {
    await page.addInitScript((name) => {
      localStorage.setItem('zappyo:admin-theme:v1', name);
    }, theme);

    await page.goto('/account');
    await expect(page).toHaveTitle(/My account/);
    await expect(page.getByRole('button', { name: 'Turn off two-factor' })).toBeVisible();
    await waitForTransitions(page);
    const account = await new AxeBuilder({ page }).analyze();
    expect(account.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);

    await page.getByRole('button', { name: 'Turn off two-factor' }).click();
    await expect(page.getByRole('dialog', { name: 'Turn off two-factor?' })).toBeVisible();
    await waitForTransitions(page);
    const dialog = await new AxeBuilder({ page }).include('[role=dialog]').analyze();
    expect(dialog.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
    await page.keyboard.press('Escape');

    await page.goto('/account/two-factor');
    await expect(page).toHaveTitle(/Set up two-factor/);
    await readSecret(page);
    await waitForTransitions(page);
    const wizard = await new AxeBuilder({ page }).analyze();
    expect(wizard.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  }
});
