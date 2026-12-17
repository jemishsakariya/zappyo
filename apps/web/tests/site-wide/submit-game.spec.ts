/**
 * P6-FE-01 to P6-FE-05: the submission on `/submit-game` with submissions open, on the real website, API
 * and storage, with the bot check faked (no request reaches Cloudflare). The form explains what to fix; a
 * filled form makes one submission even on a double click; a server problem shows on its field; changed
 * terms and the daily limit say what to do; files go straight to storage, survive a dropped connection,
 * pause and resume, and cancel deletes the upload; "Send for review" and the email link finish it. The
 * limits follow the settings, and the page shows the guidelines and the developer FAQ from the CMS.
 * Opening submissions changes every page (the footer, the home block), so this runs in "Site-wide
 * Chromium"; one part runs again with a phone's screen.
 */
import AxeBuilder from '@axe-core/playwright';
import { devices, type Page, type Request, type Route } from '@playwright/test';
import { createZip, minimalGameFiles, solidColourPng } from '@zappyo/test-fixtures';

import { uniqueEmail } from '../support/account-state';
import { fakeBotCheck, PASSING_BOT_CHECK_TOKEN } from '../support/bot-check-fake';
import { revalidateWebsiteTags } from '../support/cache-refresh';
import { expect, test } from '../support/csp-test';
import { storageUploadOrigin, withClient } from '../support/database';
import { forgetRateLimits } from '../support/inbox-state';
import { issueToken, removeSubmissionsOf, submissionsFrom } from '../support/submission-records';
import {
  openSubmissions,
  restoreSubmissions,
  saveSubmissions,
  storeSubmissionLimits,
  type SavedSubmissions,
} from '../support/submissions-state';

const PATH = '/submit-game';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Three tries of a part fail (1 + 3 + 9 s) before the row says the connection dropped. */
const RECONNECT_TIMEOUT_MS = 45_000;
const GUIDELINES_SLUG = 'submission-guidelines';
const FAQ_QUESTION = 'Can I send a game made with Godot? (test)';

const emails: string[] = [];
let saved: SavedSubmissions | undefined;
let savedGuidelines: { status: string; published_at: Date | null } | undefined;
let faqGroupId: string | undefined;

type Details = { email: string; gameTitle: string };

function newDetails(label: string): Details {
  const email = uniqueEmail(`submit-${label}`);
  emails.push(email);
  return { email, gameTitle: `Rocket Run ${label}` };
}

function gameZip(): { name: string; mimeType: string; buffer: Buffer } {
  return { name: 'rocket.zip', mimeType: 'application/zip', buffer: createZip(minimalGameFiles()) };
}

function icon(): { name: string; mimeType: string; buffer: Buffer } {
  return {
    name: 'icon.png',
    mimeType: 'image/png',
    buffer: solidColourPng(64, 64, [40, 120, 220, 255]),
  };
}

/** Records every CSP violation the page reports. */
async function watchForViolations(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.defineProperty(window, '__cspViolations', { value: seen });
    document.addEventListener('securitypolicyviolation', (event) => {
      seen.push(`${event.violatedDirective} blocked ${event.blockedURI || 'inline'}`);
    });
  });
  return () =>
    page.evaluate(() => {
      const value: unknown = Reflect.get(window, '__cspViolations');
      return Array.isArray(value) ? value.map(String) : [];
    });
}

async function openForm(page: Page): Promise<string[]> {
  const reached = await fakeBotCheck(page, 'pass');
  await page.goto(PATH);
  await expect(page.getByText('Security check (test)')).toBeVisible();
  return reached;
}

const form = (page: Page) => page.getByRole('region', { name: 'Send us your game' });

async function fillForm(page: Page, details: Details): Promise<void> {
  const section = form(page);
  await section.getByLabel('Developer or studio name').fill('Tiny Studio');
  await section.getByLabel('Contact name').fill('Ada Lovelace');
  await section.getByLabel('Email', { exact: true }).fill(details.email);
  await section.getByLabel('Game title').fill(details.gameTitle);
  await section.getByLabel('Description').fill('A rocket dodges asteroids for twenty levels.');
  await section.getByLabel('Game type').selectOption('HTML5');
  await section.getByLabel('Suggested categories (optional)').fill('Arcade, Space');
  await section.getByLabel('Desktop').check();
  await section.getByLabel('I made this game, or I have the right to distribute it.').check();
  await section.getByLabel(/I have read and agree to the/).check();
}

const sendButton = (page: Page) => form(page).getByRole('button', { name: 'Send and add files' });

