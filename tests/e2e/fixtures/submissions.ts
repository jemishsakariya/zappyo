/**
 * Developer submissions in the end-to-end scenarios (P6-PL-04, scenarios 16 and 17): a developer fills in
 * the public form on the test website, uploads real files straight to storage, and follows the links of
 * the emails the worker sent to the mail catcher; the API and worker do the rest.
 *
 * Two things are shared by every test, so the tests take turns with them (`takeTurn`, a PostgreSQL
 * advisory lock that each turn holds on a connection of its own, released when the connection ends, even
 * if the test fails or its worker dies):
 *
 * - **The open state.** Submissions are open only when the `submissions.isOpen` setting is on and the
 *   `developer-terms` page is published (decision 0028 section 3), which the whole site shows (the home
 *   block, the footer). `withSubmissionsOpen` opens them for one turn, from loading `/submit-game` until the
 *   files are sent, and puts back what was stored before as the turn ends. Nothing after the form needs
 *   them open (uploads, the email links, the status page and the review do not), so the site is open only
 *   for those few seconds, and never while another test fills in the form.
 * - **The limits per address.** Every browser comes from 127.0.0.1, and the developer routes allow 3 new
 *   submissions a day and 30 upload calls an hour from one address (decision 0028 section 4). A turn first
 *   forgets those counts, and no other test uses the routes until it ends.
 */
import { randomBytes } from 'node:crypto';

import { expect, request, type Locator, type Page } from '@playwright/test';
import { waitForHydration } from '@admin-tests/hydration';
import {
  deleteTestSubmission,
  SCANNED_TIMEOUT_MS,
  submissionStatusOf,
} from '@admin-tests/submissions';
import { requiredEnv } from '@admin-tests/test-env';
import { forgetRateLimits, type PublicFormBucket } from '@web-tests/inbox-state';
import { openSubmissions, restoreSubmissions, saveSubmissions } from '@web-tests/submissions-state';
import type { SubmissionStatus } from '@zappyo/validation';
import pg from 'pg';

import { linkIn, uniqueTestAddress, waitForEmails, type CaughtEmail } from './mail-catcher';
import { WEB_TEST_ORIGIN } from './website';

export { SCANNED_TIMEOUT_MS };

/** What a turn is about: each has its own lock, so a contact message never waits for an upload. */
export type Turn = 'developer-routes' | 'contact' | 'game-report';

/** The rate-limit buckets each turn forgets first. */
const BUCKETS_OF_TURN: Readonly<Record<Turn, readonly PublicFormBucket[]>> = {
  'developer-routes': [
    'submission-create',
    'submission-upload',
    'submission-status',
    'email-resend',
  ],
  contact: ['contact'],
  'game-report': ['game-report'],
};

/**
 * Runs `work` while no other test (in any browser project) has the same turn, with that turn's
 * rate-limit counts forgotten first.
 */
export async function takeTurn<Result>(turn: Turn, work: () => Promise<Result>): Promise<Result> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    // A session lock: it waits for the test that holds it, and goes when this connection closes.
    await client.query('select pg_advisory_lock(hashtext($1))', [`zappyo-e2e-turn:${turn}`]);
    await forgetRateLimits(BUCKETS_OF_TURN[turn]);
    return await work();
  } finally {
    await client.end();
  }
}

/** Runs `work` in a turn with submissions open, and puts the stored setting and terms page back after. */
export async function withSubmissionsOpen<Result>(work: () => Promise<Result>): Promise<Result> {
  return takeTurn('developer-routes', async () => {
    // The helpers refresh the website's `settings` tag, so they talk to the website, not the panel.
    const website = await request.newContext({ baseURL: WEB_TEST_ORIGIN });
    const saved = await saveSubmissions();
    try {
      await openSubmissions(website);
      return await work();
    } finally {
      await restoreSubmissions(website, saved);
      await website.dispose();
    }
  });
}

/** The developer and the game a test sends. */
export type DeveloperGame = {
  email: string;
  studio: string;
  contactName: string;
  gameTitle: string;
  /** A random part of the title, to find the submission in the queue. */
  tag: string;
};

