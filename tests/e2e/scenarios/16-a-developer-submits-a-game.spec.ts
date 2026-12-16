/**
 * Scenario 16, "A developer submits a game" (kyp/testing.md section 4; P6-PL-04). On the test website a
 * developer fills in `/submit-game`, uploads a real HTML5 game (our Canvas example), its icon and a
 * screenshot straight to storage, and sends it; the worker emails the verification link to the mail
 * catcher, the developer opens it, and the submission is scanned and joins the review queue, which the
 * status page (from the next email's link) shows. Also: a submission whose email is never confirmed never
 * reaches the review queue, and a malicious archive sent the same way is rejected by the scan and never
 * served: nothing of it is stored for the game hosts, and they answer nothing for it.
 *
 * Submissions are open only for the moment a test fills in the form (`fixtures/submissions.ts`): the tests
 * take turns with the form, so they run in every browser project while the rest of the site keeps its
 * stored settings. The bot check is faked; nothing reaches Cloudflare.
 */
import { expect, test } from '@playwright/test';
import { fakeBotCheck } from '@web-tests/bot-check-fake';
import { submissionsFrom } from '@web-tests/submission-records';
import { createStorage, parseStorageConfig, storageKeys } from '@zappyo/storage';
import { fixtureBytes, solidColourPng } from '@zappyo/test-fixtures';
import pg from 'pg';
import { requiredEnv } from '@admin-tests/test-env';
import { randomUUID } from 'node:crypto';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { askProxy, startGameHost } from '../fixtures/game-host';
import { caughtEmails, waitForEmails } from '../fixtures/mail-catcher';
import { adminHeaders } from '../fixtures/public-site';
import {
  adminListEntry,
  confirmEmailFromInbox,
  developerEmail,
  DEVELOPER_EMAILS,
  newDeveloperGame,
  removeDeveloperSubmissions,
  sendGameOnWebsite,
  submissionOf,
  waitForSubmissionStatus,
  websiteLink,
  type SubmissionFiles,
} from '../fixtures/submissions';

/** Sending, scanning and reading the emails take a while, and the form waits for its turn. */
const TEST_TIMEOUT_MS = 360_000;

const developers: string[] = [];

function png(name: string, width: number, height: number) {
  return {
    name,
    mimeType: 'image/png',
    buffer: solidColourPng(width, height, [40, 120, 220, 255]),
  };
}

function realGame(): SubmissionFiles {
  return {
    zip: {
      name: 'comet-courier.zip',
      mimeType: 'application/zip',
      buffer: fixtureBytes('example-canvas-plain.zip'),
    },
    icon: png('icon.png', 256, 256),
    screenshots: [png('screenshot.png', 640, 360)],
  };
}

/** The scan state of each of the submission's files. */
async function scanStatesOf(submissionId: string): Promise<string[]> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    const result = await client.query<{ scan_status: string }>(
      `select scan_status::text as scan_status from submission_files
       where submission_id = $1 order by role`,
      [submissionId],
    );
    return result.rows.map((row) => row.scan_status);
  } finally {
    await client.end();
  }
}

test.afterAll(async () => {
  await removeDeveloperSubmissions(developers);
});

test('a developer sends a real game, confirms the email from the inbox, and it is scanned then waits for review', async ({
  page,
}) => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const reached = await fakeBotCheck(page, 'pass');
  const game = newDeveloperGame('sends');
  developers.push(game.email);

  const submissionId = await sendGameOnWebsite(page, game, realGame());
  const [sent] = await submissionsFrom(game.email);
  expect(sent?.status).toBe('PENDING_EMAIL_VERIFICATION');
  expect(sent?.files).toEqual(['GAME_ZIP', 'ICON', 'SCREENSHOT']);
  expect(sent?.accepted_terms_version).toMatch(/^developer-terms@r\d+$/);

  await confirmEmailFromInbox(page, game);
  await waitForSubmissionStatus(submissionId, 'PENDING_REVIEW');
  expect(await scanStatesOf(submissionId)).toEqual(['CLEAN', 'CLEAN', 'CLEAN']);

  // The "we received it" email links to the status page, which shows the way it came.
  const received = await developerEmail(game, 'received');
  await page.goto(websiteLink(received, '/submit-game/status'));
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 2, name: 'In the review queue' })).toBeVisible();
  await expect(main.getByText(game.gameTitle, { exact: true })).toBeVisible();
  const history = main
    .getByRole('heading', { name: 'History' })
    .locator('..')
    .getByRole('listitem');
  await expect(history).toHaveCount(3);
  await expect(history.nth(1)).toContainText('Checking your files');
  await expect(history.nth(2)).toContainText('In the review queue');
  await expect(page).toHaveURL((url) => url.search === '');

  // Two emails, and no other: the link, then "we received it".
  const emails = await waitForEmails(game.email, { count: 2 });
  expect(emails.map((email) => email.Subject)).toEqual([
    `Confirm your email to send “${game.gameTitle}” to Zappyo`,
    `We received “${game.gameTitle}”`,
  ]);
  expect(reached).toEqual([]);
});

