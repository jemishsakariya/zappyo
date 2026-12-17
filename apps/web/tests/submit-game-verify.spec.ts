/**
 * P6-FE-05: `/submit-game/verify?token=…`, the link of the verification email, on the real website and
 * API, with submissions and tokens written straight to PostgreSQL (`support/submission-records.ts`). A
 * working link confirms the email; a used or expired one offers a new link, and asking for it works; an
 * address that is not a link sends nothing. The token leaves the address at once and is in no link; the
 * page is `noindex` and sends no referrer. The bot check is faked (no request reaches Cloudflare).
 */
import AxeBuilder from '@axe-core/playwright';

import { uniqueEmail } from './support/account-state';
import { fakeBotCheck } from './support/bot-check-fake';
import { expect, test } from './support/csp-test';
import { forgetRateLimits } from './support/inbox-state';
import { expectTokenGone } from './support/token-page';
import {
  removeSubmissionsOf,
  seedSubmission,
  submissionsFrom,
  verifyTokenCount,
  type TokenState,
} from './support/submission-records';

const PATH = '/submit-game/verify';
const emails: string[] = [];

async function pendingSubmission(label: string, verifyToken: TokenState) {
  const email = uniqueEmail(`verify-${label}`);
  emails.push(email);
  const seeded = await seedSubmission({
    email,
    gameTitle: 'Rocket Run',
    status: 'PENDING_EMAIL_VERIFICATION',
    verifyToken,
  });
  return { email, ...seeded, token: seeded.verifyToken ?? '' };
}

/** The token is in neither the address nor any link of the page. */

test.beforeEach(async () => {
  // Every test comes from one address: verify links share 60 lookups an hour, resends 3.
  await forgetRateLimits(['submission-status', 'email-resend']);
});

test.afterAll(async () => {
  await removeSubmissionsOf(emails);
});

test('a working link confirms the email and leaves no token behind', async ({ page }) => {
  const reached = await fakeBotCheck(page, 'pass');
  const submission = await pendingSubmission('ok', 'valid');
  const response = await page.goto(`${PATH}?token=${submission.token}`);

  expect(response?.headers()['referrer-policy']).toBe('no-referrer');
  expect(response?.headers()['cache-control']).toContain('no-store');
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect(page.getByRole('heading', { level: 1, name: 'Confirm your email' })).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Your email is confirmed' }),
  ).toBeVisible();
  await expect(page.getByText(/Now add the files of “Rocket Run”/)).toBeVisible();
  await expectTokenGone(page, PATH, submission.token);
  expect((await submissionsFrom(submission.email)).map((row) => row.status)).toEqual([
    'AWAITING_FILES',
  ]);
  expect(reached).toEqual([]);
});

for (const state of ['expired', 'used'] as const) {
  test(`a link that is ${state} offers a new one, and asking for it works`, async ({ page }) => {
    const reached = await fakeBotCheck(page, 'pass');
    const submission = await pendingSubmission(state, state);
    await page.goto(`${PATH}?token=${submission.token}`);

    await expect(
      page.getByRole('heading', { level: 2, name: 'This link has expired or was already used' }),
    ).toBeVisible();
    await expectTokenGone(page, PATH, submission.token);
    await expect(page.getByText('Security check (test)')).toBeVisible();
    await page.getByRole('button', { name: 'Send the email again' }).click();
    await expect(page.getByRole('main').getByRole('status')).toContainText(
      'a new link is on its way',
    );
    // A new verify link was made for the submission still waiting for its email.
    expect(await verifyTokenCount(submission.submissionId)).toBe(2);
    expect((await submissionsFrom(submission.email)).map((row) => row.status)).toEqual([
      'PENDING_EMAIL_VERIFICATION',
    ]);
    expect(reached).toEqual([]);
  });
}

test('an address without a working token says the link is not valid and sends nothing', async ({
  page,
}) => {
  const verifyCalls: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/submissions/')) {
      verifyCalls.push(request.url());
    }
  });
  await page.goto(`${PATH}?token=not%20a%20token`);
  await expect(
    page.getByRole('heading', { level: 2, name: 'This link is not valid' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to the game submission page' })).toHaveAttribute(
    'href',
    '/submit-game',
  );
  await expect(page).toHaveURL((url) => url.search === '');
  expect(verifyCalls).toEqual([]);
});

for (const theme of ['dark', 'light']) {
  test(`has no accessibility violations in the ${theme} theme, with the resend shown`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await fakeBotCheck(page, 'pass');
    const submission = await pendingSubmission(`axe-${theme}`, 'used');
    await page.goto(`${PATH}?token=${submission.token}`);
    await page.evaluate((name) => {
      document.documentElement.dataset.theme = name;
    }, theme);
    await expect(page.getByText('Security check (test)')).toBeVisible();
    const results = await new AxeBuilder({ page }).include('main').analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  });
}
