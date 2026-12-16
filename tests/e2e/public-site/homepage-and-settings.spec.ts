/**
 * P3-AD-09: the admin panel's Phase 3 screens decide what the public website shows. Each test makes a change
 * in the admin panel, the way an admin does, and reads the website until the change is there (the API's
 * refresh job tells the website within seconds, P3-BE-07).
 *
 * The homepage and the registration setting are one for the whole site, and saving the order sends every
 * section, so these tests run one after another and on one browser only: the data path they check is the
 * same in every browser, and the website's own tests cover how its pages look in each (P3-FE-18).
 */
import { expect, test } from '@playwright/test';
import { waitForHydration } from '@admin-tests/hydration';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { deleteTestGames } from '../fixtures/game-builds';
import { deleteTestCategories } from '../fixtures/publication';
import {
  createManualSection,
  createSection,
  deleteTestSectionsAndCollections,
  expectOnWebsite,
  gameLinksIn,
  gamePath,
  homepageHeadings,
  openWebsite,
  publishedGamesInNewCategory,
  setRegistrationOpen,
  trackTestSection,
  uniqueSuffix,
} from '../fixtures/public-site';

// The homepage and the settings are shared by the whole site: these tests run one at a time, in the
// "Site-wide Chromium" project, after every other test (playwright.config.ts).
test.describe.configure({ mode: 'default' });

test.afterEach(deleteTestSectionsAndCollections);
test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('a section of hand-picked games made on the Homepage screen shows them, in order, on the website', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const suffix = uniqueSuffix();
  const { games } = await publishedGamesInNewCategory(page, `Picks ${suffix}`, [
    `Pick One ${suffix}`,
    `Pick Two ${suffix}`,
  ]);
  const [first, second] = games;
  if (first === undefined || second === undefined) {
    throw new Error('Two games were made.');
  }
  const title = `Hand picked ${suffix}`;
  trackTestSection(page, title);

  await page.goto('/homepage');
  // The page header's button (an empty homepage shows a second one).
  const newSection = page.getByRole('button', { name: 'New section' }).first();
  await waitForHydration(newSection);
  await newSection.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/^Title/).fill(title);
  await dialog.getByLabel(/^Section type/).selectOption({ label: 'Custom list' });
  await dialog.getByRole('button', { name: 'Choose games…' }).click();
  const picker = page.getByRole('dialog').filter({ has: page.getByLabel('Find games') });
  await picker.getByLabel('Find games').fill(suffix);
  const matches = picker.getByRole('list', { name: 'Matching games' });
  // Chosen second first: the section keeps the order the games were chosen in.
  for (const game of [second, first]) {
    await matches
      .getByRole('listitem')
      .filter({ hasText: game.title })
      .getByRole('checkbox')
      .check();
  }
  await picker.getByRole('button', { name: 'Use these games' }).click();
  await dialog.getByRole('button', { name: 'Add section' }).click();
  await expect(
    page.getByText('Section added. The website updates within a few seconds.'),
  ).toBeVisible();

  const site = await openWebsite(context);
  await expectOnWebsite(site, '/', async () => {
    expect(await gameLinksIn(site, title)).toEqual([gamePath(second), gamePath(first)]);
  });
});

test('moving a section up and hiding one on the Homepage screen changes the website’s homepage', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const suffix = uniqueSuffix();
  const { games } = await publishedGamesInNewCategory(page, `Order ${suffix}`, [
    `Order Game ${suffix}`,
  ]);
  const gameIds = games.map((game) => game.id);
  const upper = `Upper ${suffix}`;
  const lower = `Lower ${suffix}`;
  await createManualSection(page, upper, gameIds);
  await createManualSection(page, lower, gameIds);

  const site = await openWebsite(context);
  const orderOnWebsite = async (): Promise<string[]> =>
    (await homepageHeadings(site)).filter((heading) => heading === upper || heading === lower);
  await expectOnWebsite(site, '/', async () => {
    expect(await orderOnWebsite()).toEqual([upper, lower]);
  });

  await page.goto('/homepage');
  await waitForHydration(page.getByRole('button', { name: `Actions for ${lower}` }));
  await page.getByRole('button', { name: `Actions for ${lower}` }).click();
  await page.getByRole('menuitem', { name: 'Move up' }).click();
  const list = page.getByRole('list', { name: 'Homepage sections' });
  await expect(list.getByRole('listitem').filter({ hasText: suffix })).toHaveText([
    new RegExp(lower),
    new RegExp(upper),
  ]);
  await expectOnWebsite(site, '/', async () => {
    expect(await orderOnWebsite()).toEqual([lower, upper]);
  });

  await page.getByRole('switch', { name: `Show ${lower} on the homepage` }).click();
  await expect(
    page.getByText(
      `${lower} is hidden from the homepage. The website updates within a few seconds.`,
    ),
  ).toBeVisible();
  await expectOnWebsite(site, '/', async () => {
    expect(await orderOnWebsite()).toEqual([upper]);
  });
});

