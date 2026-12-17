/**
 * P6-AD-02 to P6-AD-05 (and P6-AD-09) in a real browser, against the real API, storage and worker, with
 * the developer's emails read from the email queue and the mail catcher. Each test sends a submission
 * through the public upload routes and lets the worker scan it
 * (tests/support/submissions.ts), then a reviewer works it in the panel: the queue opens on what needs
 * review; the review screen shows the developer's text as text, the checked images from the API, the
 * files with a download only for clean ones, and the private preview on its own page (the only one, with
 * the build preview, whose security policy may frame the game hosts); each decision shows the email the
 * developer gets and sends it; a decision someone else made first is not overwritten; an approved
 * submission becomes a draft game that is not public. An unsafe archive is rejected by the scan and has no
 * preview. axe passes on each screen.
 *
 * The game host itself is answered here, as in the build preview test: the whole path through the real
 * proxy and its token check is end-to-end scenario 17 (P6-PL-04).
 */
import { randomBytes } from 'node:crypto';

import type { Locator, Page, Request } from '@playwright/test';
import { fixtureBytes, solidColourPng } from '@zappyo/test-fixtures';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { csrfToken } from './support/categories';
import { watchForViolations } from './support/csp-watch';
import { axeViolations, expect, test } from './support/fixtures';
import { deleteTestGames, readTestGame, trackTestGame } from './support/games';
import { CLICK_EFFECT_TIMEOUT_MS, clickUntil, waitForHydration } from './support/hydration';
import {
  deleteTestSubmission,
  sendTestSubmission,
  submissionStatusOf,
  expectDeveloperEmail,
  type TestSubmission,
  type TestSubmissionFile,
} from './support/submissions';
import { ADMIN_TEST_ORIGIN, API_TEST_URL } from './support/test-servers';

/** Sending, scanning and reviewing take a while on a busy machine. */
const TEST_TIMEOUT_MS = 300_000;

