/**
 * P3-PL-02 and P4-FE-14: the website's cached pages follow admin changes on their own. Each change is made
 * in the admin panel or through its API as a signed-in admin; the API queues its refresh job, the worker
 * calls the website's `/internal/revalidate`, and the next read of the page shows the change. Nothing here
 * calls the refresh endpoint itself, except to check that a call without the shared secret is refused.
 * Publishing and hiding (scenarios 7 and 11), homepage sections, featuring and registration
 * (`homepage-and-settings.spec.ts`) and collections (`collections.spec.ts`) are covered beside this file.
 *
 * Where a change should leave other pages alone, a test tag's page is read first and its name then changed
 * straight in the database (`untouchedTagPage`): while the website still shows the old name, the change did
 * not make it read that page's data again. Menus, the site name and the SEO settings show on every page,
 * and the rating minimum on every game tile and game page, so those tests have no such page.
 *
 * Some of these change what every page shows, and a check that a page was left alone needs no other test
 * refreshing pages meanwhile, so this file runs in "Site-wide Chromium", one test at a time
 * (playwright.config.ts).
 */
import { expect, test } from '@playwright/test';
import { waitForHydration } from '@admin-tests/hydration';
import { createTestTag, deleteTestTags } from '@admin-tests/tags';
import { REVALIDATE_SECRET_HEADER, type AdminSeoSettingsValues } from '@zappyo/validation';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import {
  createTestFaqGroup,
  createTestFooterMenu,
  deleteTestContent,
  deleteTestMenu,
  publishTestPage,
  publishTestPost,
  readSeoSettings,
  readSettingsGroup,
  renameTestTag,
  retitleTestPage,
  retitleTestPost,
  rewordTestFaq,
  saveSeoSettings,
  saveSettingsGroup,
  storeLikes,
  untouchedTagPage,
} from '../fixtures/content';
import { deleteTestGames } from '../fixtures/game-builds';
import {
  confirmStatusAction,
  deleteTestCategories,
  openPublication,
} from '../fixtures/publication';
import {
  expectOnWebsite,
  openWebsite,
  publishedGamesInNewCategory,
  uniqueSuffix,
  WEBSITE_CATCH_UP_MS,
} from '../fixtures/public-site';
import { WEB_TEST_INTERNAL_URL, WEB_TEST_ORIGIN } from '../fixtures/website';

// One at a time: see above.
test.describe.configure({ mode: 'default' });

test.afterEach(deleteTestContent);
test.afterEach(deleteTestTags);
test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

/** The status the website answers for a page, read straight (no browser cache). */
async function websiteStatus(path: string): Promise<number> {
  return (await fetch(`${WEB_TEST_ORIGIN}${path}`)).status;
}

/** The website's first answer for a page, `status location`, without following a redirect. */
async function websiteFirstHop(path: string): Promise<string> {
  const response = await fetch(`${WEB_TEST_ORIGIN}${path}`, { redirect: 'manual' });
  const location = response.headers.get('location');
  return location === null
    ? String(response.status)
    : `${response.status} ${new URL(location, WEB_TEST_ORIGIN).pathname}`;
}

