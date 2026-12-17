/**
 * P2-AD-11: the game editor's shell in a real browser, against the real API. A game's address opens its
 * first tab; the header shows the title, address and status; each tab is its own address, marked in the
 * tab bar and the breadcrumbs, with a warning dot where the game misses what publishing needs; Back
 * returns to the tab before. A published game links to its page on the website. Without `games.edit`, and for a game in the bin, the editor says it is read
 * only. A game that does not exist shows not-found. axe passes on each.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { csrfToken } from './support/categories';
import { createTestGame, deleteTestGames, markTestGamePublished } from './support/games';
import { waitForHydration } from './support/hydration';
import { requiredEnv } from './support/test-env';
import { ADMIN_TEST_ORIGIN } from './support/test-servers';

function suffix(): string {
  return randomBytes(3).toString('hex');
}

const tabBar = (page: Page) => page.getByRole('navigation', { name: 'Game sections' });
const trail = (page: Page) => page.getByRole('navigation', { name: 'Breadcrumb' });

async function expectNoAxeViolations(page: Page): Promise<void> {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

test.afterEach(deleteTestGames);

test.describe('with games.edit', () => {
  test.beforeEach(async ({ context }) => {
    await signInThroughApi(context, await createTestAdmin());
  });

  test('a game opens on its first tab, and each tab is its own address', async ({ page }) => {
    const id = suffix();
    const game = await createTestGame(page, `Editor Game ${id}`, []);

    await page.goto(`/games/${game.id}`);
    await expect(page).toHaveURL(`/games/${game.id}/basic`);
    await expect(page.getByRole('heading', { level: 1, name: `Editor Game ${id}` })).toBeVisible();
    await waitForHydration(page.getByRole('main'));
    await expect(page.getByText(`/games/${game.slug}`, { exact: true })).toBeVisible();
    await expect(page.getByText('Draft', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: /View on site/ })).toHaveCount(0);
    await expect(page.getByText(/read only|Edit games permission|in the bin/)).toHaveCount(0);

    // A new draft misses its descriptions, images, devices, orientation and build: every tab has the dot.
    const basic = tabBar(page).getByRole('link', {
      name: 'Basic (missing required information)',
    });
    const media = tabBar(page).getByRole('link', {
      name: 'Media (missing required information)',
    });
    const configuration = tabBar(page).getByRole('link', {
      name: 'Game configuration (missing required information)',
    });
    const builds = tabBar(page).getByRole('link', {
      name: 'Builds (missing required information)',
    });
    await expect(basic).toHaveAttribute('aria-current', 'page');
    await expect(media).not.toHaveAttribute('aria-current', 'page');
    await expect(configuration).not.toHaveAttribute('aria-current', 'page');
    await expect(builds).not.toHaveAttribute('aria-current', 'page');
    await expect(trail(page).getByRole('link', { name: 'Games', exact: true })).toHaveAttribute(
      'href',
      '/games',
    );
    await expect(trail(page).getByRole('link', { name: `Editor Game ${id}` })).toBeVisible();
    await expect(trail(page).getByText('Basic', { exact: true })).toBeVisible();
    await expect(page.getByRole('form', { name: 'Basic' })).toBeVisible();

    await configuration.click();
    await expect(page).toHaveURL(`/games/${game.id}/configuration`);
    await expect(configuration).toHaveAttribute('aria-current', 'page');
    await expect(trail(page).getByText('Game configuration', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('form', { name: 'Game setup' }).getByRole('radio', { name: /ZIP upload/ }),
    ).toBeChecked();
    await expectNoAxeViolations(page);

    await builds.click();
    await expect(page).toHaveURL(`/games/${game.id}/builds`);
    await expect(builds).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('region', { name: 'Builds' })).toContainText('None yet');
    await expect(trail(page).getByText('Builds')).toBeVisible();
    await expectNoAxeViolations(page);

    await page.goBack();
    await expect(page).toHaveURL(`/games/${game.id}/configuration`);
    await expect(configuration).toHaveAttribute('aria-current', 'page');
  });

  test('a published game links to its page on the website, in a new tab', async ({ page }) => {
    const game = await createTestGame(page, `Live Game ${suffix()}`, []);
    await markTestGamePublished(game.id);

    await page.goto(`/games/${game.id}/builds`);
    await expect(page.getByText('Published', { exact: true })).toBeVisible();
    const view = page.getByRole('link', { name: 'View on site (opens in a new tab)' });
    await expect(view).toHaveAttribute(
      'href',
      `${new URL(requiredEnv('WEB_ORIGIN')).origin}/games/${game.slug}`,
    );
    await expect(view).toHaveAttribute('target', '_blank');
    await expectNoAxeViolations(page);
  });

  test('a game in the bin is shown read only', async ({ page }) => {
    const id = suffix();
    const game = await createTestGame(page, `Binned Game ${id}`, []);
    const binned = await page.request.delete(`/api/v1/admin/games/${game.id}`, {
      headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
    });
    expect(binned.status()).toBe(204);

    await page.goto(`/games/${game.id}/builds`);
    await expect(page.getByRole('heading', { level: 1, name: `Binned Game ${id}` })).toBeVisible();
    await expect(
      page.getByText('This game is in the bin, so it cannot be changed. Restore it first.'),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('a game that does not exist shows not-found', async ({ page }) => {
    for (const gameId of ['01900000-0000-7000-8000-000000000000', 'not-a-game']) {
      await page.goto(`/games/${gameId}/configuration`);
      await expect(
        page.getByRole('heading', { level: 1, name: 'This game does not exist' }),
      ).toBeVisible();
      await expect(tabBar(page)).toHaveCount(0);
    }
    await expectNoAxeViolations(page);
  });
});

test('without games.edit the editor shows the game read only and says why', async ({
  page,
  context,
}) => {
  await signInThroughApi(context, await createTestAdmin());
  const game = await createTestGame(page, `Viewed Game ${suffix()}`, []);
  await context.clearCookies();
  await signInThroughApi(context, await createTestAdmin({ roles: ['analytics-viewer'] }));

  try {
    await page.goto(`/games/${game.id}`);
    await expect(page).toHaveURL(`/games/${game.id}/basic`);
    await expect(
      page.getByText(
        'You can look at this game but not change it: that needs the Edit games permission.',
      ),
    ).toBeVisible();
    // Every tab, the Advertising (P5-AD-07) and Analytics (P7-AD-05, analytics.view) tabs included.
    await expect(tabBar(page).getByRole('link')).toHaveCount(9);
    await expectNoAxeViolations(page);
  } finally {
    // The super admin bins it after the test, even when the test fails.
    await context.clearCookies();
    await signInThroughApi(context, await createTestAdmin());
  }
});
