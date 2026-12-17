/**
 * Scenario 17, "Admin reviews the submission and converts it into a draft" (kyp/testing.md section 4;
 * P6-PL-04 owns it, P6-AD-09 refers to it). A developer sends a real HTML5 game on the test website and
 * confirms the email from the mail catcher (scenario 16's path). A Submission Reviewer finds it in the
 * queue, reads the scan's result, plays it in the private preview, served by the real game-host proxy
 * from its own address in a sandboxed frame that cannot reach the panel, adds an internal note and asks
 * for changes. The developer opens the email's link, sends a new build from the status page, and the
 * scan runs again. The reviewer approves it and converts it: the draft game exists and is not public (its
 * public resource and website page answer 404). The developer receives every email on the way. Also: a
 * rejected submission emails the developer the reason.
 *
 * As in scenario 16, submissions are open only while a test fills in the form, and the tests take turns
 * with the developer routes (`fixtures/submissions.ts`). The bot check is faked; nothing reaches
 * Cloudflare.
 */
import { expect, test, type Frame, type Locator, type Page } from '@playwright/test';
import { readTestGame, trackTestGame } from '@admin-tests/games';
import { CLICK_EFFECT_TIMEOUT_MS, clickUntil, waitForHydration } from '@admin-tests/hydration';
import { fakeBotCheck } from '@web-tests/bot-check-fake';
import { fixtureBytes, solidColourPng } from '@zappyo/test-fixtures';

