/**
 * P7-AD-06, P7-AD-09 and P7-AD-10 in a real browser, against the real API, storage and worker: the audit
 * log narrows by action in the URL and opens an entry; the jobs screen shows a card per queue and narrows
 * the jobs by state; a failed build is listed in Failed uploads with its reason, retried from there and
 * becomes ready, and its job opens in the drawer without its payload; the storage page shows the newest
 * measurement and offers no clean-up button. axe passes on each screen.
 */
import { randomBytes } from 'node:crypto';

import type { Page } from '@playwright/test';
import { fixtureBytes } from '@zappyo/test-fixtures';
import pg from 'pg';
import { z } from 'zod';

import { axeViolations, expect, test } from './support/fixtures';
import { createTestGame, deleteTestGames } from './support/games';
import { CLICK_EFFECT_TIMEOUT_MS, clickUntil, waitForHydration } from './support/hydration';
import { requiredEnv } from './support/test-env';

/** The worker scans and unpacks the build; on a busy machine that takes a while. */
const PROCESSED_TIMEOUT_MS = 90_000;

function suffix(): string {
  return randomBytes(3).toString('hex');
}

/** Runs SQL on the test database. */
async function withDatabase<T>(work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

test.afterEach(deleteTestGames);

test('the audit log narrows by action in the URL and opens an entry', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['administrator'] });
  await page.goto('/system/audit-log');
  await expect(page.getByRole('heading', { level: 1, name: 'Audit log' })).toBeVisible();
  const action = page.getByRole('combobox', { name: 'Action' });
  await waitForHydration(action);
  // Signing in is itself an entry, so the list is never empty.
  await action.selectOption('auth.login.succeeded');
  await expect(page).toHaveURL(/action=auth\.login\.succeeded/);
  const table = page.getByRole('table', { name: 'Audit log' });
  await expect(table.getByRole('row').nth(1)).toContainText('Auth: login succeeded');
  expect(await axeViolations(page)).toEqual([]);

  await table.getByRole('row').nth(1).getByRole('button').first().click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toContainText('auth.login.succeeded');
  await expect(drawer).not.toContainText(/\bIP\b/);
  expect(await axeViolations(page)).toEqual([]);
});

const BuildsSchema = z.object({
  data: z.array(z.object({ id: z.string(), status: z.string() })),
});

async function buildsOf(page: Page, gameId: string): Promise<z.infer<typeof BuildsSchema>['data']> {
  const response = await page.request.get(`/api/v1/admin/games/${gameId}/builds`);
  expect(response.status()).toBe(200);
  return BuildsSchema.parse(await response.json()).data;
}

/** Uploads a test build from the fixtures on the game's Builds tab. */
async function uploadBuild(page: Page, gameId: string): Promise<void> {
  const name = 'html5-no-index.zip';
  await page.goto(`/games/${gameId}/builds`);
  const upload = page.getByRole('group', { name: 'Upload a build' });
  const button = upload.getByRole('button', { name: 'Choose ZIP file' });
  await waitForHydration(button);
  await expect(button).toBeEnabled();
  const chooser = await clickUntil(button, () =>
    page.waitForEvent('filechooser', { timeout: CLICK_EFFECT_TIMEOUT_MS }),
  );
  await chooser.setFiles({ name, mimeType: 'application/zip', buffer: fixtureBytes(name) });
  await expect(upload.getByRole('status')).toHaveText(
    `“${name}” is uploaded. The new build is being checked now.`,
  );
}

test('the jobs screen shows each queue and narrows the jobs by state', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['game-manager'] });
  await page.goto('/system/jobs');
  await expect(page.getByRole('heading', { level: 1, name: 'Jobs' })).toBeVisible();
  for (const queue of [
    'Game processing',
    'Media processing',
    'Email',
    'Analytics',
    'Maintenance',
  ]) {
    await expect(page.getByRole('region', { name: queue })).toContainText('Waiting');
  }
  const state = page.getByRole('combobox', { name: 'State' });
  await waitForHydration(state);
  await state.selectOption('COMPLETED');
  await expect(page).toHaveURL(/state=COMPLETED/);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  expect(await axeViolations(page)).toEqual([]);
});