test('a title, a slug, a category name and a hidden game reach the cached website pages on their own', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const suffix = uniqueSuffix();
  const categoryName = `Refresh ${suffix}`;
  const { category, games } = await publishedGamesInNewCategory(page, categoryName, [
    `Refresh Game ${suffix}`,
  ]);
  const [game] = games;
  if (game === undefined) {
    throw new Error('One game was made.');
  }

  // The website has read (and cached) the game page and the category page.
  const site = await openWebsite(context);
  await expectOnWebsite(site, `/games/${game.slug}`, async () => {
    await expect(site.getByRole('heading', { level: 1, name: game.title })).toBeVisible();
  });
  await expectOnWebsite(site, `/category/${category.slug}`, async () => {
    await expect(site.getByRole('heading', { level: 1, name: categoryName })).toBeVisible();
  });

  // An edited title.
  const newTitle = `Renamed Game ${suffix}`;
  await page.goto(`/games/${game.id}/basic`);
  const basic = page.getByRole('form', { name: 'Basic' });
  await waitForHydration(basic.getByRole('button', { name: 'Save', exact: true }));
  await basic.getByLabel('Title (required)').fill(newTitle);
  await basic.getByLabel('Slug (required)').fill(game.slug);
  await basic.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByText('Game saved. The website updates within a few seconds.'),
  ).toBeVisible();
  await expectOnWebsite(site, `/games/${game.slug}`, async () => {
    await expect(site.getByRole('heading', { level: 1, name: newTitle })).toBeVisible();
  });

  // A new slug: the new address shows the game, and the old one sends visitors there in one permanent hop
  // (the API stores the redirect; P4-FE-06).
  const newSlug = `renamed-game-${suffix}`;
  await page.reload();
  await waitForHydration(basic.getByRole('button', { name: 'Save', exact: true }));
  await basic.getByLabel('Slug (required)').fill(newSlug);
  await basic.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByText('Game saved. The website updates within a few seconds.').last(),
  ).toBeVisible();
  await expectOnWebsite(site, `/games/${newSlug}`, async () => {
    await expect(site.getByRole('heading', { level: 1, name: newTitle })).toBeVisible();
  });
  await expect
    .poll(() => websiteFirstHop(`/games/${game.slug}`), { timeout: WEBSITE_CATCH_UP_MS })
    .toBe(`308 /games/${newSlug}`);

  // A renamed category.
  const newCategoryName = `Renamed Refresh ${suffix}`;
  await page.goto(`/categories/${category.id}`);
  const name = page.getByLabel('Name (required)');
  await waitForHydration(name);
  await name.fill(newCategoryName);
  // The slug follows the name while they match: kept, so the page stays at its address.
  await page.getByLabel('Slug (required)').fill(category.slug);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByText('Category saved. The website updates within a few seconds.'),
  ).toBeVisible();
  await expectOnWebsite(site, `/category/${category.slug}`, async () => {
    await expect(site.getByRole('heading', { level: 1, name: newCategoryName })).toBeVisible();
  });

  // Hidden: the game page answers 404 as soon as the refresh lands.
  await openPublication(page, game.id);
  await confirmStatusAction(page, 'Hide', `Hide '${newTitle}'?`, 'Hide game');
  await expect(page.getByText('Game hidden')).toBeVisible();
  await expect
    .poll(() => websiteStatus(`/games/${newSlug}`), { timeout: WEBSITE_CATCH_UP_MS })
    .toBe(404);
});