import { API_TEST_URL, createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { deleteTestGames } from '../fixtures/game-builds';
import {
  isGameHost,
  previewHostname,
  routeGameHostsToProxy,
  startGameHost,
  watchGameHostRequests,
} from '../fixtures/game-host';
import { waitForEmails } from '../fixtures/mail-catcher';
import {
  adminListEntry,
  confirmEmailFromInbox,
  developerEmail,
  newDeveloperGame,
  removeDeveloperSubmissions,
  sendGameOnWebsite,
  submissionOf,
  takeTurn,
  uploadFiles,
  waitForSubmissionStatus,
  websiteLink,
  type ChosenFile,
  type DeveloperGame,
} from '../fixtures/submissions';
import { WEB_TEST_ORIGIN } from '../fixtures/website';

/** Two scans, the reviews and the emails take a while, and the form waits for its turn. */
const TEST_TIMEOUT_MS = 480_000;

const NOTE = 'Plays well on a keyboard. The pause key does nothing.';
const CHANGE_REQUEST = 'Please make the P key pause the game.\nThe <b>rest</b> is ready.';
const APPROVAL_NOTE = 'Thank you: the pause works now.';
const REJECTION_REASON = 'The game does not load or stops working soon after it starts.';

const developers: string[] = [];
let madeGame = false;

function canvasGame(name: string): ChosenFile {
  return { name, mimeType: 'application/zip', buffer: fixtureBytes('example-canvas-plain.zip') };
}

function png(name: string, width: number, height: number): ChosenFile {
  return {
    name,
    mimeType: 'image/png',
    buffer: solidColourPng(width, height, [250, 160, 40, 255]),
  };
}

/** Sends the game on the website and confirms the email, then waits for the scan to finish. */
async function submittedForReview(page: Page, game: DeveloperGame): Promise<string> {
  const submissionId = await sendGameOnWebsite(page, game, {
    zip: canvasGame('comet-courier.zip'),
    icon: png('icon.png', 256, 256),
    screenshots: [png('screenshot.png', 640, 360)],
  });
  await confirmEmailFromInbox(page, game);
  await waitForSubmissionStatus(submissionId, 'PENDING_REVIEW');
  return submissionId;
}

async function settled(page: Page, heading: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

async function openReview(page: Page, submissionId: string, game: DeveloperGame): Promise<void> {
  await page.goto(`/submissions/${submissionId}`);
  await settled(page, game.gameTitle);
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

/**
 * Waits until the decision dialog's preview of the developer's email shows `text`. The preview is asked for
 * a moment after typing stops and pushes the dialog's buttons down when it arrives, so a click before then
 * can miss.
 */
async function expectEmailPreview(dialog: Locator, text: string): Promise<void> {
  await expect(dialog.getByRole('region', { name: 'Email the developer will get' })).toContainText(
    text,
  );
}

/** The game's frame on the preview page, once the player has made it. */
async function previewFrame(page: Page): Promise<Frame> {
  let found: Frame | undefined;
  await expect
    .poll(() => {
      found = page
        .frames()
        .find((frame) => URL.canParse(frame.url()) && isGameHost(new URL(frame.url())));
      return found !== undefined;
    })
    .toBe(true);
  if (found === undefined) {
    throw new Error('The preview did not frame the game host.');
  }
  return found;
}

test.afterEach(async ({ context, page }) => {
  if (madeGame) {
    // The Submission Reviewer may create games but not delete them.
    await signInThroughApi(context, await createTestAdmin());
    await deleteTestGames({ page });
    madeGame = false;
  }
});

test.afterAll(async () => {
  await removeDeveloperSubmissions(developers);
});

test('a reviewer reads the scan, previews the game in isolation, asks for changes, approves it and makes a draft that is not public', async ({
  page,
  context,
}) => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const reached = await fakeBotCheck(page, 'pass');
  const game = newDeveloperGame('reviewed');
  developers.push(game.email);
  const submissionId = await submittedForReview(page, game);

  // The queue shows it waiting for review, with the scan's result.
  await signInThroughApi(context, await createTestAdmin({ roles: ['submission-reviewer'] }));
  await page.goto(`/submissions?q=${game.tag}`);
  await settled(page, 'Submissions');
  const link = page.getByRole('link', { name: game.gameTitle, exact: true });
  const row = adminListEntry(page, link);
  await expect(row).toContainText('Needs review');
  await expect(row).toContainText('Clean');
  await expect(row).toContainText(game.email);
  await waitForHydration(link);
  await link.click();
  await expect(page).toHaveURL(`/submissions/${submissionId}`);
  await settled(page, game.gameTitle);
  const files = page.getByRole('list', { name: 'Files' });
  await expect(files).toContainText('Malware scan: nothing found');
  await expect(files).toContainText('Start file: index.html');
  await expect(page.getByRole('region', { name: 'Developer' })).toContainText('Verified');

  // The private preview: the real proxy serves the build on the submission's own preview host, in a
  // frame that cannot reach the panel, and no panel cookie goes with any of its requests.
  const proxy = await startGameHost();
  try {
    const gameHostRequests = watchGameHostRequests(page);
    await routeGameHostsToProxy(page, proxy);
    await page
      .getByRole('region', { name: 'Private preview' })
      .getByRole('link', { name: 'Open the preview' })
      .click();
    await settled(page, `Preview of “${game.gameTitle}”`);
    await expect(page.getByRole('note')).toContainText('treat it as untrusted');
    const play = page.getByRole('button', { name: `Play ${game.gameTitle}` });
    await waitForHydration(play);
    await play.click();
    const frame = await previewFrame(page);
    const { previewKey } = await submissionOf(game.email);
    expect(new URL(frame.url()).hostname).toBe(previewHostname(String(previewKey)));
    await expect(frame.locator('canvas').first()).toBeVisible();
    const reachesPanel = await frame.evaluate(() => {
      try {
        return window.parent.document.title.length >= 0;
      } catch {
        return false;
      }
    });
    expect(reachesPanel).toBe(false);
    expect(gameHostRequests.length).toBeGreaterThan(0);
    for (const request of gameHostRequests) {
      expect(await request.headerValue('cookie')).toBeNull();
    }
  } finally {
    proxy.stop();
  }
  await page.getByRole('link', { name: 'Back to the submission' }).click();
  await settled(page, game.gameTitle);

  // An internal note, which the developer never sees, then a request for changes.
  const notes = page.getByRole('region', { name: 'Internal notes' });
  const noteBox = notes.getByRole('textbox', { name: 'Add a note' });
  await waitForHydration(noteBox);
  await noteBox.fill(NOTE);
  await notes.getByRole('button', { name: 'Add note' }).click();
  await expect(notes.getByText(NOTE)).toBeVisible();
  const changes = await openDecision(
    page,
    'Request changes',
    `Ask for changes to “${game.gameTitle}”?`,
  );
  await changes
    .getByRole('textbox', { name: 'Message to the developer (required)' })
    .fill(CHANGE_REQUEST);
  await expectEmailPreview(changes, 'Please make the P key pause the game.');
  await changes.getByRole('button', { name: 'Ask for changes' }).click();
  await expect(page.getByText('Changes requested. The developer is emailed.')).toBeVisible();

  // The developer reads the request from the email's link and sends a new build from the status page.
  const changesEmail = await developerEmail(game, 'changesRequested');
  expect(changesEmail.Text).toContain('> Please make the P key pause the game.');
  expect(changesEmail.Text).not.toContain(NOTE);
  await page.goto(websiteLink(changesEmail, '/submit-game/status'));
  const status = page.getByRole('main');
  await expect(status.getByRole('heading', { level: 2, name: 'Changes requested' })).toBeVisible();
  await expect(status.getByText(/Please make the P key pause the game\./)).toHaveText(
    CHANGE_REQUEST,
  );
  await expect(status.getByText(NOTE)).toHaveCount(0);
  const sendAgain = status.getByRole('button', { name: 'Send for review' });
  await waitForHydration(sendAgain);
  await takeTurn('developer-routes', async () => {
    await uploadFiles(page, { zip: canvasGame('comet-courier-with-pause.zip') });
    await sendAgain.click();
    await expect(
      status.getByRole('heading', { level: 2, name: 'Checking your files' }),
    ).toBeVisible();
  });
  await waitForSubmissionStatus(submissionId, 'PENDING_REVIEW');

  // Approved with a note, then converted to a draft game.
  await openReview(page, submissionId, game);
  await expect(page.getByRole('list', { name: 'Files' })).toContainText(
    'comet-courier-with-pause.zip',
  );
  const approve = await openDecision(page, 'Approve', `Approve “${game.gameTitle}”?`);
  await approve
    .getByRole('textbox', { name: 'Message to the developer (optional)' })
    .fill(APPROVAL_NOTE);
  await expectEmailPreview(approve, APPROVAL_NOTE);
  await approve.getByRole('button', { name: 'Approve submission', exact: true }).click();
  await expect(page.getByText('Submission approved. The developer is emailed.')).toBeVisible();

  const convert = page.getByRole('button', { name: 'Convert to draft game' });
  const confirm = page.getByRole('alertdialog', {
    name: `Make a draft game from “${game.gameTitle}”?`,
  });
  await waitForHydration(convert);
  await clickUntil(convert, () => confirm.waitFor({ timeout: CLICK_EFFECT_TIMEOUT_MS }));
  await confirm.getByRole('button', { name: 'Convert to draft game' }).click();
  await expect(page).toHaveURL(/\/games\/[0-9a-f-]{36}(\/basic)?$/);
  const gameId = /\/games\/([0-9a-f-]{36})/.exec(page.url())?.[1] ?? '';
  trackTestGame(page, gameId);
  madeGame = true;
  await expect(page.getByText('Draft game created. It is not published.')).toBeVisible();
  await expect(
    page.getByRole('note').filter({ hasText: 'Created from a submission' }),
  ).toContainText('not published');
  expect((await submissionOf(game.email)).status).toBe('CONVERTED_TO_DRAFT');

  // The draft is not public: neither the public game resource nor the website's page.
  const draft = await readTestGame(page, gameId);
  expect(draft.status).toBe('DRAFT');
  expect((await fetch(`${API_TEST_URL}/v1/games/${draft.slug}`)).status).toBe(404);
  expect((await page.request.get(`${WEB_TEST_ORIGIN}/games/${draft.slug}`)).status()).toBe(404);

  // The developer got each email, in order: the link, "received" twice, the request, the approval.
  const approved = await developerEmail(game, 'approved');
  expect(approved.Text).toContain(APPROVAL_NOTE);
  expect(approved.Text).toContain('it is not public yet');
  const emails = await waitForEmails(game.email, { count: 5 });
  expect(emails.map((email) => email.Subject)).toEqual([
    `Confirm your email to send “${game.gameTitle}” to Zappyo`,
    `We received “${game.gameTitle}”`,
    `Changes requested for “${game.gameTitle}”`,
    `We received “${game.gameTitle}”`,
    `“${game.gameTitle}” was approved`,
  ]);
  expect(reached).toEqual([]);
});

test('a rejected submission emails the developer the reason', async ({ page, context }) => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const reached = await fakeBotCheck(page, 'pass');
  const game = newDeveloperGame('rejected');
  developers.push(game.email);
  const submissionId = await submittedForReview(page, game);

  await signInThroughApi(context, await createTestAdmin({ roles: ['submission-reviewer'] }));
  await openReview(page, submissionId, game);
  const reject = await openDecision(page, 'Reject', `Reject “${game.gameTitle}”?`);
  await reject.getByRole('combobox', { name: 'Common reasons' }).selectOption(REJECTION_REASON);
  await expect(reject.getByRole('textbox', { name: 'Reason (required)' })).toHaveValue(
    REJECTION_REASON,
  );
  await expectEmailPreview(reject, REJECTION_REASON);
  await reject.getByRole('button', { name: 'Reject submission' }).click();
  await expect(page.getByText('Submission rejected. The developer is emailed.')).toBeVisible();
  expect((await submissionOf(game.email)).status).toBe('REJECTED');

  // The email gives the reason, and its link shows it on the status page.
  const rejected = await developerEmail(game, 'rejected');
  expect(rejected.Text).toContain(`> ${REJECTION_REASON}`);
  await page.goto(websiteLink(rejected, '/submit-game/status'));
  const status = page.getByRole('main');
  await expect(status.getByRole('heading', { level: 2, name: 'Not accepted' })).toBeVisible();
  await expect(status.getByText(REJECTION_REASON)).toBeVisible();
  expect(reached).toEqual([]);
});