test('a game featured from the games list comes first in the homepage’s Featured section', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const suffix = uniqueSuffix();
  // The Featured section shows featured games first and fills up with the newest: `newer`, published after
  // `game`, comes before it until `game` is featured.
  const { games } = await publishedGamesInNewCategory(page, `Featuring ${suffix}`, [
    `Feature Me ${suffix}`,
    `Newer ${suffix}`,
  ]);
  const [game, newer] = games;
  if (game === undefined || newer === undefined) {
    throw new Error('Two games were made.');
  }
  // A Featured section of the test's own, as large as one can be, so it does not matter whether the
  // default one is shown.
  const featured = `Featured ${suffix}`;
  await createSection(page, { title: featured, type: 'FEATURED', settings: { limit: 9 } });
  const site = await openWebsite(context);
  const placeOf = (links: string[], path: string): number =>
    links.includes(path) ? links.indexOf(path) : Number.POSITIVE_INFINITY;
  await expectOnWebsite(site, '/', async () => {
    const links = await gameLinksIn(site, featured);
    expect(placeOf(links, gamePath(newer))).toBeLessThan(placeOf(links, gamePath(game)));
  });

  await page.goto(`/games?q=${encodeURIComponent(game.title)}`);
  const actions = page.getByRole('button', { name: `Actions for ${game.title}` });
  await waitForHydration(actions);
  await actions.click();
  await page.getByRole('menuitem', { name: 'Feature' }).click();
  await expect(
    page.getByText(`${game.title} is featured. The website updates within a few seconds.`),
  ).toBeVisible();

  await expectOnWebsite(site, '/', async () => {
    const links = await gameLinksIn(site, featured);
    expect(placeOf(links, gamePath(game))).toBeLessThan(placeOf(links, gamePath(newer)));
  });
});

test('a category made featured on its form is listed in the homepage’s categories section', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const suffix = uniqueSuffix();
  const { category } = await publishedGamesInNewCategory(page, `Featured Category ${suffix}`, [
    `In Category ${suffix}`,
  ]);
  const section = `Categories ${suffix}`;
  await createSection(page, { title: section, type: 'CATEGORIES', settings: { limit: 24 } });
  const categoryLink = `a[href="/category/${category.slug}"]`;

  const site = await openWebsite(context);
  await expectOnWebsite(site, '/', async () => {
    await expect(site.getByRole('heading', { level: 1 })).toBeAttached();
    await expect(
      site.getByRole('region', { name: section, exact: true }).locator(categoryLink),
    ).toHaveCount(0);
  });

  await page.goto(`/categories/${category.id}`);
  await waitForHydration(page.getByRole('checkbox', { name: 'Featured' }));
  await page.getByRole('checkbox', { name: 'Featured' }).check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByText('Category saved. The website updates within a few seconds.'),
  ).toBeVisible();

  await expectOnWebsite(site, '/', async () => {
    await expect(
      site.getByRole('region', { name: section, exact: true }).locator(categoryLink),
    ).toHaveCount(1);
  });
});

test('opening registration on the Players settings screen opens the website’s sign-up page', async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  await setRegistrationOpen(page, false);
  const site = await openWebsite(context);
  try {
    await expectOnWebsite(site, '/register', async () => {
      await expect(site.getByRole('heading', { level: 1, name: 'Create an account' })).toHaveCount(
        0,
      );
    });

    await page.goto('/system/settings/players');
    const registration = page.getByRole('form', { name: 'Registration settings' });
    await waitForHydration(registration.getByRole('button', { name: 'Save', exact: true }));
    await registration.getByRole('switch', { name: 'Visitors can create accounts' }).click();
    await registration.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(
      page.getByText('Registration settings saved. The website updates within a few seconds.'),
    ).toBeVisible();

    await expectOnWebsite(site, '/register', async () => {
      await expect(
        site.getByRole('heading', { level: 1, name: 'Create an account' }),
      ).toBeVisible();
    });
  } finally {
    await setRegistrationOpen(page, false);
  }
});
