/**
 * P6-FE-09: `/submit-game/status?token=…`, the developer's status page, on the real website, API and
 * storage, with submissions and tokens written straight to PostgreSQL (`support/submission-records.ts`).
 * A working link shows the status, dates, files and history; a link that is not valid says so; with
 * changes requested the team's message shows as text, new files go straight to storage and "Send for
 * review" returns the submission to scanning. The token leaves the address and is in no link; the page is
 * `noindex` and sends no referrer.
 */
import AxeBuilder from '@axe-core/playwright';
import { createZip, minimalGameFiles, solidColourPng } from '@zappyo/test-fixtures';

import { uniqueEmail } from './support/account-state';
import { expect, test } from './support/csp-test';
import { forgetRateLimits } from './support/inbox-state';
import { expectTokenGone } from './support/token-page';
import {
  removeSubmissionsOf,
  seedSubmission,
  submissionsFrom,
  type SubmissionSeed,
} from './support/submission-records';

const PATH = '/submit-game/status';
const emails: string[] = [];
const CHANGE_REQUEST = 'Please add a pause button.\nThe <b>sound</b> is too loud.';

async function seeded(label: string, seed: Omit<SubmissionSeed, 'email' | 'gameTitle'>) {
  const email = uniqueEmail(`status-${label}`);
  emails.push(email);
  const submission = await seedSubmission({ email, gameTitle: 'Rocket Run', ...seed });
  return { email, ...submission, token: submission.statusToken ?? '' };
}

function changesRequested(label: string) {
  return seeded(label, {
    status: 'CHANGES_REQUESTED',
    history: ['PENDING_EMAIL_VERIFICATION', 'SCANNING', 'PENDING_REVIEW'],
    statusToken: 'valid',
    changeRequest: CHANGE_REQUEST,
  });
}

test.beforeEach(async () => {
  await forgetRateLimits(['submission-status', 'submission-upload']);
});

test.afterAll(async () => {
  await removeSubmissionsOf(emails);
});

test('a working link shows where the submission stands, then leaves no token behind', async ({
  page,
}) => {
  const submission = await seeded('review', {
    status: 'PENDING_REVIEW',
    history: ['PENDING_EMAIL_VERIFICATION', 'SCANNING'],
    statusToken: 'valid',
    files: [
      { role: 'GAME_ZIP', fileName: 'rocket.zip', sizeBytes: 3 * 1024 * 1024 },
      { role: 'ICON', fileName: 'icon.png', sizeBytes: 20 * 1024 },
    ],
  });
  const response = await page.goto(`${PATH}?token=${submission.token}`);

  expect(response?.headers()['referrer-policy']).toBe('no-referrer');
  expect(response?.headers()['cache-control']).toContain('no-store');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: 'Your game submission' })).toBeVisible();
  await expect(main.getByRole('heading', { level: 2, name: 'In the review queue' })).toBeVisible();
  await expect(main.getByText('Rocket Run', { exact: true })).toBeVisible();
  await expect(main.getByText('Game ZIP file: rocket.zip (3 MB)')).toBeVisible();
  await expect(main.getByText('Icon: icon.png (20 KB)')).toBeVisible();
  const history = main
    .getByRole('heading', { name: 'History' })
    .locator('..')
    .getByRole('listitem');
  await expect(history).toHaveCount(3);
  await expect(history.last()).toContainText('In the review queue');
  await expect(main.getByRole('heading', { name: 'Send new files' })).toHaveCount(0);
  await expectTokenGone(page, PATH, submission.token);
});

for (const state of ['unknown', 'expired'] as const) {
  test(`a link that is ${state} is not valid`, async ({ page }) => {
    const token =
      state === 'unknown'
        ? 'x'.repeat(43)
        : (await seeded('expired', { status: 'PENDING_REVIEW', statusToken: 'expired' })).token;
    await page.goto(`${PATH}?token=${token}`);
    await expect(
      page.getByRole('heading', { level: 2, name: 'This link is not valid' }),
    ).toBeVisible();
    await expectTokenGone(page, PATH, token);
  });
}

test('with changes requested, new files go to storage and the submission returns to scanning', async ({
  page,
}) => {
  test.slow();
  const submission = await changesRequested('upload');
  const storagePuts: string[] = [];
  const apiPuts: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'PUT') {
      return;
    }
    (new URL(request.url()).pathname.startsWith('/api/') ? apiPuts : storagePuts).push(
      request.url(),
    );
  });
  await page.goto(`${PATH}?token=${submission.token}`);

  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 2, name: 'Changes requested' })).toBeVisible();
  // The team's message is text: its markup became no element.
  await expect(main.getByText(/Please add a pause button\./)).toHaveText(CHANGE_REQUEST);
  await expect(main.locator('b')).toHaveCount(0);

  await main.getByLabel('Choose a ZIP file').setInputFiles({
    name: 'rocket.zip',
    mimeType: 'application/zip',
    buffer: createZip(minimalGameFiles()),
  });
  await main.getByLabel('Choose an icon').setInputFiles({
    name: 'icon.png',
    mimeType: 'image/png',
    buffer: solidColourPng(64, 64, [40, 120, 220, 255]),
  });
  const uploads = main.locator('[data-upload-stage]');
  await expect(uploads).toHaveCount(2);
  await expect(main.locator('[data-upload-stage="done"]')).toHaveCount(2, { timeout: 30_000 });
  await expectTokenGone(page, PATH, submission.token);

  await main.getByRole('button', { name: 'Send for review' }).click();
  await expect(main.getByRole('heading', { level: 2, name: 'Checking your files' })).toBeVisible();
  const [stored] = await submissionsFrom(submission.email);
  expect(stored?.status).toBe('SCANNING');
  expect(stored?.files).toEqual(['GAME_ZIP', 'ICON']);
  // The bytes went straight to storage, never through the website or the API.
  expect(storagePuts.length).toBeGreaterThanOrEqual(2);
  expect(apiPuts).toEqual([]);
});

for (const theme of ['dark', 'light']) {
  test(`has no accessibility violations in the ${theme} theme, with the upload area shown`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const submission = await changesRequested(`axe-${theme}`);
    await page.goto(`${PATH}?token=${submission.token}`);
    await page.evaluate((name) => {
      document.documentElement.dataset.theme = name;
    }, theme);
    await expect(page.getByRole('button', { name: 'Send for review' })).toBeVisible();
    const results = await new AxeBuilder({ page }).include('main').analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  });
}
