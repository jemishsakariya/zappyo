/**
 * What admins change and the public website shows (P3-AD-09): published test games made through the API,
 * homepage sections and collections removed again after each test, and pages of the website read until a
 * change has reached them. The website is refreshed by the API's refresh job (P3-BE-07) a moment after the
 * change, so a check on the website retries for a while instead of reading once.
 */
import { randomBytes } from 'node:crypto';

import { expect, type BrowserContext, type Page } from '@playwright/test';
import { csrfToken } from '@admin-tests/categories';
import {
  AdminHomepageSectionListSchema,
  AdminHomepageSectionSchema,
  SettingsGroupSchema,
  type AdminHomepageSection,
} from '@zappyo/validation';

import { ADMIN_TEST_ORIGIN } from './admin-accounts';
import { createTestGame, type TestGame } from './game-builds';
import { createTestCategory, makeTestGameReady, uploadGameImage } from './publication';
import { WEB_TEST_ORIGIN } from './website';

/** How long a change may take to reach the website: the refresh job runs within seconds. */
export const WEBSITE_CATCH_UP_MS = 30_000;

/** The headers every change through the admin API sends. */
export async function adminHeaders(page: Page): Promise<Record<string, string>> {
  return { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) };
}

/** A short random part for the names a test makes, so tests running at once never share one. */
export function uniqueSuffix(): string {
  return randomBytes(3).toString('hex');
}

/**
 * A published game: made in `categoryId` through the API, given every publish requirement (it plays a
 * checked external address; nothing here plays it), and published with the API's Publish, which refreshes
 * the website like the Publication tab's button (scenario 7 presses that one).
 */
export type PublishedGame = TestGame & { title: string };

export async function publishTestGame(
  page: Page,
  title: string,
  categoryId: string,
): Promise<PublishedGame> {
  const game = await createTestGame(page, title, [categoryId]);
  await makeTestGameReady(page, game.id, await uploadGameImage(page));
  const published = await page.request.post(`/api/v1/admin/games/${game.id}/publish`, {
    headers: await adminHeaders(page),
  });
  expect(published.status(), await published.text()).toBe(200);
  return { ...game, title };
}

/** A visible category made for the test (removed after it) with `count` published games in it. */
export async function publishedGamesInNewCategory(
  page: Page,
  name: string,
  titles: readonly string[],
): Promise<{ category: { id: string; slug: string }; games: PublishedGame[] }> {
  const category = await createTestCategory(page, { name });
  const games: PublishedGame[] = [];
  for (const title of titles) {
    games.push(await publishTestGame(page, title, category.id));
  }
  return { category, games };
}

/** A second tab on the public website, beside the admin panel's. */
export async function openWebsite(context: BrowserContext): Promise<Page> {
  return context.newPage();
}

/**
 * Opens `path` on the website until `check` passes: each try loads the page again, so a change still on its
 * way is seen as soon as the website has it.
 */
export async function expectOnWebsite(
  site: Page,
  path: string,
  check: (site: Page) => Promise<void>,
): Promise<void> {
  await expect(async () => {
    await site.goto(`${WEB_TEST_ORIGIN}${path}`);
    await check(site);
  }).toPass({ timeout: WEBSITE_CATCH_UP_MS, intervals: [500, 1_000, 2_000] });
}

