/**
 * P8-AD-04: every main screen fits the width it is shown at. Run in the desktop project on every pull
 * request, and in the tablet and phone projects with the other main flows (playwright.config.ts): no
 * screen of the panel may scroll sideways (a wide table scrolls inside its own box), and the heading of
 * each screen is in view. Item screens are shown with a game and a submission of the demo catalogue when
 * there is one. Under 768 px the build upload says a desktop is recommended (P8-AD-13), and not above.
 */
import { randomBytes } from 'node:crypto';

import type { Page } from '@playwright/test';

import { expect, test } from './support/fixtures';
import { createTestGame, deleteTestGames } from './support/games';
import { PANEL_ROUTES } from './support/panel-routes';

test.afterEach(deleteTestGames);

/** Every screen without an id in its address, plus the gallery's sample building blocks. */
const SCREENS = [
  ...new Set(PANEL_ROUTES.map((row) => row.route).filter((route) => !route.includes(':'))),
];

/** The tabs of the game editor, shown for one game of the catalogue. */
const GAME_TABS = [
  'basic',
  'media',
  'configuration',
  'content',
  'seo',
  'publication',
  'builds',
  'advertising',
  'analytics',
];

/** How far the page scrolls sideways (0 when it fits). */
async function sidewaysOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

/** The id of the first item a list answer of the API holds, if any. */
async function firstId(page: Page, path: string): Promise<string | null> {
  const response = await page.request.get(path);
  expect(response.status(), path).toBe(200);
  const body: unknown = await response.json();
  if (typeof body !== 'object' || body === null || !('data' in body) || !Array.isArray(body.data)) {
    return null;
  }
  const list: unknown[] = body.data;
  const [first] = list;
  return typeof first === 'object' &&
    first !== null &&
    'id' in first &&
    typeof first.id === 'string'
    ? first.id
    : null;
}

/** Opens each path and checks that it fits the width. */
async function expectEachToFit(page: Page, paths: readonly string[]): Promise<void> {
  const tooWide: Record<string, number> = {};
  for (const path of paths) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first(), path).toBeVisible();
    await expect(page.locator('[aria-busy="true"]'), path).toHaveCount(0);
    const overflow = await sidewaysOverflow(page);
    if (overflow > 0) {
      tooWide[path] = overflow;
    }
  }
  expect(tooWide, 'screens that scroll sideways, by how many pixels').toEqual({});
}

test('no list or settings screen scrolls sideways', async ({ page, signInAs }) => {
  test.setTimeout(240_000);
  await signInAs({ roles: ['super-admin'] });
  await expectEachToFit(
    page,
    SCREENS.filter((route) => route !== '/internal/gallery'),
  );
});

test('a game’s editor tabs and a submission do not scroll sideways', async ({ page, signInAs }) => {
  test.setTimeout(120_000);
  await signInAs({ roles: ['super-admin'] });
  const paths: string[] = [];
  const gameId = await firstId(page, '/api/v1/admin/games?page=1&pageSize=1');
  if (gameId !== null) {
    paths.push(...GAME_TABS.map((tab) => `/games/${gameId}/${tab}`));
  }
  const submissionId = await firstId(page, '/api/v1/admin/submissions?page=1&pageSize=1');
  if (submissionId !== null) {
    paths.push(`/submissions/${submissionId}`);
  }
  test.skip(paths.length === 0, 'The catalogue has no game and no submission (run pnpm db:seed).');
  await expectEachToFit(page, paths);
});

test('the build upload says a desktop is recommended only under 768 px (P8-AD-13)', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['super-admin'] });
  const game = await createTestGame(page, `Phone Note Game ${randomBytes(3).toString('hex')}`, []);
  await page.goto(`/games/${game.id}/builds`);
  const upload = page.getByRole('group', { name: 'Upload a build' });
  await expect(upload.getByRole('button', { name: 'Choose ZIP file' })).toBeEnabled();

  // In the page at every width; CSS shows it only under the `md` width.
  const note = upload.getByText('A desktop is recommended for this.');
  await expect(note).toHaveCount(1);
  const width = page.viewportSize()?.width ?? 0;
  if (width < 768) {
    await expect(note).toBeVisible();
  } else {
    await expect(note).toBeHidden();
  }
});