const GAME_PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Submitted game</title></head>
<body><main><h1>The submitted game runs</h1></main></body></html>`;

function suffix(): string {
  return randomBytes(3).toString('hex');
}

function png(width: number, height: number): Buffer {
  return solidColourPng(width, height, [255, 140, 0, 255]);
}

/** A playable HTML5 game with its icon and one screenshot. */
function cleanFiles(): TestSubmissionFile[] {
  return [
    { role: 'GAME_ZIP', fileName: 'owl-run.zip', bytes: fixtureBytes('html5-minimal.zip') },
    { role: 'ICON', fileName: 'icon.png', bytes: png(256, 256), mimeType: 'image/png' },
    { role: 'SCREENSHOT', fileName: 'screen.png', bytes: png(640, 360), mimeType: 'image/png' },
  ];
}

function details(tag: string, description = 'Fly the owl home before dawn.') {
  return {
    gameTitle: `Owl Run ${tag}`,
    developerName: `Pixel Forge ${tag}`,
    email: `forge-${tag}@example.test`,
    description,
  };
}

/** Answers every request to a game host with a tiny game; returns the requests it saw. */
async function answerGameHosts(page: Page): Promise<Request[]> {
  const seen: Request[] = [];
  await page.route(
    (url) => url.hostname.endsWith('.games.localhost'),
    async (route) => {
      seen.push(route.request());
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: GAME_PAGE,
      });
    },
  );
  return seen;
}

async function settled(page: Page, heading: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

/** Opens a decision's dialog from the review screen's Decision card. */
async function openDecision(page: Page, action: string, dialogName: string): Promise<Locator> {
  const button = page
    .getByRole('region', { name: 'Decision' })
    .getByRole('button', { name: action, exact: true });
  await waitForHydration(button);
  const dialog = page.getByRole('dialog', { name: dialogName });
  await clickUntil(button, () => dialog.waitFor({ timeout: CLICK_EFFECT_TIMEOUT_MS }));
  return dialog;
}

/** The address the browser loaded the current document at (not a client-side route change). */
function documentAddress(page: Page): Promise<string> {
  return page.evaluate(() => performance.getEntriesByType('navigation')[0]?.name ?? '');
}

let sent: TestSubmission | null = null;
let madeGame = false;

test.afterEach(async ({ page, signInAs }) => {
  if (madeGame) {
    // The Submission Reviewer may create games but not delete them: a Game Manager moves it to the bin.
    await signInAs({ roles: ['game-manager'] });
    await deleteTestGames({ page });
    madeGame = false;
  }
  if (sent !== null) {
    await deleteTestSubmission(sent);
    sent = null;
  }
});

test('a reviewer reads a submission, previews it, approves it and turns it into a draft game', async ({
  page,
  signInAs,
}) => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const tag = suffix();
  const submission = details(tag, 'Fly the owl home.\n<script>alert("owl")</script> is only text.');
  sent = await sendTestSubmission(submission, cleanFiles());
  expect(sent.status).toBe('PENDING_REVIEW');
  const violations = await watchForViolations(page);
  const gameHostRequests = await answerGameHosts(page);
  await signInAs({ roles: ['submission-reviewer'] });

  // The queue opens on what needs review.
  await page.goto('/submissions');
  await settled(page, 'Submissions');
  await expect(page.getByRole('combobox', { name: 'Status' }).locator('option:checked')).toHaveText(
    'Status: needs review',
  );
  const search = page.getByRole('searchbox', { name: 'Search by title, developer or email' });
  await waitForHydration(search);
  await search.fill(tag);
  await expect(page).toHaveURL(new RegExp(`\\?q=${tag}`));
  const link = page.getByRole('link', { name: submission.gameTitle, exact: true });
  // A table row, or on a phone the card the table turns into.
  const row = page.getByRole('row').or(page.getByRole('listitem')).filter({ has: link });
  await expect(row).toContainText('Needs review');
  await expect(row).toContainText('Clean');
  await expect(row).toContainText(submission.email);
  expect(await axeViolations(page)).toEqual([]);

  // The review screen: the developer's text is text, images come from the API, downloads only for clean files.
  await link.click();
  await expect(page).toHaveURL(`/submissions/${sent.id}`);
  await settled(page, submission.gameTitle);
  const game = page.getByRole('region', { name: 'Game', exact: true });
  await expect(game).toContainText('<script>alert("owl")</script> is only text.');
  expect(await page.locator('main script').count()).toBe(0);
  const developer = page.getByRole('region', { name: 'Developer' });
  await expect(developer).toContainText(submission.email);
  await expect(developer).toContainText('Verified');
  await expect(
    developer.getByRole('link', { name: 'Open the developer’s website in a new tab' }),
  ).toHaveAttribute('rel', 'noopener noreferrer nofollow');

  const icon = page.getByRole('img', { name: 'Submitted icon' });
  await icon.scrollIntoViewIfNeeded();
  const iconAddress = await icon.getAttribute('src');
  expect(iconAddress).toMatch(
    new RegExp(`^/api/v1/admin/submissions/${sent.id}/files/[^/]+/image$`),
  );
  await expect
    .poll(() => icon.evaluate((node) => (node instanceof HTMLImageElement ? node.naturalWidth : 0)))
    .toBeGreaterThan(0);
  const image = await page.request.get(iconAddress ?? '');
  expect(image.headers()['content-type']).toBe('image/webp');
  await expect(page.getByRole('img', { name: 'Submitted screenshot 1' })).toBeVisible();

  const files = page.getByRole('list', { name: 'Files' });
  await expect(files).toContainText('Malware scan: nothing found');
  await expect(files).toContainText('Start file: index.html');
  const downloadButton = files.getByRole('button', { name: 'Download owl-run.zip' });
  await waitForHydration(downloadButton);
  const download = page.waitForEvent('download');
  await downloadButton.click();
  expect((await download).suggestedFilename()).toBe('owl-run.zip');
  expect(await axeViolations(page)).toEqual([]);

  // Only the preview page may frame the game hosts.
  const reviewPolicy = (await page.request.get(page.url())).headers()['content-security-policy'];
  expect(reviewPolicy).toContain("frame-src 'none'");
  await page
    .getByRole('region', { name: 'Private preview' })
    .getByRole('link', { name: 'Open the preview' })
    .click();
  await expect(page).toHaveURL(`/submissions/${sent.id}/preview`);
  await settled(page, `Preview of “${submission.gameTitle}”`);
  expect(await documentAddress(page)).toBe(page.url());
  const previewPolicy = (await page.request.get(page.url())).headers()['content-security-policy'];
  expect(previewPolicy).toContain('frame-src http://*.games.localhost:8080;');
  expect(previewPolicy).toContain("frame-ancestors 'none'");
  await expect(page.getByRole('note')).toContainText('treat it as untrusted');
  await page.getByRole('button', { name: `Play ${submission.gameTitle}` }).click();
  await expect(
    page.frameLocator('iframe').getByRole('heading', { name: 'The submitted game runs' }),
  ).toBeVisible();
  const [first] = gameHostRequests;
  expect(first?.url()).toMatch(
    /^http:\/\/preview-[a-z0-9]+\.games\.localhost:8080\/[^/]+\/[0-9a-f-]{36}\/index\.html/,
  );
  for (const request of gameHostRequests) {
    expect(await request.headerValue('cookie')).toBeNull();
  }
  expect((await new AxeBuilder({ page }).exclude('iframe').analyze()).violations).toEqual([]);
  await page.getByRole('link', { name: 'Back to the submission' }).click();
  await settled(page, submission.gameTitle);

  // Approve, with the email the developer will get.
  const approve = await openDecision(page, 'Approve', `Approve “${submission.gameTitle}”?`);
  await approve
    .getByRole('textbox', { name: 'Message to the developer (optional)' })
    .fill('Welcome aboard. <b>Thanks</b>');
  const emailPreview = approve.getByRole('region', { name: 'Email the developer will get' });
  await expect(emailPreview).toContainText(`Subject: “${submission.gameTitle}” was approved`);
  await expect(emailPreview).toContainText('Welcome aboard. <b>Thanks</b>');
  expect(await axeViolations(page)).toEqual([]);
  await approve.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.getByText('Submission approved. The developer is emailed.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Decision' })).toContainText(
    'Approved. Convert it to a draft game',
  );
  await expectDeveloperEmail({
    template: 'submission-approved',
    to: submission.email,
    subject: 'was approved',
    variable: 'message',
    text: 'Welcome aboard. <b>Thanks</b>',
  });

  // Convert: a draft game, not public, that the reviewer may read but not edit.
  const convert = page.getByRole('button', { name: 'Convert to draft game' });
  const confirm = page.getByRole('alertdialog', {
    name: `Make a draft game from “${submission.gameTitle}”?`,
  });
  await clickUntil(convert, () => confirm.waitFor({ timeout: CLICK_EFFECT_TIMEOUT_MS }));
  await expect(confirm.getByRole('list', { name: 'What is copied' })).toContainText(
    'The game ZIP, as the game’s first version.',
  );
  await confirm.getByRole('button', { name: 'Convert to draft game' }).click();
  await expect(page).toHaveURL(/\/games\/[0-9a-f-]{36}(\/basic)?$/);
  const gameId = /\/games\/([0-9a-f-]{36})/.exec(page.url())?.[1] ?? '';
  trackTestGame(page, gameId);
  madeGame = true;
  await expect(page.getByText('Draft game created. It is not published.')).toBeVisible();
  const banner = page.getByRole('note').filter({ hasText: 'Created from a submission' });
  await expect(banner).toContainText(
    'Created from a submission — not published. An editor with the permission to edit games finishes and publishes it.',
  );
  await expect(banner.getByRole('link', { name: 'Open the submission' })).toHaveAttribute(
    'href',
    `/submissions/${sent.id}`,
  );
  const draft = await readTestGame(page, gameId);
  expect(draft.status).toBe('DRAFT');
  expect((await fetch(`${API_TEST_URL}/v1/games/${draft.slug}`)).status).toBe(404);
  const edit = await page.request.patch(`/api/v1/admin/games/${gameId}`, {
    headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
    data: { title: 'Changed by a reviewer', updatedAt: draft.updatedAt },
  });
  expect(edit.status()).toBe(403);
  expect(await axeViolations(page)).toEqual([]);

  await banner.getByRole('link', { name: 'Open the submission' }).click();
  await settled(page, submission.gameTitle);
  await expect(page.getByRole('region', { name: 'Decision' })).toContainText(
    'This submission is now a draft game.',
  );
  await expect(page.getByRole('link', { name: 'Open the draft game' })).toHaveAttribute(
    'href',
    `/games/${gameId}`,
  );
  expect(await submissionStatusOf(sent.id)).toBe('CONVERTED_TO_DRAFT');
  expect(await violations()).toEqual([]);
});

test('a reviewer asks for changes, then rejects, and the developer gets each email', async ({
  page,
  signInAs,
}) => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const tag = suffix();
  const submission = details(tag);
  sent = await sendTestSubmission(submission, cleanFiles().slice(0, 2));
  await signInAs({ roles: ['submission-reviewer'] });
  await page.goto(`/submissions/${sent.id}`);
  await settled(page, submission.gameTitle);

  const changes = await openDecision(
    page,
    'Request changes',
    `Ask for changes to “${submission.gameTitle}”?`,
  );
  const message = changes.getByRole('textbox', { name: 'Message to the developer (required)' });
  await changes.getByRole('button', { name: 'Ask for changes' }).click();
  await expect(message).toHaveAttribute('aria-invalid', 'true');
  await expect(message).toBeFocused();
  await message.fill('Please add sound. <i>Soon</i>');
  const changesEmail = changes.getByRole('region', { name: 'Email the developer will get' });
  await expect(changesEmail).toContainText(
    `Subject: Changes requested for “${submission.gameTitle}”`,
  );
  await expect(changesEmail).toContainText('Please add sound. <i>Soon</i>');
  await changes.getByRole('button', { name: 'Ask for changes' }).click();
  await expect(page.getByText('Changes requested. The developer is emailed.')).toBeVisible();
  await expect(page.getByRole('note').filter({ hasText: 'to send new files' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Status history' })).toContainText(
    'Please add sound. <i>Soon</i>',
  );
  await expect(page.getByRole('list', { name: 'Emails sent' })).toContainText('Changes requested');
  await expectDeveloperEmail({
    template: 'submission-changes-requested',
    to: submission.email,
    subject: 'Changes requested for',
    variable: 'message',
    text: 'Please add sound. <i>Soon</i>',
  });

  // While the developer works on it, only a rejection is offered.
  const decision = page.getByRole('region', { name: 'Decision' });
  await expect(decision.getByRole('button')).toHaveText(['Reject']);
  const reject = await openDecision(page, 'Reject', `Reject “${submission.gameTitle}”?`);
  const reason = reject.getByRole('textbox', { name: 'Reason (required)' });
  await reject.getByRole('button', { name: 'Reject submission' }).click();
  await expect(reject).toContainText('Give a reason.');
  await reject
    .getByRole('combobox', { name: 'Common reasons' })
    .selectOption('The game does not load or stops working soon after it starts.');
  await expect(reason).toHaveValue('The game does not load or stops working soon after it starts.');
  await expect(reject.getByRole('region', { name: 'Email the developer will get' })).toContainText(
    `Subject: About your submission “${submission.gameTitle}”`,
  );
  expect(await axeViolations(page)).toEqual([]);
  await reject.getByRole('button', { name: 'Reject submission' }).click();
  await expect(page.getByText('Submission rejected. The developer is emailed.')).toBeVisible();
  await expect(decision).toContainText('This submission is rejected.');
  await expect(decision.getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('note').filter({ hasText: 'Rejected' })).toContainText(
    'The game does not load or stops working soon after it starts.',
  );
  await expectDeveloperEmail({
    template: 'submission-rejected',
    to: submission.email,
    subject: 'About your submission',
    variable: 'reason',
    text: 'The game does not load or stops working soon after it starts.',
  });
  expect(await submissionStatusOf(sent.id)).toBe('REJECTED');
});

test('a decision someone else made first is not overwritten', async ({
  browser,
  page,
  signInAs,
}) => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const tag = suffix();
  const submission = details(tag);
  sent = await sendTestSubmission(submission, cleanFiles().slice(0, 2));
  await signInAs({ roles: ['submission-reviewer'] });
  await page.goto(`/submissions/${sent.id}`);
  await settled(page, submission.gameTitle);
  const changes = await openDecision(
    page,
    'Request changes',
    `Ask for changes to “${submission.gameTitle}”?`,
  );
  await changes
    .getByRole('textbox', { name: 'Message to the developer (required)' })
    .fill('Please add a pause button.');

  // Meanwhile another reviewer approves it.
  const other = await browser.newContext({ baseURL: ADMIN_TEST_ORIGIN });
  try {
    await signInThroughApi(other, await createTestAdmin({ roles: ['submission-reviewer'] }));
    const otherPage = await other.newPage();
    const approved = await otherPage.request.post(`/api/v1/admin/submissions/${sent.id}/approve`, {
      headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(otherPage) },
      data: { message: '' },
    });
    expect(approved.status()).toBe(200);
  } finally {
    await other.close();
  }

  await changes.getByRole('button', { name: 'Ask for changes' }).click();
  const alert = changes.getByRole('alert');
  await expect(alert).toContainText(
    'This submission changed since you opened it: it is now “Approved”. Someone else may have decided first. Nothing was sent.',
  );
  await expect(changes.getByRole('button', { name: 'Ask for changes' })).toBeDisabled();
  await alert.getByRole('button', { name: 'Reload the submission' }).click();
  await expect(changes).toBeHidden();
  await expect(page.getByRole('button', { name: 'Convert to draft game' })).toBeVisible();
  expect(await submissionStatusOf(sent.id)).toBe('APPROVED');
});

test('an unsafe archive is rejected by the scan and cannot be previewed; a game manager only reads', async ({
  page,
  signInAs,
}) => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const tag = suffix();
  const submission = details(tag);
  sent = await sendTestSubmission(submission, [
    { role: 'GAME_ZIP', fileName: 'evil.zip', bytes: fixtureBytes('evil-path-traversal.zip') },
    { role: 'ICON', fileName: 'icon.png', bytes: png(128, 128), mimeType: 'image/png' },
  ]);
  expect(sent.status).toBe('REJECTED');
  await signInAs({ roles: ['submission-reviewer'] });

  // Not in the default queue; under Rejected with the unsafe scan.
  await page.goto(`/submissions?q=${tag}`);
  await settled(page, 'Submissions');
  await expect(
    page.getByRole('heading', { level: 2, name: 'No submissions match these filters' }),
  ).toBeVisible();
  const status = page.getByRole('combobox', { name: 'Status' });
  await waitForHydration(status);
  await status.selectOption('REJECTED');
  await expect(page).toHaveURL(/status=REJECTED/);
  const link = page.getByRole('link', { name: submission.gameTitle, exact: true });
  const row = page.getByRole('row').or(page.getByRole('listitem')).filter({ has: link });
  await expect(row).toContainText('Rejected');
  await expect(row).toContainText('Unsafe');

  await link.click();
  await settled(page, submission.gameTitle);
  const files = page.getByRole('list', { name: 'Files' });
  await expect(files.getByRole('listitem').filter({ hasText: 'evil.zip' })).toContainText('Unsafe');
  await expect(files.getByRole('button', { name: 'Download evil.zip' })).toHaveCount(0);
  await expect(files.getByRole('button', { name: 'Download icon.png' })).toBeVisible();
  const preview = page.getByRole('region', { name: 'Private preview' });
  await expect(preview).toContainText('No preview: the scan refused the game.');
  await expect(preview.getByRole('link')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Decision' }).getByRole('button')).toHaveCount(0);
  // The scan rejected it, so no person decided: the reason names the file and what the check found.
  await expect(page.getByRole('note').filter({ hasText: 'Rejected' })).toContainText(
    'The automatic check of evil.zip failed',
  );
  expect(await axeViolations(page)).toEqual([]);

  // The preview page asks for no address and frames nothing.
  await page.goto(`/submissions/${sent.id}/preview`);
  await settled(page, `Preview of “${submission.gameTitle}”`);
  await expect(page.getByRole('status').filter({ hasText: 'No preview' })).toBeVisible();
  await expect(page.locator('iframe')).toHaveCount(0);

  // A Game Manager reads submissions but does not review them.
  await signInAs({ roles: ['game-manager'] });
  await page.goto(`/submissions/${sent.id}`);
  await settled(page, submission.gameTitle);
  await expect(page.getByRole('region', { name: 'Decision' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Download / })).toHaveCount(0);
  await expect(
    page.getByRole('region', { name: 'Internal notes' }).getByRole('textbox'),
  ).toHaveCount(0);
  await page.goto(`/submissions/${sent.id}/preview`);
  await expect(page).toHaveURL('/no-access');
});
