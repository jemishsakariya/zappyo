/**
 * P5-AD-11: the advertising screens in a real browser, against the real API. No screen of the panel loads
 * an ad provider's script or asks an ad host for anything (kyp/adminpanel/security.md section 9), every
 * screen reads its data without an error and passes axe, and an Advertising Manager, who cannot edit
 * games, turns one game's ads off on its Advertising tab.
 */
import { randomBytes } from 'node:crypto';

import type { Page } from '@playwright/test';

import { axeViolations, expect, test } from './support/fixtures';
import { createTestGame, deleteTestGames } from './support/games';
import { waitForHydration } from './support/hydration';

/** The hosts Google's ad scripts and ad requests come from. None may be reached from the panel. */
const AD_HOSTS =
  /googlesyndication\.com|doubleclick\.net|googletagservices\.com|googleadservices\.com|adservice\.google|imasdk\.googleapis\.com|adtrafficquality\.google/;

type Screen = { route: string; heading: string | null };

const ADS_SCREENS: readonly Screen[] = [
  { route: '/ads', heading: 'Advertising' },
  { route: '/ads/providers', heading: 'Ad providers' },
  { route: '/ads/placements', heading: 'Placements' },
  { route: '/ads/units', heading: 'Ad units' },
  { route: '/ads/campaigns', heading: 'Campaigns' },
  { route: '/ads/settings', heading: 'Ad rules' },
  { route: '/ads/ads-txt', heading: 'ads.txt' },
  { route: '/ads/consent', heading: 'Consent' },
  { route: '/ads/reports', heading: 'Ad reports' },
];

/** Every address the page asked for, from its first navigation on. */
function recordRequests(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (request) => {
    seen.push(request.url());
  });
  return seen;
}

/** Waits until the screen has its data: the heading shown and nothing loading. */
async function waitForScreen(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

/** The `src` of every script element on the page. */
function scriptSources(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('script[src]')].map((script) => script.getAttribute('src') ?? ''),
  );
}

test.afterEach(deleteTestGames);

test('no advertising screen loads an ad script or reaches an ad host, and each reads its data', async ({
  page,
  signInAs,
}) => {
  // A game too, so its Advertising tab is checked the same way.
  await signInAs({ roles: ['advertising-manager', 'game-manager'], twoFactor: true });
  const game = await createTestGame(page, `Ads screens ${randomBytes(3).toString('hex')}`, []);
  const requests = recordRequests(page);
  const screens: Screen[] = [
    ...ADS_SCREENS,
    { route: `/games/${game.id}/advertising`, heading: null },
  ];

  for (const screen of screens) {
    await page.goto(screen.route);
    await waitForScreen(page);
    if (screen.heading !== null) {
      await expect(page.getByRole('heading', { level: 1 }), screen.route).toHaveText(
        screen.heading,
      );
    }
    // The data was read and matched the shared contracts: no error state.
    await expect(page.getByRole('button', { name: /Try again/ }), screen.route).toHaveCount(0);
    for (const source of await scriptSources(page)) {
      expect(source, `${screen.route} script`).not.toMatch(AD_HOSTS);
      expect(new URL(source, page.url()).origin, `${screen.route} script`).toBe(
        new URL(page.url()).origin,
      );
    }
    expect(await axeViolations(page), screen.route).toEqual([]);
  }

  expect(requests.length).toBeGreaterThan(0);
  expect(requests.filter((url) => AD_HOSTS.test(new URL(url).host))).toEqual([]);
});

const READ_ONLY = /You can look at this game/;

test('an Advertising Manager turns one game’s ads off on its Advertising tab', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['game-manager'] });
  const game = await createTestGame(page, `Ads tab ${randomBytes(3).toString('hex')}`, []);

  try {
    await signInAs({ roles: ['advertising-manager'], twoFactor: true });
    await page.goto(`/games/${game.id}/advertising`);
    const form = page.getByRole('form', { name: 'Advertising' });
    await expect(form).toBeVisible();
    await waitForHydration(form);
    // The other tabs are read only for this role; this one is not.
    await expect(page.getByText(READ_ONLY)).toHaveCount(0);
    const toggle = form.getByRole('switch', { name: 'Show ads on this game' });
    await expect(toggle).toBeChecked();
    await toggle.click();
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(
      page.getByText('Advertising saved. The website updates within a few seconds.'),
    ).toBeVisible();

    const saved = await page.request.get(`/api/v1/admin/games/${game.id}/ads`);
    expect(saved.status()).toBe(200);
    expect(await saved.json()).toMatchObject({ data: { isAdsEnabled: false } });

    await page.reload();
    await expect(
      page.getByRole('form', { name: 'Advertising' }).getByRole('switch', {
        name: 'Show ads on this game',
      }),
    ).not.toBeChecked();

    // The Basic tab stays read only for an Advertising Manager.
    await page.goto(`/games/${game.id}/basic`);
    await expect(
      page.getByText(
        'You can look at this game but not change it: that needs the Edit games permission.',
      ),
    ).toBeVisible();
  } finally {
    // The game is moved to the bin (afterEach) by a role that may.
    await signInAs({ roles: ['game-manager'] });
  }
});
