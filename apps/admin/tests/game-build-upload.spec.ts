/**
 * P2-AD-16: the build upload on the Builds tab in a real browser, against the real API, storage and worker.
 * A test build (ZIP) goes straight to storage; the connection drops while it is sent, and the upload carries
 * on by itself once it is back, from the same session, and becomes a build the worker checks and makes
 * `READY`. A ZIP in two parts can be paused with a part on the way and resumed without sending the first
 * part again; a paused upload can be cancelled, which deletes its session. A whole folder uploads file by
 * file. A file that is not a ZIP is refused before anything is sent. axe passes on the tab.
 */
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

import { expect, test, type Page, type Request, type Route } from '@playwright/test';
import { createZip, fixtureBytes, fixturePath } from '@zappyo/test-fixtures';
import { z } from 'zod';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { createTestGame, deleteTestGames } from './support/games';
import { CLICK_EFFECT_TIMEOUT_MS, clickUntil, waitForHydration } from './support/hydration';
import { optionalEnv, requiredEnv } from './support/test-env';

/** The worker scans and unpacks the build; on a busy machine that takes a while. */
const PROCESSED_TIMEOUT_MS = 90_000;
/** Three tries a part fail before the widget says the connection dropped (1 + 3 + 9 s), then it waits. */
const RECONNECT_TIMEOUT_MS = 45_000;
const MB = 1024 * 1024;

const BuildsSchema = z.object({
  data: z.array(z.object({ id: z.string(), versionNumber: z.number(), status: z.string() })),
});

function suffix(): string {
  return randomBytes(3).toString('hex');
}

/** Storage's address as the browser reaches it: where the signed URLs point. */
function storageOrigin(): string {
  return new URL(optionalEnv('STORAGE_PUBLIC_ENDPOINT') ?? requiredEnv('STORAGE_ENDPOINT')).origin;
}

const upload = (page: Page) => page.getByRole('group', { name: 'Upload a build' });

async function openBuilds(page: Page, gameId: string): Promise<void> {
  await page.goto(`/games/${gameId}/builds`);
  const button = upload(page).getByRole('button', { name: 'Choose ZIP file' });
  await waitForHydration(button);
  await expect(button).toBeEnabled();
}

async function chooseZip(
  page: Page,
  file: { name: string; mimeType: string; buffer: Buffer } | string,
): Promise<void> {
  const chooser = await clickUntil(
    upload(page).getByRole('button', { name: 'Choose ZIP file' }),
    () => page.waitForEvent('filechooser', { timeout: CLICK_EFFECT_TIMEOUT_MS }),
  );
  await chooser.setFiles(file);
}

async function builds(page: Page, gameId: string): Promise<z.infer<typeof BuildsSchema>['data']> {
  const response = await page.request.get(`/api/v1/admin/games/${gameId}/builds`);
  expect(response.status()).toBe(200);
  return BuildsSchema.parse(await response.json()).data;
}

/** The API calls about upload sessions the page made, as `METHOD path`. */
function watchSessionCalls(page: Page): string[] {
  const calls: string[] = [];
  page.on('request', (request: Request) => {
    const url = new URL(request.url());
    if (url.pathname.includes('/upload-sessions')) {
      calls.push(`${request.method()} ${url.pathname.replace(/^\/api\/v1\/admin/, '')}`);
    }
  });
  return calls;
}

/** The part numbers of the storage `PUT`s the page made, in order. */
function partNumberOf(request: Request): number {
  return Number(new URL(request.url()).searchParams.get('partNumber'));
}

/**
 * A ZIP of `sizeBytes` that does not compress (stored random bytes), so it goes in two 16 MB parts,
 * written to the test's output folder: Playwright takes large files from disk.
 */
async function twoPartZip(path: string): Promise<string> {
  const zip = createZip([
    { path: 'index.html', data: '<!doctype html><title>Big game</title><canvas></canvas>' },
    { path: 'assets/data.bin', data: randomBytes(20 * MB), method: 'store' },
  ]);
  await writeFile(path, zip);
  return path;
}

/** Holds storage's answer to the first `PUT` of part 2 until the test lets it go. */
async function holdSecondPart(page: Page): Promise<{ held: Promise<Route> }> {
  let release: (route: Route) => void = () => undefined;
  const held = new Promise<Route>((resolve) => {
    release = resolve;
  });
  let holding = true;
  await page.route(`${storageOrigin()}/**`, async (route) => {
    if (holding && route.request().method() === 'PUT' && partNumberOf(route.request()) === 2) {
      holding = false;
      release(route);
      return;
    }
    await route.continue();
  });
  return { held };
}