/** The addresses of the game links inside `region`, in page order, without repeats. */
export async function gameLinksIn(site: Page, regionName: string): Promise<string[]> {
  const hrefs = await site
    .getByRole('region', { name: regionName, exact: true })
    .locator('a[href^="/games/"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
  return [...new Set(hrefs)];
}

/** The website's address of a game. */
export function gamePath(game: { slug: string }): string {
  return `/games/${game.slug}`;
}

/** The titles of the homepage's level-2 headings, top to bottom. */
export async function homepageHeadings(site: Page): Promise<string[]> {
  return site.getByRole('heading', { level: 2 }).allInnerTexts();
}

// --- Homepage sections and collections made by a test, removed when it ends ----------------------------

/** The `data` of an API answer. */
async function dataOf(response: { json: () => Promise<unknown> }): Promise<unknown> {
  const body = await response.json();
  return typeof body === 'object' && body !== null ? Reflect.get(body, 'data') : undefined;
}

/** The titles of the sections each page's test made (some through the screen, so found by title). */
const sectionsMadeBy = new WeakMap<Page, Set<string>>();
/** The ids of the collections each page's test made. */
const collectionsMadeBy = new WeakMap<Page, Set<string>>();

/** Remembers a homepage section by its title, so it is deleted after the test. */
export function trackTestSection(page: Page, title: string): void {
  const titles = sectionsMadeBy.get(page) ?? new Set<string>();
  titles.add(title);
  sectionsMadeBy.set(page, titles);
}

/** Remembers a collection, so it is deleted after the test. */
export function trackTestCollection(page: Page, collectionId: string): void {
  const ids = collectionsMadeBy.get(page) ?? new Set<string>();
  ids.add(collectionId);
  collectionsMadeBy.set(page, ids);
}

/** Every homepage section, as the admin API lists them. */
export async function listSections(page: Page): Promise<AdminHomepageSection[]> {
  const response = await page.request.get('/api/v1/admin/homepage/sections');
  expect(response.status()).toBe(200);
  return AdminHomepageSectionListSchema.parse(await response.json()).data;
}

/**
 * Adds a hand-picked homepage section at the end, through the API, with these games in this order;
 * deleted after the test.
 */
export async function createManualSection(
  page: Page,
  title: string,
  gameIds: readonly string[],
): Promise<void> {
  const headers = await adminHeaders(page);
  trackTestSection(page, title);
  const created = await page.request.post('/api/v1/admin/homepage/sections', {
    headers,
    data: { title, type: 'MANUAL' },
  });
  expect(created.status(), await created.text()).toBe(201);
  const section = AdminHomepageSectionSchema.parse(await dataOf(created));
  const games = await page.request.put(`/api/v1/admin/homepage/sections/${section.id}/games`, {
    headers,
    data: { gameIds, updatedAt: section.updatedAt },
  });
  expect(games.status(), await games.text()).toBe(200);
}

/** Adds a section of another type at the end, through the API; deleted after the test. */
export async function createSection(
  page: Page,
  body: { title: string; type: string; settings?: Record<string, unknown> },
): Promise<void> {
  trackTestSection(page, body.title);
  const created = await page.request.post('/api/v1/admin/homepage/sections', {
    headers: await adminHeaders(page),
    data: body,
  });
  expect(created.status(), await created.text()).toBe(201);
}

/** Deletes the homepage sections and collections the test made. One already gone counts as deleted. */
export async function deleteTestSectionsAndCollections({ page }: { page: Page }): Promise<void> {
  const titles = sectionsMadeBy.get(page) ?? new Set<string>();
  const collectionIds = collectionsMadeBy.get(page) ?? new Set<string>();
  if (titles.size === 0 && collectionIds.size === 0) {
    return;
  }
  const headers = await adminHeaders(page);
  if (titles.size > 0) {
    for (const section of await listSections(page)) {
      if (titles.has(section.title)) {
        const response = await page.request.delete(
          `/api/v1/admin/homepage/sections/${section.id}`,
          { headers },
        );
        expect([204, 404]).toContain(response.status());
      }
    }
    titles.clear();
  }
  for (const id of collectionIds) {
    const response = await page.request.delete(`/api/v1/admin/collections/${id}`, { headers });
    expect([204, 404]).toContain(response.status());
  }
  collectionIds.clear();
}

// --- Player settings ----------------------------------------------------------------------------------

/**
 * Sets `registration.isOpen` through the API. It always saves, even an unchanged value, because a save
 * also refreshes the website: a copy left from an earlier run is replaced.
 */
export async function setRegistrationOpen(page: Page, isOpen: boolean): Promise<void> {
  const current = await page.request.get('/api/v1/admin/settings/registration');
  expect(current.status()).toBe(200);
  const loaded = SettingsGroupSchema.parse(await dataOf(current));
  const saved = await page.request.put('/api/v1/admin/settings/registration', {
    headers: await adminHeaders(page),
    data: { values: { isOpen }, updatedAt: loaded.updatedAt },
  });
  expect(saved.status(), await saved.text()).toBe(200);
}

// --- A game on the website's lists --------------------------------------------------------------------

/** The links to a game in the page's main content (its cards on a list or in search results). */
export function linksToGame(site: Page, game: { slug: string }): ReturnType<Page['locator']> {
  return site.locator(`main a[href="${gamePath(game)}"]`);
}

/**
 * Reads the game's category page and the search for `searchText` until both list the game (`listed`) or
 * neither does.
 */
export async function expectGameOnLists(
  site: Page,
  game: { slug: string },
  {
    categorySlug,
    searchText,
    listed,
  }: { categorySlug: string; searchText: string; listed: boolean },
): Promise<void> {
  for (const path of [`/category/${categorySlug}`, `/search?q=${encodeURIComponent(searchText)}`]) {
    await expectOnWebsite(site, path, async () => {
      await expect(site.getByRole('heading', { level: 1 })).toBeVisible();
      if (listed) {
        await expect(linksToGame(site, game).first()).toBeVisible();
      } else {
        await expect(linksToGame(site, game)).toHaveCount(0);
      }
    });
  }
}