/** A developer with a fresh address at the mail catcher's test domain, and a game title of their own. */
export function newDeveloperGame(label: string): DeveloperGame {
  const tag = randomBytes(3).toString('hex');
  return {
    email: uniqueTestAddress(`developer-${label}`),
    studio: `Orbit Works ${tag}`,
    contactName: 'Grace Hopper',
    gameTitle: `Comet Courier ${tag}`,
    tag,
  };
}

/** A file as the browser's file chooser gives it. */
export type ChosenFile = { name: string; mimeType: string; buffer: Buffer };

/** The files the form uploads: a game ZIP, an icon and any screenshots. */
export type SubmissionFiles = { zip: ChosenFile; icon: ChosenFile; screenshots?: ChosenFile[] };

const submitForm = (page: Page) => page.getByRole('region', { name: 'Send us your game' });

/**
 * Opens `/submit-game` until the form is there: the website learns that submissions opened from the
 * refresh the turn sent, which a page loaded at the same moment may not have seen yet.
 */
async function openSubmitPage(page: Page): Promise<void> {
  const studioName = submitForm(page).getByLabel('Developer or studio name');
  await expect(async () => {
    await page.goto(`${WEB_TEST_ORIGIN}/submit-game`);
    await expect(studioName).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  // The bot check (faked by the test) must have given its token, and React must own the fields.
  await expect(submitForm(page).getByText('Security check (test)')).toBeVisible();
  await waitForHydration(studioName);
}

async function fillDetails(page: Page, game: DeveloperGame): Promise<void> {
  const form = submitForm(page);
  await form.getByLabel('Developer or studio name').fill(game.studio);
  await form.getByLabel('Contact name').fill(game.contactName);
  await form.getByLabel('Email', { exact: true }).fill(game.email);
  await form.getByLabel('Game title').fill(game.gameTitle);
  await form
    .getByLabel('Description')
    .fill('A courier steers a comet between planets and delivers the mail before it melts.');
  await form.getByLabel('Game type').selectOption('HTML5');
  await form.getByLabel('Suggested categories (optional)').fill('Arcade, Space');
  await form.getByLabel('Desktop').check();
  await form.getByLabel('I made this game, or I have the right to distribute it.').check();
  await form.getByLabel(/I have read and agree to the/).check();
}

/** How long one small file takes to reach storage and be recorded. */
const UPLOAD_TIMEOUT_MS = 60_000;

/**
 * Uploads the files on the form or the status page, straight to storage, and waits until each one's row
 * says it is done. Rows are found by file name: the status page also lists the files sent before, so each
 * name must be new on the page.
 */
export async function uploadFiles(page: Page, files: Partial<SubmissionFiles>): Promise<void> {
  const main = page.getByRole('main');
  const chosen: Array<[string, ChosenFile[]]> = [
    ['Choose a ZIP file', files.zip === undefined ? [] : [files.zip]],
    ['Choose an icon', files.icon === undefined ? [] : [files.icon]],
    ['Choose screenshots', files.screenshots ?? []],
  ];
  for (const [label, list] of chosen) {
    if (list.length > 0) {
      await main.getByLabel(label).setInputFiles(list);
    }
  }
  for (const file of chosen.flatMap(([, list]) => list)) {
    await expect(
      main.locator('[data-upload-stage="done"]').filter({ hasText: file.name }),
    ).toHaveCount(1, { timeout: UPLOAD_TIMEOUT_MS });
  }
}

/**
 * Sends the game the way a developer does, on the website, with submissions open for the turn: the form
 * filled in and sent, the files uploaded, then "Send for review". Returns the submission's id. The caller
 * fakes the bot check on `page` first (`fakeBotCheck`), so nothing reaches Cloudflare.
 */
export async function sendGameOnWebsite(
  page: Page,
  game: DeveloperGame,
  files: SubmissionFiles,
): Promise<string> {
  await withSubmissionsOpen(async () => {
    await openSubmitPage(page);
    await fillDetails(page, game);
    await submitForm(page).getByRole('button', { name: 'Send and add files' }).click();
    await expect(submitForm(page).getByRole('heading', { name: 'Check your email' })).toBeVisible();
    await uploadFiles(page, files);
    await submitForm(page).getByRole('button', { name: 'Send for review' }).click();
    await expect(
      submitForm(page).getByRole('heading', { name: 'Your files are in' }),
    ).toBeVisible();
  });
  return (await submissionOf(game.email)).id;
}

/** The developer's only submission, as stored. */
export async function submissionOf(email: string): Promise<{
  id: string;
  developerId: string;
  status: SubmissionStatus;
  previewKey: string | null;
}> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    const result = await client.query<{
      id: string;
      developer_id: string;
      preview_key: string | null;
    }>(
      `select s.id, s.developer_id, s.preview_key from game_submissions s
       join developers d on d.id = s.developer_id where d.email = $1`,
      [email],
    );
    expect(result.rows, `the submissions from ${email}`).toHaveLength(1);
    const [row] = result.rows;
    if (row === undefined) {
      throw new Error(`No submission from ${email}.`);
    }
    return {
      id: row.id,
      developerId: row.developer_id,
      status: await submissionStatusOf(row.id),
      previewKey: row.preview_key,
    };
  } finally {
    await client.end();
  }
}