test('a failed build is listed with its reason, retried from Failed uploads and becomes ready', async ({
  page,
  signInAs,
}) => {
  test.slow();
  await signInAs({ roles: ['game-manager'] });
  const title = `Failed Upload ${suffix()}`;
  const game = await createTestGame(page, title, []);
  await uploadBuild(page, game.id);
  await expect
    .poll(async () => (await buildsOf(page, game.id))[0]?.status, {
      timeout: PROCESSED_TIMEOUT_MS,
    })
    .toBe('FAILED');
  const buildId = (await buildsOf(page, game.id))[0]?.id ?? '';

  // A missing start file needs the build's own page. Make it a passing failure with its start file set,
  // as a scanner that did not answer would leave it, so trying again can work.
  await withDatabase((client) =>
    client.query(
      `update game_builds set error_code = 'PROCESSING_ERROR', entry_point = 'menu.html'
       where id = $1`,
      [buildId],
    ),
  );

  await page.goto('/system/jobs/failed-uploads');
  await expect(page.getByRole('heading', { level: 1, name: 'Jobs' })).toBeVisible();
  const row = page.getByRole('row').filter({ has: page.getByRole('link', { name: title }) });
  await expect(row).toContainText('Something went wrong while processing the build.');
  await expect(row.getByRole('link', { name: 'Version 1' })).toHaveAttribute(
    'href',
    `/games/${game.id}/builds/${buildId}`,
  );
  expect(await axeViolations(page)).toEqual([]);

  const menu = row.getByRole('button', { name: `Actions for ${title}, version 1` });
  await waitForHydration(menu);
  await menu.click();
  await page.getByRole('menuitem', { name: 'Retry' }).click();
  const dialog = page.getByRole('alertdialog', { name: `Retry ${title}, version 1?` });
  await dialog.getByRole('button', { name: 'Retry build' }).click();
  await expect(page.getByText(`${title}, version 1 queued again`)).toBeVisible();
  await expect(page.getByRole('link', { name: title })).toHaveCount(0);
  await expect
    .poll(async () => (await buildsOf(page, game.id))[0]?.status, {
      timeout: PROCESSED_TIMEOUT_MS,
    })
    .toBe('READY');

  // The build's job opens in the drawer with the build it works on, and never its data.
  await page.goto(`/system/jobs?queue=game-processing&open=process-build.${buildId}`);
  const drawer = page.getByRole('dialog', { name: 'Process build' });
  await expect(drawer).toContainText(`process-build.${buildId}`);
  await expect(drawer.getByRole('region', { name: 'Works on' })).toContainText(buildId);
  await expect(drawer).toContainText('A job’s data is never shown here');
  await expect(drawer).not.toContainText('storagePrefix');
  expect(await axeViolations(page)).toEqual([]);
});

test('an admin without builds.upload sees failed uploads but no Retry', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['analytics-viewer'] });
  await page.goto('/system/jobs/failed-uploads');
  await expect(page.getByRole('heading', { level: 1, name: 'Jobs' })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  const menus = page.getByRole('button', { name: /^Actions for / });
  if ((await menus.count()) > 0) {
    await waitForHydration(menus.first());
    await menus.first().click();
    await expect(page.getByRole('menuitem', { name: 'Open the build' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Retry' })).toHaveCount(0);
  } else {
    await expect(page.getByText('No failed uploads')).toBeVisible();
  }
});

/** A measurement far in the future, so it is the newest; removed after the test. */
const SNAPSHOT_DATE = '2999-12-31';

test('the storage page shows the newest measurement and offers no clean-up button', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['administrator'] });
  const tag = suffix();
  const gameId = '01900000-0000-7000-8000-0000000000aa';
  const gameRef = { id: gameId, title: `Storage Game ${tag}`, slug: `storage-game-${tag}` };
  await withDatabase((client) =>
    client.query(
      `insert into storage_usage_snapshots (id, date, measured_at, total_bytes, buckets, biggest_games,
                                            inactive_builds, temporary_bytes, temporary_file_count)
       values (uuidv7(), $1, now(), $2, $3, $4, $5, 2048, 3)
       on conflict (date) do update set biggest_games = excluded.biggest_games`,
      [
        SNAPSHOT_DATE,
        3 * 1024 ** 3,
        JSON.stringify([
          { bucket: 'quarantine', bytes: 1024 ** 2, objectCount: 1 },
          { bucket: 'games', bytes: 2 * 1024 ** 3, objectCount: 900 },
          { bucket: 'media', bytes: 1024 ** 3 - 1024 ** 2, objectCount: 400 },
        ]),
        JSON.stringify([{ game: gameRef, bytes: 1536 * 1024 ** 2, buildCount: 4 }]),
        JSON.stringify({
          builds: [
            {
              id: '01900000-0000-7000-8000-0000000000ab',
              game: gameRef,
              versionNumber: 1,
              bytes: 300 * 1024 ** 2,
              createdAt: '2026-10-01T09:00:00.000Z',
            },
          ],
          count: 1,
          bytes: 300 * 1024 ** 2,
        }),
      ],
    ),
  );
  try {
    await page.goto('/system/storage');
    await expect(page.getByRole('heading', { level: 1, name: 'Storage' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Space used' })).toContainText('Total used3 GB');
    await expect(page.getByRole('region', { name: 'Biggest games' })).toContainText(
      `Storage Game ${tag}`,
    );
    await expect(page.getByRole('region', { name: 'Inactive builds to clean' })).toContainText(
      '1 build will be cleaned, freeing 300 MB.',
    );
    await expect(page.getByRole('region', { name: 'Temporary files' })).toContainText(
      '2 KB in 3 files.',
    );
    await expect(page.getByRole('button', { name: /clean/i })).toHaveCount(0);
    expect(await axeViolations(page)).toEqual([]);
  } finally {
    await withDatabase((client) =>
      client.query('delete from storage_usage_snapshots where date = $1', [SNAPSHOT_DATE]),
    );
  }
});
