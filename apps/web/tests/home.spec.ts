/**
 * P3-FE-04: the homepage draws the sections admins arrange. The tests give the homepage a layout of their
 * own (hand-picked games with fixed titles), so what they see does not depend on other tests' games; they
 * put the saved layout back at the end.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { devices, type Page } from '@playwright/test';

import { expect, test } from './support/csp-test';
import {
  createHomeContent,
  moveSection,
  refreshHomepage,
  removeHomeContent,
  replaceHomepage,
  restoreHomepage,
  type HomeContent,
  type SavedHomepage,
  type SectionSpec,
} from './support/homepage-state';
import { unstickHeader } from './support/screenshots';
import {
  openSubmissions,
  restoreSubmissions,
  saveSubmissions,
  type SavedSubmissions,
} from './support/submissions-state';
import { smallTargets } from './support/tap-targets';

const THEMES = ['dark', 'light'] as const;

/** The one project these tests run in; the phone screenshots use a phone-sized context of their own. */
const ONLY_PROJECT = 'Desktop Chromium';

const INTRO_TITLE = 'Free online games. No downloads, no installs.';

/** The visible headings of the layout below, top to bottom (the hero has no section heading). */
const HEADINGS_IN_ORDER = [
  'Trending now',
  'New this week',
  'Popular categories',
  'Most played',
  INTRO_TITLE,
  'Make games?',
];

function layoutFor(content: HomeContent): SectionSpec[] {
  const ids = content.games.map((game) => game.id);
  return [
    {
      key: 'test-featured',
      title: 'Featured',
      type: 'FEATURED',
      settings: { source: 'MANUAL', label: 'Game of the week' },
      gameIds: ids.slice(0, 5),
    },
    { key: 'test-continue', title: 'Continue playing', type: 'RECENTLY_PLAYED' },
    {
      key: 'test-trending',
      title: 'Trending now',
      type: 'TRENDING',
      settings: { source: 'MANUAL', largeTilePositions: [1], chipCount: 4, limit: 12 },
      gameIds: ids,
    },
    { key: 'test-ad', title: 'Advertisement', type: 'AD_SLOT' },
    {
      key: 'test-new',
      title: 'New this week',
      type: 'NEW',
      settings: { source: 'MANUAL' },
      gameIds: ids.slice(5),
    },
    {
      key: 'test-hidden',
      title: 'Hidden picks',
      type: 'MANUAL',
      isVisible: false,
      gameIds: ids.slice(0, 3),
    },
    { key: 'test-categories', title: 'Popular categories', type: 'CATEGORIES' },
    {
      key: 'test-most-played',
      title: 'Most played',
      type: 'MOST_PLAYED',
      settings: { source: 'MANUAL', limit: 5 },
      gameIds: ids.slice(0, 5),
    },
    {
      key: 'test-intro',
      title: INTRO_TITLE,
      type: 'SEO_TEXT',
      settings: {
        bodyHtml:
          '<p>Every game here runs in your browser on desktop, tablet and phone. Pick a game, press ' +
          'play, and it loads in seconds.</p>',
      },
    },
    { key: 'test-developer', title: 'Make games?', type: 'DEVELOPER_CTA' },
  ];
}

/**
 * The hero game's thumbnail is a media record whose file was never uploaded. The browser is answered with
 * the site's own icon instead, so the image loads the same way on every run.
 */
const STAND_IN_IMAGE = readFileSync(
  path.join(import.meta.dirname, '../public/brand/zappyo-icon.webp'),
);

async function openHome(page: Page, theme?: (typeof THEMES)[number]): Promise<void> {
  await page.route('**/media/tests/home-*/**', (route) =>
    route.fulfill({ contentType: 'image/webp', body: STAND_IN_IMAGE }),
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  if (theme !== undefined) {
    await page.evaluate((name) => {
      document.documentElement.dataset.theme = name;
    }, theme);
  }
  await page.evaluate(() => document.fonts.ready);
  // Every image has finished loading.
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('main img')).every(
      (image) => image instanceof HTMLImageElement && image.complete,
    ),
  );
}

async function sectionHeadings(page: Page): Promise<string[]> {
  return page.getByRole('main').locator('h2').allTextContents();
}