/** Waits until the worker's scan (or a decision) has moved the submission to `status`. */
export async function waitForSubmissionStatus(
  submissionId: string,
  status: SubmissionStatus,
): Promise<void> {
  await expect
    .poll(() => submissionStatusOf(submissionId), {
      timeout: SCANNED_TIMEOUT_MS,
      intervals: [1_000],
    })
    .toBe(status);
}

/**
 * The entry of an admin list (a submission, a message, a report) that holds `content`: a table row on a
 * computer, a card in a list on a phone, where the panel's `DataTable` draws each row as a card.
 */
export function adminListEntry(page: Page, content: Locator): Locator {
  return page.getByRole('row').or(page.getByRole('listitem')).filter({ has: content });
}

/** Subjects of the developer's emails (`@zappyo/email-templates`), to find each in the mail catcher. */
export const DEVELOPER_EMAILS = {
  verify: 'Confirm your email to send',
  received: 'We received',
  changesRequested: 'Changes requested for',
  approved: 'was approved',
  rejected: 'About your submission',
} as const;

/** The newest email of this kind to the developer, once `count` of them have arrived. */
export async function developerEmail(
  game: DeveloperGame,
  kind: keyof typeof DEVELOPER_EMAILS,
  count = 1,
): Promise<CaughtEmail> {
  const emails = await waitForEmails(game.email, { count, subject: DEVELOPER_EMAILS[kind] });
  const newest = emails.at(-1);
  if (newest === undefined) {
    throw new Error(`No ${kind} email to ${game.email}.`);
  }
  expect(newest.Subject).toContain(game.gameTitle);
  return newest;
}

/** The website link in an email: the verify page or the developer's status page. */
export function websiteLink(
  email: CaughtEmail,
  path: '/submit-game/verify' | '/submit-game/status',
): string {
  return linkIn(email, `${WEB_TEST_ORIGIN}${path}?token=`);
}

/** Opens the verification email's link, as the developer does: the email is confirmed. */
export async function confirmEmailFromInbox(page: Page, game: DeveloperGame): Promise<void> {
  const email = await developerEmail(game, 'verify');
  expect(email.Text).toContain(`Thanks for sending “${game.gameTitle}” to Zappyo.`);
  await page.goto(websiteLink(email, '/submit-game/verify'));
  await expect(
    page.getByRole('heading', { level: 2, name: 'Your game is in the review queue' }),
  ).toBeVisible();
}

/**
 * Deletes what the developers' submissions left (files, uploads, tokens, reviews and history go with each
 * submission), with the admin helper; a game converted from one keeps existing (the test bins it).
 */
export async function removeDeveloperSubmissions(emails: readonly string[]): Promise<void> {
  for (const email of emails) {
    const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
    await client.connect();
    const found = await client
      .query<{ id: string; developer_id: string }>(
        `select s.id, s.developer_id from game_submissions s
         join developers d on d.id = s.developer_id where d.email = $1`,
        [email],
      )
      .finally(() => client.end());
    for (const row of found.rows) {
      await deleteTestSubmission({
        id: row.id,
        developerId: row.developer_id,
        status: await submissionStatusOf(row.id),
      });
    }
  }
}