/** Fills and sends the form, and waits for the files step. */
async function createSubmission(page: Page, details: Details): Promise<void> {
  await fillForm(page, details);
  await sendButton(page).click();
  await expect(form(page).getByRole('heading', { name: 'Check your email' })).toBeVisible();
}

const zipArea = (page: Page) => form(page).getByRole('region', { name: 'Game ZIP file' });

/** The API calls about upload sessions the page made, as `METHOD path`. */
function watchSessionCalls(page: Page): string[] {
  const calls: string[] = [];
  page.on('request', (request: Request) => {
    const url = new URL(request.url());
    if (url.pathname.includes('/upload-sessions')) {
      calls.push(
        `${request.method()} ${url.pathname.replace(/^\/api\/v1\/submissions\/[^/]+/, '')}`,
      );
    }
  });
  return calls;
}

/**
 * Holds storage's answers to part `PUT`s: `holdNext` waits for the next one and gives it to the test,
 * which aborts it; the others go through.
 */
async function partHolder(page: Page): Promise<{ holdNext: () => Promise<Route> }> {
  let waiting: ((route: Route) => void) | null = null;
  await page.route(`${storageUploadOrigin()}/**`, async (route) => {
    if (waiting !== null && route.request().method() === 'PUT') {
      const give = waiting;
      waiting = null;
      give(route);
      return;
    }
    await route.continue();
  });
  return {
    holdNext: () =>
      new Promise<Route>((resolve) => {
        waiting = resolve;
      }),
  };
}

async function publishGuidelinesAndFaq(): Promise<void> {
  await withClient(async (client) => {
    const page = await client.query<{ status: string; published_at: Date | null }>(
      `select status::text as status, published_at from content_pages
       where slug = $1 and deleted_at is null`,
      [GUIDELINES_SLUG],
    );
    savedGuidelines = page.rows[0];
    await client.query(
      `update content_pages set status = 'PUBLISHED', published_at = coalesce(published_at, now()),
         updated_at = now()
       where slug = $1 and deleted_at is null`,
      [GUIDELINES_SLUG],
    );
    const group = await client.query<{ id: string }>(
      `insert into faq_groups (id, scope, title, is_visible, sort_order, updated_at)
       values (uuidv7(), 'DEVELOPER', 'Developer questions (test)', true, 9000, now()) returning id`,
    );
    faqGroupId = group.rows[0]?.id;
    await client.query(
      `insert into faqs (id, group_id, question, answer_html, is_visible, sort_order, updated_at)
       values (uuidv7(), $1, $2, '<p>Yes: send its web export as a ZIP file.</p>', true, 0, now())`,
      [faqGroupId, FAQ_QUESTION],
    );
  });
}

async function restoreGuidelinesAndFaq(): Promise<void> {
  await withClient(async (client) => {
    if (faqGroupId !== undefined) {
      await client.query('delete from faq_groups where id = $1', [faqGroupId]);
    }
    if (savedGuidelines !== undefined) {
      await client.query(
        `update content_pages set status = $2::content_status, published_at = $3, updated_at = now()
         where slug = $1 and deleted_at is null`,
        [GUIDELINES_SLUG, savedGuidelines.status, savedGuidelines.published_at],
      );
    }
  });
}

test.beforeAll(async ({ request }) => {
  saved = await saveSubmissions();
  await openSubmissions(request);
});

test.beforeEach(async () => {
  // Every test comes from one address: 3 submissions a day, 3 resent emails an hour.
  await forgetRateLimits([
    'submission-create',
    'submission-upload',
    'submission-status',
    'email-resend',
  ]);
});

test.afterAll(async ({ request }) => {
  await removeSubmissionsOf(emails);
  await restoreGuidelinesAndFaq();
  await revalidateWebsiteTags(request, [`page:${GUIDELINES_SLUG}`, 'faqs']);
  if (saved !== undefined) {
    await restoreSubmissions(request, saved);
  }
});