test.describe('the homepage', () => {
  // These tests replace the shared homepage, so they run one at a time in one project only.
  test.describe.configure({ mode: 'serial' });

  let content: HomeContent | undefined;
  let saved: SavedHomepage | undefined;
  let savedSubmissions: SavedSubmissions | undefined;

  test.beforeAll(async ({ request }, testInfo) => {
    // Skipping here, before anything is written, also keeps the other projects' hooks from running.
    test.skip(testInfo.project.name !== ONLY_PROJECT, `${ONLY_PROJECT} only.`);
    content = await createHomeContent();
    saved = await replaceHomepage(layoutFor(content));
    // The developer block shows only while submissions are open (P6-FE-06); the closed homepage is
    // tested in site-wide/submissions-closed.spec.ts.
    savedSubmissions = await saveSubmissions();
    await openSubmissions(request);
    await refreshHomepage(request);
  });

  test.afterAll(async ({ request }) => {
    if (content === undefined) {
      return;
    }
    if (saved !== undefined) {
      await restoreHomepage(saved);
    }
    if (savedSubmissions !== undefined) {
      await restoreSubmissions(request, savedSubmissions);
    }
    await removeHomeContent(content);
    await refreshHomepage(request);
  });

  test('shows the visible sections in the order admins set, with their titles', async ({
    page,
  }) => {
    await openHome(page);
    await expect(page.getByRole('region', { name: 'Featured' })).toBeVisible();
    expect(await sectionHeadings(page)).toEqual(HEADINGS_IN_ORDER);
  });

  test('leaves out a hidden section and an empty "Continue playing"', async ({ page }) => {
    await openHome(page);
    await expect(page.getByText('Hidden picks')).toHaveCount(0);
    await expect(page.getByText('Continue playing')).toHaveCount(0);
  });

  test('draws nothing for the ad section while its placement is off: no label, no space (P5-FE-04)', async ({
    page,
  }) => {
    // The base seed keeps every placement off; tests/site-wide/ads.spec.ts turns them on.
    await openHome(page);
    await expect(page.locator('[data-ad-placement]')).toHaveCount(0);
    await expect(page.getByText('Advertisement', { exact: true })).toHaveCount(0);
  });

  test('"Continue playing" shows the games this device played, newest first (P3-FE-11)', async ({
    page,
  }) => {
    const played = [content?.games[3], content?.games[0]].map((game) => game?.slug ?? '');
    await page.addInitScript(
      ([key, value]) => {
        window.localStorage.setItem(key, value);
      },
      [
        'zappyo:recently-played:v1',
        JSON.stringify([
          { slug: played[0], playedAt: '2026-12-15T10:00:00.000Z' },
          { slug: played[1], playedAt: '2026-12-14T10:00:00.000Z' },
        ]),
      ] as const,
    );
    await openHome(page);

    const strip = page.getByRole('region', { name: 'Continue playing' });
    await expect(strip.getByRole('link', { name: 'History' })).toHaveAttribute(
      'href',
      '/recently-played',
    );
    const cards = strip.locator('li a');
    await expect(cards).toHaveCount(2);
    await expect(cards.first()).toContainText('Star Hopper');
    expect(
      await cards.evaluateAll((links) => links.map((link) => link.getAttribute('href'))),
    ).toEqual(played.map((slug) => `/games/${slug}`));
  });

  test('the hero is one link to its game, and its image loads first', async ({ page }) => {
    await openHome(page);
    const hero = page.getByRole('region', { name: 'Featured' }).getByRole('link').first();
    await expect(hero).toHaveAttribute('href', `/games/${content?.games[0]?.slug ?? ''}`);
    await expect(hero).toContainText('Block Drop');
    await expect(hero).toContainText('Play now');
    await expect(hero.locator('a')).toHaveCount(0);

    const heroImage = hero.locator('img');
    await expect(heroImage).toHaveAttribute('fetchpriority', 'high');
    await expect(heroImage).toHaveAttribute('loading', 'eager');
    // No other image competes with it.
    await expect(page.locator('main img[fetchpriority="high"]')).toHaveCount(1);
  });

  for (const theme of THEMES) {
    test(`has no accessibility violations in the ${theme} theme`, async ({ page }) => {
      await openHome(page, theme);
      const results = await new AxeBuilder({ page }).include('main').analyze();
      expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual(
        [],
      );
    });

    test(`looks as approved in the ${theme} theme`, async ({ page, browser }) => {
      // Two pages, each drawn until two screenshots in a row match.
      test.setTimeout(90_000);
      await openHome(page, theme);
      await unstickHeader(page);
      await expect(page.getByRole('main')).toHaveScreenshot(`home-${theme}.png`);

      const phone = await browser.newContext({ ...devices['Pixel 7'] });
      try {
        const phonePage = await phone.newPage();
        await openHome(phonePage, theme);
        await unstickHeader(phonePage);
        await expect(phonePage.getByRole('main')).toHaveScreenshot(`home-${theme}-phone.png`);
      } finally {
        await phone.close();
      }
    });
  }

  test('the trending chips keep a whole tap area each when they wrap on a narrow phone', async ({
    browser,
  }) => {
    const phone = await browser.newContext({
      ...devices['Pixel 7'],
      viewport: { width: 360, height: 800 },
    });
    try {
      const phonePage = await phone.newPage();
      await openHome(phonePage);
      const chips = phonePage.locator('[aria-labelledby="home-test-trending"] ul li');
      // At 360px the four chips take two rows (P3-PL-05).
      const tops = await chips.evaluateAll((items) =>
        items.map((item) => Math.round(item.getBoundingClientRect().top)),
      );
      expect(new Set(tops).size).toBeGreaterThan(1);
      expect(await smallTargets(phonePage, '[aria-labelledby="home-test-trending"] ul')).toEqual(
        [],
      );
    } finally {
      await phone.close();
    }
  });

  // Last, because it changes the order the tests above read.
  test('a new order shows after the homepage is refreshed, and not before', async ({
    page,
    request,
  }) => {
    await openHome(page);
    await moveSection('test-most-played', 0);

    await page.reload();
    expect(await sectionHeadings(page)).toEqual(HEADINGS_IN_ORDER);

    await refreshHomepage(request);
    await page.reload();
    expect((await sectionHeadings(page))[0]).toBe('Most played');
  });
});