test('a submission whose email is never confirmed never reaches the review queue', async ({
  page,
  context,
}) => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const reached = await fakeBotCheck(page, 'pass');
  const game = newDeveloperGame('unconfirmed');
  developers.push(game.email);

  const submissionId = await sendGameOnWebsite(page, game, realGame());
  // The link was sent; the developer never opens it.
  await developerEmail(game, 'verify');
  const submission = await submissionOf(game.email);
  expect(submission.status).toBe('PENDING_EMAIL_VERIFICATION');
  // Nothing was scanned, and the submission has no preview address.
  expect(await scanStatesOf(submissionId)).toEqual(['PENDING', 'PENDING', 'PENDING']);
  expect(submission.previewKey).toBeNull();

  // A reviewer's queue does not list it; only "All statuses" shows it, waiting for the email check.
  await signInThroughApi(context, await createTestAdmin({ roles: ['submission-reviewer'] }));
  await page.goto(`/submissions?q=${game.tag}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Submissions' })).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'No submissions match these filters' }),
  ).toBeVisible();
  await page.goto(`/submissions?q=${game.tag}&status=ALL`);
  const row = adminListEntry(page, page.getByRole('link', { name: game.gameTitle, exact: true }));
  await expect(row).toContainText('Awaiting email check');
  expect(await submissionOf(game.email)).toMatchObject({ status: 'PENDING_EMAIL_VERIFICATION' });
  expect(await caughtEmails(game.email, DEVELOPER_EMAILS.received)).toEqual([]);
  expect(reached).toEqual([]);
});

test('a malicious archive sent on the website is rejected by the scan and never served', async ({
  page,
  context,
}) => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const reached = await fakeBotCheck(page, 'pass');
  const game = newDeveloperGame('malicious');
  developers.push(game.email);

  // A playable game with the antivirus test file inside: ClamAV reports it as infected.
  const submissionId = await sendGameOnWebsite(page, game, {
    zip: {
      name: 'comet-courier.zip',
      mimeType: 'application/zip',
      buffer: fixtureBytes('evil-eicar.zip'),
    },
    icon: png('icon.png', 256, 256),
  });
  await confirmEmailFromInbox(page, game);
  await waitForSubmissionStatus(submissionId, 'REJECTED');
  expect(await scanStatesOf(submissionId)).toContain('UNSAFE');

  // The developer's status page says so; the scan's rejection emails staff, not the developer.
  const received = await developerEmail(game, 'received');
  await page.goto(websiteLink(received, '/submit-game/status'));
  await expect(
    page.getByRole('main').getByRole('heading', { level: 2, name: 'Not accepted' }),
  ).toBeVisible();
  expect(await caughtEmails(game.email, DEVELOPER_EMAILS.rejected)).toEqual([]);

  // Nothing of it was stored where the game hosts read…
  // eslint-disable-next-line no-restricted-properties -- the STORAGE_* values of the .env the config loaded
  const storage = createStorage(parseStorageConfig(process.env));
  try {
    const stored: string[] = [];
    for await (const object of storage.listObjects(
      'games',
      storageKeys.submissionPrefix(submissionId),
    )) {
      stored.push(object.key);
    }
    expect(stored).toEqual([]);
  } finally {
    storage.close();
  }

  // …no reviewer can get a preview address for it…
  await signInThroughApi(context, await createTestAdmin({ roles: ['submission-reviewer'] }));
  const preview = await page.request.post(
    `/api/v1/admin/submissions/${submissionId}/preview-token`,
    {
      headers: await adminHeaders(page),
    },
  );
  expect(preview.status()).toBe(409);

  // …and the game hosts answer nothing for its preview key, as a preview or as a game.
  const { previewKey } = await submissionOf(game.email);
  expect(previewKey).not.toBeNull();
  const proxy = await startGameHost();
  try {
    const buildId = randomUUID();
    for (const address of [
      `http://preview-${String(previewKey)}.games.localhost:8080/not-a-token/${buildId}/index.html`,
      `http://${String(previewKey)}.games.localhost:8080/${buildId}/index.html`,
    ]) {
      const answer = await askProxy(proxy, new URL(address));
      expect(answer.status, address).toBeGreaterThanOrEqual(400);
    }
  } finally {
    proxy.stop();
  }
  expect(reached).toEqual([]);
});