test.describe('on a desktop', () => {
  test('the page shows the published guidelines and the developer FAQ', async ({
    page,
    request,
  }) => {
    await publishGuidelinesAndFaq();
    await revalidateWebsiteTags(request, [`page:${GUIDELINES_SLUG}`, 'faqs']);
    await openForm(page);
    const main = page.getByRole('main');
    // The page's own title heads its section, its text below.
    const guidelines = main.locator('section[aria-labelledby="submit-guidelines"]');
    await expect(main.locator('h2#submit-guidelines')).toHaveText(/\S/);
    await expect(guidelines.locator('p').first()).toBeVisible();
    const faq = main.getByRole('region', { name: 'Developer questions' });
    await expect(faq.getByText(FAQ_QUESTION)).toBeVisible();
    const jsonLd = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(jsonLd.some((text) => text.includes('"FAQPage"') && text.includes(FAQ_QUESTION))).toBe(
      true,
    );
    await expect(main.getByRole('link', { name: 'Go to the form' })).toHaveAttribute(
      'href',
      '#submission-form',
    );
  });

  test('the fields say what they need, and the first one to fix gets focus', async ({ page }) => {
    await openForm(page);
    await sendButton(page).click();
    const section = form(page);
    await expect(section.getByLabel('Developer or studio name')).toBeFocused();
    for (const message of [
      'Enter your name or your studio’s name.',
      'Enter a contact name.',
      'Enter the game’s title.',
      'Describe the game in at least 20 characters.',
      'Choose the game’s type.',
      'Choose at least one device.',
      'Confirm that you have the right to distribute this game.',
      'Agree to the developer terms.',
    ]) {
      await expect(section.getByText(message)).toBeVisible();
    }
    await section.getByLabel('Website (optional)').fill('http://tiny.example');
    await sendButton(page).click();
    await expect(section.getByLabel('Website (optional)')).toHaveAttribute('aria-invalid', 'true');
    const results = await new AxeBuilder({ page }).include('main').analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  });

  test('a filled form makes one submission on a double click; files go to storage; the email link finishes it', async ({
    page,
  }) => {
    test.slow();
    const violations = await watchForViolations(page);
    const reached = await openForm(page);
    const details = newDetails('full');
    await fillForm(page, details);
    const posts: Request[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith('/api/v1/submissions')) {
        posts.push(request);
      }
    });
    const storagePuts: string[] = [];
    const apiPuts: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'PUT') {
        (request.url().startsWith(storageUploadOrigin()) ? storagePuts : apiPuts).push(
          request.url(),
        );
      }
    });

    await sendButton(page).dblclick();
    const section = form(page);
    await expect(section.getByRole('heading', { name: 'Check your email' })).toBeVisible();
    await expect(section.getByText(details.email)).toBeVisible();
    const [first] = posts;
    expect(first?.headers()['idempotency-key']).toMatch(UUID);
    expect(first?.postDataJSON()).toMatchObject({
      email: details.email,
      gameTitle: details.gameTitle,
      gameType: 'HTML5',
      proposedCategories: ['Arcade', 'Space'],
      supportedDevices: ['DESKTOP'],
      termsVersion: expect.stringMatching(/^developer-terms@r\d+$/),
      botCheckToken: PASSING_BOT_CHECK_TOKEN,
    });
    expect(new Set(posts.map((post) => post.headers()['idempotency-key'])).size).toBe(1);
    const [created] = await submissionsFrom(details.email);
    expect(created?.status).toBe('PENDING_EMAIL_VERIFICATION');
    expect(await submissionsFrom(details.email)).toHaveLength(1);

    // A new link can be asked for straight away.
    await section.getByRole('button', { name: 'Send the email again' }).click();
    await expect(
      section.getByRole('status').filter({ hasText: 'We sent a new link.' }),
    ).toBeVisible();

    await section.getByLabel('Choose a ZIP file').setInputFiles(gameZip());
    await section.getByLabel('Choose an icon').setInputFiles(icon());
    await expect(section.locator('[data-upload-stage="done"]')).toHaveCount(2, {
      timeout: 30_000,
    });
    await expect(section.getByRole('status').filter({ hasText: 'Uploaded.' })).toHaveCount(2);
    const results = await new AxeBuilder({ page }).include('main').analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);

    await section.getByRole('button', { name: 'Send for review' }).click();
    await expect(section.getByRole('heading', { name: 'Your files are in' })).toBeVisible();
    expect((await submissionsFrom(details.email))[0]?.files).toEqual(['GAME_ZIP', 'ICON']);
    // The bytes went straight to storage, never through the website or the API.
    expect(storagePuts.length).toBeGreaterThanOrEqual(2);
    expect(apiPuts).toEqual([]);

    // The email's link confirms the address, and the game goes to review.
    const token = await issueToken(created?.id ?? '', 'EMAIL_VERIFY');
    await page.goto(`/submit-game/verify?token=${token}`);
    await expect(
      page.getByRole('heading', { level: 2, name: 'Your game is in the review queue' }),
    ).toBeVisible();
    // The worker may already have checked the files.
    expect(['SCANNING', 'PENDING_REVIEW']).toContain(
      (await submissionsFrom(details.email))[0]?.status,
    );
    expect(reached).toEqual([]);
    expect(await violations()).toEqual([]);
  });

  test('a problem the API finds shows next to its field, and the form keeps what was typed', async ({
    page,
  }) => {
    await page.route('**/api/v1/submissions', (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({
            status: 400,
            contentType: 'application/json',
            body: JSON.stringify({
              error: {
                code: 'VALIDATION_ERROR',
                message: 'The request is not valid.',
                requestId: 'test',
                details: [{ path: 'body.gameTitle', message: 'Use another title.' }],
              },
            }),
          })
        : route.fallback(),
    );
    await openForm(page);
    const details = newDetails('server-field');
    await fillForm(page, details);
    await sendButton(page).click();
    const section = form(page);
    await expect(section.getByText('Use another title.')).toBeVisible();
    await expect(section.getByLabel('Game title')).toBeFocused();
    await expect(section.getByLabel('Game title')).toHaveValue(details.gameTitle);
    await expect(section.getByLabel('Email', { exact: true })).toHaveValue(details.email);
  });

  test('changed terms ask to agree again, and the daily limit says when to try again', async ({
    page,
  }) => {
    const bodies: unknown[] = [];
    await page.route('**/api/v1/submissions', async (route) => {
      if (route.request().method() !== 'POST') {
        await route.fallback();
        return;
      }
      bodies.push(route.request().postDataJSON());
      await (bodies.length === 1
        ? route.fulfill({
            status: 409,
            contentType: 'application/json',
            body: JSON.stringify({
              error: {
                code: 'TERMS_CHANGED',
                message: 'The developer terms changed.',
                requestId: 'test',
                details: { currentVersion: 'developer-terms@r99' },
              },
            }),
          })
        : route.fulfill({
            status: 429,
            headers: { 'retry-after': String(5 * 3600) },
            contentType: 'application/json',
            body: JSON.stringify({
              error: {
                code: 'SUBMISSION_LIMIT_REACHED',
                message: 'Too many submissions.',
                requestId: 'test',
              },
            }),
          }));
    });
    await openForm(page);
    await fillForm(page, newDetails('terms'));
    await sendButton(page).click();

    const section = form(page);
    const terms = section.getByLabel(/I have read and agree to the/);
    await expect(section.getByRole('alert').first()).toHaveText(
      'The developer terms have changed. Read them again and tick the box to agree to the new version.',
    );
    await expect(terms).not.toBeChecked();
    await expect(terms).toBeFocused();

    await terms.check();
    await sendButton(page).click();
    await expect(section.getByRole('alert').first()).toHaveText(
      'You have sent as many games from this email address as we accept in one day. Try again in 5 hours.',
    );
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toMatchObject({ termsVersion: 'developer-terms@r99' });
    await expect(section.getByLabel('Game title')).toHaveValue('Rocket Run terms');
  });

  test('the file limits follow the settings, and a file over them or of the wrong type is refused', async ({
    page,
    request,
  }) => {
    await storeSubmissionLimits(request, { maxZipSizeMb: 1, maxImageSizeMb: 1 });
    try {
      await openForm(page);
      const requirements = page.getByRole('region', { name: 'Submission requirements' });
      await expect(requirements).toContainText('up to 1 MB');
      await createSubmission(page, newDetails('limits'));
      const area = zipArea(page);
      await expect(
        area.getByText('A .zip file of the game’s web build, up to 1 MB.'),
      ).toBeVisible();

      await area.getByLabel('Choose a ZIP file').setInputFiles({
        name: 'big.zip',
        mimeType: 'application/zip',
        buffer: Buffer.alloc(2 * 1024 * 1024),
      });
      await expect(area.getByRole('alert')).toHaveText(
        '“big.zip” is 2 MB. The largest game ZIP we accept is 1 MB.',
      );
      await area.getByLabel('Choose a ZIP file').setInputFiles({
        name: 'notes.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('not a game'),
      });
      await expect(area.getByRole('alert')).toHaveText(
        '“notes.txt” is not a .zip file. Put the game’s web build in a .zip file.',
      );
      const iconArea = form(page).getByRole('region', { name: 'Icon' });
      await iconArea.getByLabel('Choose an icon').setInputFiles({
        name: 'icon.gif',
        mimeType: 'image/gif',
        buffer: Buffer.from('GIF89a'),
      });
      await expect(iconArea.getByRole('alert')).toHaveText(
        '“icon.gif” is not a PNG, JPEG or WebP image.',
      );
      await expect(form(page).locator('[data-upload-stage]')).toHaveCount(0);
    } finally {
      await storeSubmissionLimits(request, { maxZipSizeMb: 500, maxImageSizeMb: 5 });
    }
  });

  test('an upload carries on by itself after the connection drops', async ({ page, context }) => {
    test.slow();
    await openForm(page);
    await createSubmission(page, newDetails('offline'));
    const calls = watchSessionCalls(page);
    let dropped = false;
    await page.route(`${storageUploadOrigin()}/**`, async (route) => {
      if (!dropped && route.request().method() === 'PUT') {
        dropped = true;
        await context.setOffline(true);
        await route.abort('internetdisconnected');
        return;
      }
      await route.continue();
    });

    const area = zipArea(page);
    await area.getByLabel('Choose a ZIP file').setInputFiles(gameZip());
    await expect(area.getByRole('status')).toHaveText(
      'The connection dropped. The upload carries on by itself when it is back.',
      { timeout: RECONNECT_TIMEOUT_MS },
    );
    await expect(
      area.getByRole('button', { name: 'Resume the upload of rocket.zip' }),
    ).toBeVisible();

    await context.setOffline(false);
    await expect(area.getByRole('status')).toHaveText('Uploaded.', {
      timeout: RECONNECT_TIMEOUT_MS,
    });
    // The same session, read again to resume, then completed.
    expect(calls.filter((call) => call === 'POST /upload-sessions')).toHaveLength(1);
    expect(calls.some((call) => /^GET \/upload-sessions\/[^/]+$/.test(call))).toBe(true);
    expect(calls.at(-1)).toMatch(/^POST \/upload-sessions\/[^/]+\/complete$/);
    expect(calls.some((call) => call.startsWith('DELETE'))).toBe(false);
  });

  test('an upload can be paused and resumed, and a cancelled one is deleted', async ({ page }) => {
    await openForm(page);
    await createSubmission(page, newDetails('pause'));
    const calls = watchSessionCalls(page);
    const area = zipArea(page);

    const parts = await partHolder(page);
    let held = parts.holdNext();
    await area.getByLabel('Choose a ZIP file').setInputFiles(gameZip());
    let part = await held;
    await area.getByRole('button', { name: 'Pause the upload of rocket.zip' }).click();
    await expect(area.getByRole('status')).toHaveText('Paused at 0%.');
    await part.abort().catch(() => undefined);
    await area.getByRole('button', { name: 'Resume the upload of rocket.zip' }).click();
    await expect(area.getByRole('status')).toHaveText('Uploaded.', { timeout: 30_000 });
    expect(calls.filter((call) => call === 'POST /upload-sessions')).toHaveLength(1);
    expect(calls.some((call) => /^GET \/upload-sessions\/[^/]+$/.test(call))).toBe(true);
    expect(calls.some((call) => call.startsWith('DELETE'))).toBe(false);

    // A new ZIP replaces the first; cancelled on its way, its upload is deleted.
    held = parts.holdNext();
    await area.getByLabel('Choose a ZIP file').setInputFiles({ ...gameZip(), name: 'second.zip' });
    part = await held;
    const deleted = page.waitForRequest(
      (request) => request.method() === 'DELETE' && request.url().includes('/upload-sessions/'),
    );
    await area.getByRole('button', { name: 'Cancel the upload of second.zip' }).click();
    await deleted;
    await part.abort().catch(() => undefined);
    await expect(area.getByText('second.zip')).toHaveCount(0);
    await expect(area.getByText('rocket.zip')).toBeVisible();
  });
});