test.afterEach(deleteTestGames);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('a ZIP survives a dropped connection, carries on by itself and becomes a ready build', async ({
  page,
  context,
}) => {
  test.slow();
  const game = await createTestGame(page, `Upload Game ${suffix()}`, []);
  const calls = watchSessionCalls(page);
  const puts: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().startsWith(storageOrigin())) {
      puts.push(request.url());
    }
  });
  // The first part's first try goes nowhere, and the browser goes offline with it.
  let dropped = false;
  await page.route(`${storageOrigin()}/**`, async (route) => {
    if (!dropped && route.request().method() === 'PUT') {
      dropped = true;
      await context.setOffline(true);
      await route.abort('internetdisconnected');
      return;
    }
    await route.continue();
  });

  await openBuilds(page, game.id);
  await expect(upload(page).getByText(/^A \.zip file up to /)).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await chooseZip(page, {
    name: 'html5-minimal.zip',
    mimeType: 'application/zip',
    buffer: fixtureBytes('html5-minimal.zip'),
  });
  await expect(
    upload(page).getByText(
      'The connection dropped. The upload carries on by itself when it is back.',
    ),
  ).toBeVisible({ timeout: RECONNECT_TIMEOUT_MS });
  await expect(upload(page).getByRole('button', { name: 'Resume' })).toBeVisible();

  await context.setOffline(false);
  await expect(upload(page).getByRole('status')).toHaveText(
    '“html5-minimal.zip” is uploaded. The new build is being checked now.',
    { timeout: RECONNECT_TIMEOUT_MS },
  );

  // One session, read again to resume, then completed: the upload carried on rather than starting over.
  const opened = calls.filter((call) => call === 'POST /upload-sessions');
  expect(opened).toHaveLength(1);
  const sessionPath = calls.find((call) => /^GET \/upload-sessions\/[^/]+$/.test(call));
  expect(sessionPath).toBeDefined();
  expect(calls.at(-1)).toMatch(/^POST \/upload-sessions\/[^/]+\/complete$/);
  expect(calls.some((call) => call.startsWith('DELETE'))).toBe(false);
  expect(puts.length).toBeGreaterThanOrEqual(2);

  await expect
    .poll(async () => (await builds(page, game.id)).map(({ status }) => status), {
      timeout: PROCESSED_TIMEOUT_MS,
    })
    .toEqual(['READY']);
  expect((await builds(page, game.id))[0]?.versionNumber).toBe(1);
});

test('a ZIP in two parts pauses with a part on the way and resumes without sending the first again', async ({
  page,
}, testInfo) => {
  test.slow();
  const game = await createTestGame(page, `Pause Game ${suffix()}`, []);
  const zipPath = await twoPartZip(testInfo.outputPath('two-part-game.zip'));
  const parts: number[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().startsWith(storageOrigin())) {
      parts.push(partNumberOf(request));
    }
  });
  const { held } = await holdSecondPart(page);
  await openBuilds(page, game.id);

  await chooseZip(page, zipPath);
  const route = await held;
  // The first part (16 of the 20 MB) has arrived; the second is on the way.
  await expect(upload(page).getByText(/^(79|[89]\d)% · [\d.]+ MB of 20 MB/)).toBeVisible();
  await upload(page).getByRole('button', { name: 'Pause' }).click();
  await expect(upload(page).getByText('Paused. What has arrived is kept.')).toBeVisible();
  await route.abort().catch(() => undefined);

  await upload(page).getByRole('button', { name: 'Resume' }).click();
  await expect(upload(page).getByRole('status')).toHaveText(
    '“two-part-game.zip” is uploaded. The new build is being checked now.',
    { timeout: RECONNECT_TIMEOUT_MS },
  );
  expect(parts).toEqual([1, 2, 2]);
  expect((await builds(page, game.id)).map(({ versionNumber }) => versionNumber)).toEqual([1]);
});

test('cancelling a paused upload deletes its session and makes no build', async ({
  page,
}, testInfo) => {
  test.slow();
  const game = await createTestGame(page, `Cancel Game ${suffix()}`, []);
  const zipPath = await twoPartZip(testInfo.outputPath('cancelled-game.zip'));
  const calls = watchSessionCalls(page);
  const { held } = await holdSecondPart(page);
  await openBuilds(page, game.id);

  await chooseZip(page, zipPath);
  const route = await held;
  await upload(page).getByRole('button', { name: 'Pause' }).click();
  await expect(upload(page).getByText('Paused. What has arrived is kept.')).toBeVisible();
  await route.abort().catch(() => undefined);

  const deleted = page.waitForResponse(
    (response) =>
      response.request().method() === 'DELETE' && response.url().includes('/upload-sessions/'),
  );
  await upload(page).getByRole('button', { name: 'Cancel' }).click();
  expect((await deleted).status()).toBe(204);
  await expect(upload(page).getByRole('status')).toHaveText('Upload cancelled.');
  expect(calls.some((call) => call.endsWith('/complete'))).toBe(false);
  expect(await builds(page, game.id)).toEqual([]);
});

test('a whole folder uploads file by file and becomes a build', async ({ page }) => {
  test.slow();
  const game = await createTestGame(page, `Folder Game ${suffix()}`, []);
  const calls = watchSessionCalls(page);
  await openBuilds(page, game.id);

  const chooser = await clickUntil(
    upload(page).getByRole('button', { name: 'Choose folder' }),
    () => page.waitForEvent('filechooser', { timeout: CLICK_EFFECT_TIMEOUT_MS }),
  );
  await chooser.setFiles(fixturePath('folder-upload'));
  await expect(upload(page).getByRole('status')).toHaveText(
    '“folder-upload” is uploaded. The new build is being checked now.',
    { timeout: RECONNECT_TIMEOUT_MS },
  );
  expect(calls.filter((call) => call === 'POST /upload-sessions')).toHaveLength(1);
  await expect
    .poll(async () => (await builds(page, game.id)).map(({ status }) => status), {
      timeout: PROCESSED_TIMEOUT_MS,
    })
    .toEqual(['READY']);
});

test('a file that is not a ZIP is refused before anything is sent', async ({ page }) => {
  const game = await createTestGame(page, `Refused Game ${suffix()}`, []);
  const calls = watchSessionCalls(page);
  await openBuilds(page, game.id);
  await chooseZip(page, {
    name: 'game.rar',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('not a zip'),
  });
  await expect(upload(page).getByRole('alert')).toHaveText(
    "“game.rar” is not a ZIP file. Choose a .zip file, or choose the game's folder.",
  );
  expect(calls).toEqual([]);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
