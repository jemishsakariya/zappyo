/**
 * P2-AD-17: the build status panel and the build detail page in a real browser, against the real API,
 * storage and worker. An uploaded build is followed on the Builds tab until it is ready, and its page shows
 * the detection, the safety checks and the log. A build without `index.html` asks for the start file and
 * becomes ready once it is set and retried. A rejected build offers no Retry, only a new upload and the log.
 * axe passes on the tab and on the build's page.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';
import { fixtureBytes, type FixtureName } from '@zappyo/test-fixtures';
import { z } from 'zod';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { createTestGame, deleteTestGames } from './support/games';
import { CLICK_EFFECT_TIMEOUT_MS, clickUntil, waitForHydration } from './support/hydration';

/** The worker scans and unpacks the build; on a busy machine that takes a while. */
const PROCESSED_TIMEOUT_MS = 90_000;

const BuildsSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      status: z.string(),
      entryPoint: z.string().nullable(),
    }),
  ),
});

function suffix(): string {
  return randomBytes(3).toString('hex');
}

const upload = (page: Page) => page.getByRole('group', { name: 'Upload a build' });
const panel = (page: Page) => page.getByRole('region', { name: 'Version 1' });

async function builds(page: Page, gameId: string): Promise<z.infer<typeof BuildsSchema>['data']> {
  const response = await page.request.get(`/api/v1/admin/games/${gameId}/builds`);
  expect(response.status()).toBe(200);
  return BuildsSchema.parse(await response.json()).data;
}

/** Opens the Builds tab and uploads a test build from the fixtures. */
async function uploadFixture(page: Page, gameId: string, name: FixtureName): Promise<void> {
  await page.goto(`/games/${gameId}/builds`);
  const button = upload(page).getByRole('button', { name: 'Choose ZIP file' });
  await waitForHydration(button);
  await expect(button).toBeEnabled();
  const chooser = await clickUntil(button, () =>
    page.waitForEvent('filechooser', { timeout: CLICK_EFFECT_TIMEOUT_MS }),
  );
  await chooser.setFiles({ name, mimeType: 'application/zip', buffer: fixtureBytes(name) });
  await expect(upload(page).getByRole('status')).toHaveText(
    `“${name}” is uploaded. The new build is being checked now.`,
  );
}

test.afterEach(deleteTestGames);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('an uploaded build is followed until it is ready, and its page shows what was found', async ({
  page,
}) => {
  test.slow();
  const game = await createTestGame(page, `Status Game ${suffix()}`, []);
  await uploadFixture(page, game.id, 'html5-minimal.zip');

  await expect(panel(page)).toBeVisible();
  await expect(panel(page).getByText('This version is ready.')).toBeVisible({
    timeout: PROCESSED_TIMEOUT_MS,
  });
  await expect(panel(page).getByRole('list', { name: 'Build steps' })).toHaveText(
    /Uploaded \(done\).*Queued \(done\).*Security scan \(done\).*Processing files \(done\).*Ready \(done\)/,
  );
  await expect(panel(page).getByText('index.html')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  const [build] = await builds(page, game.id);
  await panel(page).getByRole('link', { name: 'View the build’s details' }).click();
  await expect(page).toHaveURL(`/games/${game.id}/builds/${build?.id ?? ''}`);
  const trail = page.getByRole('navigation', { name: 'Breadcrumb' });
  await expect(trail.getByText('Build details')).toBeVisible();
  await expect(trail.getByRole('link', { name: 'Builds' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Version 1' })).toBeVisible();
  const scan = page.getByRole('region', { name: 'Safety checks' });
  await expect(scan.getByText('Clean')).toBeVisible();
  const log = page.getByRole('list', { name: 'Processing log' });
  await expect(log.getByRole('listitem').first()).toBeVisible();
  expect(await log.getByRole('listitem').count()).toBeGreaterThan(2);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.getByRole('link', { name: 'All builds' }).click();
  await expect(page).toHaveURL(`/games/${game.id}/builds`);
});

test('a build without index.html asks for the start file, then becomes ready with it', async ({
  page,
}) => {
  test.slow();
  const game = await createTestGame(page, `Start File Game ${suffix()}`, []);
  await uploadFixture(page, game.id, 'html5-no-index.zip');

  await expect(panel(page).getByText('This build could not be processed.')).toBeVisible({
    timeout: PROCESSED_TIMEOUT_MS,
  });
  await expect(panel(page).getByText(/We could not find the game's start file/)).toBeVisible();
  await expect(panel(page).getByRole('button', { name: 'Retry', exact: true })).toHaveCount(0);
  const form = panel(page).getByRole('form', { name: 'Set the start file' });
  await form.getByRole('combobox', { name: 'Start file' }).selectOption('menu.html');
  await form.getByRole('button', { name: 'Set start file and retry' }).click();

  await expect(panel(page).getByText('This version is ready.')).toBeVisible({
    timeout: PROCESSED_TIMEOUT_MS,
  });
  await expect(panel(page).getByText('menu.html')).toBeVisible();
  const [build] = await builds(page, game.id);
  expect(build).toMatchObject({ status: 'READY', entryPoint: 'menu.html' });
});

test('a rejected build offers no Retry, only a new upload and its log', async ({ page }) => {
  test.slow();
  const game = await createTestGame(page, `Rejected Game ${suffix()}`, []);
  await uploadFixture(page, game.id, 'evil-path-traversal.zip');

  await expect(
    panel(page).getByText('This build failed a security check and cannot be used.'),
  ).toBeVisible({ timeout: PROCESSED_TIMEOUT_MS });
  await expect(panel(page).getByText('The archive contains unsafe content.')).toBeVisible();
  await expect(panel(page).getByRole('button')).toHaveCount(0);
  await expect(panel(page).getByRole('link', { name: 'Upload a different build' })).toHaveAttribute(
    'href',
    `/games/${game.id}/builds#build-upload`,
  );
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await panel(page).getByRole('link', { name: 'Show log' }).click();
  await expect(page).toHaveURL(new RegExp(`/games/${game.id}/builds/[^/]+#build-log$`));
  await expect(page.getByRole('list', { name: 'Processing log' })).toBeVisible();
});