test.describe('on a phone', () => {
  // The site-wide project is a desktop browser; this part uses a phone's screen and touch.
  const { defaultBrowserType: _browser, ...phone } = devices['Pixel 7'];
  test.use(phone);

  test('a filled form makes a submission and its files upload', async ({ page }) => {
    test.slow();
    const reached = await openForm(page);
    const details = newDetails('phone');
    await createSubmission(page, details);
    const section = form(page);
    await section.getByLabel('Choose a ZIP file').setInputFiles(gameZip());
    await section.getByLabel('Choose an icon').setInputFiles(icon());
    await expect(section.locator('[data-upload-stage="done"]')).toHaveCount(2, {
      timeout: 30_000,
    });
    await section.getByRole('button', { name: 'Send for review' }).click();
    await expect(section.getByRole('heading', { name: 'Your files are in' })).toBeVisible();
    expect((await submissionsFrom(details.email))[0]?.files).toEqual(['GAME_ZIP', 'ICON']);
    const results = await new AxeBuilder({ page }).include('main').analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
    expect(reached).toEqual([]);
  });

  test('the fields say what they need, and the page has no accessibility violation', async ({
    page,
  }) => {
    await openForm(page);
    await sendButton(page).click();
    await expect(form(page).getByLabel('Developer or studio name')).toBeFocused();
    const results = await new AxeBuilder({ page }).include('main').analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  });
});
