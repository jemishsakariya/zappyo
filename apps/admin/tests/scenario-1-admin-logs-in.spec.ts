/**
 * P1-AD-21: spec scenario 1, "Admin logs in" (kyp/adminpanel/testing.md section 3), as one journey: a
 * protected URL sends a signed-out admin to sign-in; the password and then the two-factor code bring them
 * back to that URL; a wrong code is refused on the way. The parts are also tested one by one in
 * sign-in.spec.ts, two-factor.spec.ts and guards.spec.ts.
 */
import { createTestAdmin, resetSignInLimits, upcomingTotpCode } from './support/admin-accounts';
import { expect, test } from './support/fixtures';

test('scenario 1: an admin with two-factor signs in and lands on the page they asked for', async ({
  page,
}) => {
  await resetSignInLimits();
  const admin = await createTestAdmin({ twoFactor: true });

  await page.goto('/system/roles');
  await expect(page).toHaveURL('/login?next=%2Fsystem%2Froles');

  await page.getByLabel('Email').fill(admin.email);
  await page.getByLabel('Password').fill(`${admin.password}-wrong`);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'Email or password is incorrect.',
  );

  await page.getByLabel('Password').fill(admin.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('/login/two-factor?next=%2Fsystem%2Froles');

  const code = page.getByLabel('Six-digit code');
  await code.pressSequentially('000000');
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'That code is not correct.',
  );
  await expect(code).toHaveValue('');
  await expect(page).toHaveURL(/\/login\/two-factor/);

  await code.pressSequentially(upcomingTotpCode(admin.totpSecret ?? ''));
  await expect(page).toHaveURL('/system/roles');
  await expect(page.getByRole('heading', { level: 1, name: 'Roles' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: `Account menu for ${admin.displayName}` }),
  ).toBeVisible();
});