test('the website refuses a refresh call without the shared secret', async () => {
  const call = (headers: Record<string, string>) =>
    fetch(`${WEB_TEST_INTERNAL_URL}/internal/revalidate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ tags: ['home'] }),
    });
  expect((await call({})).status).toBe(401);
  expect((await call({ [REVALIDATE_SECRET_HEADER]: 'not-the-secret' })).status).toBe(401);
});

test('a renamed tag reaches its page, and another tag’s page is not read again', async ({
  page,
  context,
}) => {
  const suffix = uniqueSuffix();
  const site = await openWebsite(context);
  const tag = await createTestTag(page, `Refresh Tag ${suffix}`);
  await expectOnWebsite(site, `/tag/${tag.slug}`, async () => {
    await expect(site.getByRole('heading', { level: 1, name: `${tag.name} Games` })).toBeVisible();
  });
  const untouched = await untouchedTagPage(page, site, `Bystander Tag ${suffix}`);

  const newName = `Renamed Tag ${suffix}`;
  await renameTestTag(page, tag.id, newName);
  await expectOnWebsite(site, `/tag/${tag.slug}`, async () => {
    await expect(site.getByRole('heading', { level: 1, name: `${newName} Games` })).toBeVisible();
  });
  await untouched.expectNotReadAgain();
});

test('a CMS page’s new title reaches its page, and an unrelated page is not read again', async ({
  page,
  context,
}) => {
  const suffix = uniqueSuffix();
  const site = await openWebsite(context);
  const item = await publishTestPage(page, `Refresh Page ${suffix}`);
  await expectOnWebsite(site, `/${item.slug}`, async () => {
    await expect(
      site.getByRole('heading', { level: 1, name: `Refresh Page ${suffix}` }),
    ).toBeVisible();
  });
  const untouched = await untouchedTagPage(page, site, `Page Bystander ${suffix}`);

  await retitleTestPage(page, item, `Retitled Page ${suffix}`);
  await expectOnWebsite(site, `/${item.slug}`, async () => {
    await expect(
      site.getByRole('heading', { level: 1, name: `Retitled Page ${suffix}` }),
    ).toBeVisible();
  });
  await untouched.expectNotReadAgain();
});

test('a blog post’s new title reaches its page and the blog list, and an unrelated page is not read again', async ({
  page,
  context,
}) => {
  const suffix = uniqueSuffix();
  const site = await openWebsite(context);
  const item = await publishTestPost(page, `Refresh Post ${suffix}`);
  await expectOnWebsite(site, `/blog/${item.slug}`, async () => {
    await expect(
      site.getByRole('heading', { level: 1, name: `Refresh Post ${suffix}` }),
    ).toBeVisible();
  });
  await expectOnWebsite(site, '/blog', async () => {
    await expect(site.getByRole('link', { name: `Refresh Post ${suffix}` }).first()).toBeVisible();
  });
  const untouched = await untouchedTagPage(page, site, `Post Bystander ${suffix}`);

  await retitleTestPost(page, item, `Retitled Post ${suffix}`);
  await expectOnWebsite(site, `/blog/${item.slug}`, async () => {
    await expect(
      site.getByRole('heading', { level: 1, name: `Retitled Post ${suffix}` }),
    ).toBeVisible();
  });
  await expectOnWebsite(site, '/blog', async () => {
    await expect(site.getByRole('link', { name: `Retitled Post ${suffix}` }).first()).toBeVisible();
  });
  await untouched.expectNotReadAgain();
});

test('FAQ questions reach the FAQ page, a game page and a category page, and a game’s question leaves the category page alone', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const suffix = uniqueSuffix();
  const { category, games } = await publishedGamesInNewCategory(page, `FAQ Refresh ${suffix}`, [
    `FAQ Game ${suffix}`,
  ]);
  const [game] = games;
  if (game === undefined) {
    throw new Error('One game was made.');
  }
  const site = await openWebsite(context);
  // Each page is read (and cached) before its question is added.
  for (const path of ['/faq', `/games/${game.slug}`, `/category/${category.slug}`]) {
    await expectOnWebsite(site, path, async () => {
      await expect(site.getByRole('heading', { level: 1 })).toBeVisible();
    });
  }

  const siteQuestion = `Is the site question ${suffix} shown?`;
  await createTestFaqGroup(
    page,
    { scope: 'GLOBAL' },
    { title: `Site ${suffix}`, question: siteQuestion },
  );
  await expectOnWebsite(site, '/faq', async () => {
    await expect(site.getByText(siteQuestion)).toBeVisible();
  });

  const gameQuestion = `Is the game question ${suffix} shown?`;
  const gameFaq = await createTestFaqGroup(
    page,
    { scope: 'GAME', gameId: game.id },
    { title: `Game ${suffix}`, question: gameQuestion },
  );
  await expectOnWebsite(site, `/games/${game.slug}`, async () => {
    await expect(site.getByText(gameQuestion)).toBeVisible();
  });

  const categoryQuestion = `Is the category question ${suffix} shown?`;
  await createTestFaqGroup(
    page,
    { scope: 'CATEGORY', categoryId: category.id },
    { title: `Category ${suffix}`, question: categoryQuestion },
  );
  await expectOnWebsite(site, `/category/${category.slug}`, async () => {
    await expect(site.getByText(categoryQuestion)).toBeVisible();
  });

  // The game's question, reworded, changes the game page only.
  const untouched = await untouchedTagPage(page, site, `FAQ Bystander ${suffix}`);
  const rewordedQuestion = `Is the reworded game question ${suffix} shown?`;
  await rewordTestFaq(page, gameFaq, rewordedQuestion);
  await expectOnWebsite(site, `/games/${game.slug}`, async () => {
    await expect(site.getByText(rewordedQuestion)).toBeVisible();
  });
  await untouched.expectNotReadAgain();
});

test('a footer menu added and deleted on the Navigation screen’s API appears and leaves the website', async ({
  page,
  context,
}) => {
  const suffix = uniqueSuffix();
  const site = await openWebsite(context);
  const footer = site.getByRole('contentinfo');
  const link = footer.getByRole('link', { name: `New this week ${suffix}` });
  await expectOnWebsite(site, '/', async () => {
    await expect(footer).toBeVisible();
  });
  const untouched = await untouchedTagPage(page, site, `Menu Bystander ${suffix}`);

  const menu = await createTestFooterMenu(page, {
    key: `refresh-${suffix}`,
    title: `Refresh ${suffix}`,
    link: { label: `New this week ${suffix}`, path: '/new-games' },
  });
  await expectOnWebsite(site, '/', async () => {
    await expect(footer.getByText(`Refresh ${suffix}`)).toBeVisible();
    await expect(link).toHaveAttribute('href', '/new-games');
  });
  // The menus show on every page; the tag page's own data is still not read again.
  await untouched.expectNotReadAgain();

  await deleteTestMenu(page, menu);
  await expectOnWebsite(site, '/', async () => {
    await expect(footer).toBeVisible();
    await expect(link).toHaveCount(0);
  });
});

test('a new site name reaches the titles the API builds for every page', async ({
  page,
  context,
}) => {
  const site = await openWebsite(context);
  const general = await readSettingsGroup(page, 'general');
  const siteName = `Refresh Site ${uniqueSuffix()}`;
  // `/new-games` takes its title from the SEO settings answer (`{title} | {siteName}`), not the settings.
  await expectOnWebsite(site, '/new-games', async () => {
    await expect(site).toHaveTitle(/New Games/);
  });
  try {
    await saveSettingsGroup(page, 'general', { ...general, siteName });
    await expectOnWebsite(site, '/new-games', async () => {
      await expect(site).toHaveTitle(new RegExp(`New Games .*${siteName}`));
    });
  } finally {
    await saveSettingsGroup(page, 'general', general);
  }
  await expectOnWebsite(site, '/new-games', async () => {
    await expect(site).not.toHaveTitle(new RegExp(siteName));
  });
});

test('a new title template in the SEO settings reaches the list pages’ titles', async ({
  page,
  context,
}) => {
  const site = await openWebsite(context);
  const seo = await readSeoSettings(page);
  const marker = `Refresh ${uniqueSuffix()}`;
  const changed: AdminSeoSettingsValues = {
    ...seo,
    titleTemplates: { ...seo.titleTemplates, list: `{title} · ${marker} · {siteName}` },
  };
  await expectOnWebsite(site, '/new-games', async () => {
    await expect(site).toHaveTitle(/New Games/);
  });
  try {
    await saveSeoSettings(page, changed);
    await expectOnWebsite(site, '/new-games', async () => {
      await expect(site).toHaveTitle(new RegExp(`New Games · ${marker}`));
    });
  } finally {
    await saveSeoSettings(page, seo);
  }
  await expectOnWebsite(site, '/new-games', async () => {
    await expect(site).not.toHaveTitle(new RegExp(marker));
  });
});

test('a new rating minimum in the player settings reaches the game page’s rating', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const suffix = uniqueSuffix();
  const player = await readSettingsGroup(page, 'player');
  const { games } = await publishedGamesInNewCategory(page, `Rating Refresh ${suffix}`, [
    `Rating Game ${suffix}`,
  ]);
  const [game] = games;
  if (game === undefined) {
    throw new Error('One game was made.');
  }
  // Three likes: a vote never refreshes the website, so the stored count waits for the next read.
  await storeLikes(game.id, 3);
  const site = await openWebsite(context);
  const ratingOf = async (): Promise<string[]> =>
    site
      .locator('script[type="application/ld+json"]')
      .allTextContents()
      .then((scripts) => scripts.filter((script) => script.includes('"aggregateRating"')));
  try {
    await saveSettingsGroup(page, 'player', { ...player, ratingMinimumVotes: 5 });
    await expectOnWebsite(site, `/games/${game.slug}`, async () => {
      await expect(site.getByRole('heading', { level: 1, name: game.title })).toBeVisible();
      // Below the minimum: no rating is shown, so the page has no aggregate rating.
      expect(await ratingOf()).toEqual([]);
    });
    const untouched = await untouchedTagPage(page, site, `Rating Bystander ${suffix}`);

    await saveSettingsGroup(page, 'player', { ...player, ratingMinimumVotes: 1 });
    await expectOnWebsite(site, `/games/${game.slug}`, async () => {
      await expect(site.getByLabel('100% liked').first()).toBeVisible();
      const [rating] = await ratingOf();
      expect(rating).toContain('"ratingCount":3');
    });
    await untouched.expectNotReadAgain();
  } finally {
    await saveSettingsGroup(page, 'player', player);
  }
});
