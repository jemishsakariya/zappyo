/**
 * Scenario 19, "Admin runs an ad campaign" (kyp/testing.md section 4; P5-PL-04). Everything is done on the
 * admin panel's own screens: the admin turns on our own promotions (Ad providers), sets the "Below the
 * player" placement to show them on game pages, on tablets and computers only (Placements), uploads a
 * banner and runs a campaign with it there (Campaigns). The website shows the banner under the player of a
 * game, labelled, on a computer, with no CSP refusal, and nowhere else: not on a phone and not on other
 * pages. The admin then turns ads off for one game (its Advertising tab): that game's page has no ad,
 * another game's still has. Last, the emergency switch, with the typed `ADS OFF` and a reason, removes
 * every ad.
 *
 * The second test checks the rest of the panel's ad screens on the website (P5-AD-05, 06, 08 and 11): a
 * campaign stops at its end, to the minute, the ad rules saved on "Ad rules" are in the public ad
 * configuration, and the file saved on "ads.txt" is the website's `/ads.txt`.
 *
 * Ads change the whole site, so this runs in "Site-wide Chromium" and puts every ad setting back after
 * the test (fixtures/ads.ts). Our own promotions load nothing from another site; any request bound for a
 * Google ad host fails the test.
 */
import { expect, test, type Page } from '@playwright/test';
import { waitForHydration } from '@admin-tests/hydration';
import { openLibrary, uniqueName } from '@admin-tests/media-library';
import { dataOf, PublicAdsConfigSchema } from '@zappyo/validation';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import {
  expectGoogleUntouched,
  fillWithOurPromotions,
  guardGoogle,
  restoreAdsAfterTest,
  snapshotAds,
  startWithNoAds,
  uploadBannerImage,
  websiteRequest,
  type AdsSnapshot,
} from '../fixtures/ads';
import { API_TEST_URL } from '../fixtures/admin-accounts';
import { deleteTestContent, trackTestMedia } from '../fixtures/cms-content';
import { deleteTestGames } from '../fixtures/game-builds';
import { deleteTestCategories } from '../fixtures/publication';
import { WEB_TEST_ORIGIN } from '../fixtures/website';
import {
  expectOnWebsite,
  gamePath,
  openWebsite,
  publishedGamesInNewCategory,
  uniqueSuffix,
} from '../fixtures/public-site';

const PHONE = { width: 390, height: 844 };
const COMPUTER = { width: 1440, height: 900 };

let snapshot: AdsSnapshot | undefined;
const campaignNames: string[] = [];

test.beforeEach(async ({ context }) => {
  await guardGoogle(context);
  snapshot = await snapshotAds();
  await startWithNoAds();
  await signInThroughApi(context, await createTestAdmin());
});

// The campaign first: it uses the banner, which deleteTestContent deletes; games before their category.
test.afterEach(async () => {
  if (snapshot !== undefined) {
    await restoreAdsAfterTest(snapshot, campaignNames.splice(0));
  }
});
test.afterEach(deleteTestContent);
test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);
test.afterEach(({ context }) => {
  expectGoogleUntouched(context);
});

/** A path on the test website (the browser context's own base address is the admin panel's). */
const onWebsite = (path: string): string => `${WEB_TEST_ORIGIN}${path}`;

/** The slot under the player, as the website draws it. */
const belowPlayer = (site: Page) => site.locator('[data-ad-placement="game_below_player"]');

/** Chooses the campaign's banner in the library dialog of the campaign form. */
async function chooseBanner(page: Page, imageName: string): Promise<void> {
  await page.getByRole('button', { name: 'Choose Image' }).click();
  const picker = page.getByRole('dialog', { name: 'Choose image' });
  await picker.getByLabel('Search media').fill(imageName);
  await picker.getByRole('button', { name: `Choose ${imageName}` }).click();
  await picker.getByRole('button', { name: 'Use this file' }).click();
  await expect(picker).toBeHidden();
}

test('an admin runs a campaign on game pages, turns ads off for one game, then turns every ad off', async ({
  page,
  context,
}) => {
  test.setTimeout(300_000);
  const suffix = uniqueSuffix();
  const campaignName = `Summer games ${suffix}`;
  campaignNames.push(campaignName);
  const altText = `Play the summer games ${suffix}`;
  const { games } = await publishedGamesInNewCategory(page, `Ads ${suffix}`, [
    `Sunny Racer ${suffix}`,
    `Beach Puzzle ${suffix}`,
  ]);
  const [withoutAds, withAds] = games;
  if (withoutAds === undefined || withAds === undefined) {
    throw new Error('The test games were not published.');
  }

  // Ad providers: our own promotions turned on.
  await page.goto('/ads/providers');
  const promotions = page.getByRole('listitem', { name: 'Internal promotions' });
  const turnedOn = promotions.getByRole('switch', { name: 'Turned on' });
  await waitForHydration(turnedOn);
  await expect(turnedOn).not.toBeChecked();
  await turnedOn.click();
  await expect(page.getByText(/^Internal promotions turned on\./)).toBeVisible();
  await expect(turnedOn).toBeChecked();

  // Placements: "Below the player", on game pages, on tablets and computers only, filled by our promotions.
  await page.goto('/ads/placements');
  const openPlacement = page.getByRole('button', { name: 'Below the player', exact: true });
  await waitForHydration(openPlacement);
  await openPlacement.click();
  const placement = page.getByRole('dialog', { name: 'Placement: Below the player' });
  await expect(placement.getByRole('checkbox', { name: 'Game pages' })).toBeChecked();
  await placement.getByRole('checkbox', { name: 'Tablets and computers' }).check();
  await placement.getByRole('checkbox', { name: 'Phones' }).uncheck();
  await placement.getByLabel('Filled by').selectOption({ label: 'Internal promotions' });
  const shown = placement.getByRole('switch', { name: 'Shown on the website' });
  if (!(await shown.isChecked())) {
    await shown.click();
  }
  await placement.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^Placement saved\./)).toBeVisible();
  await expect(placement).toBeHidden();

  // A banner the size of a leaderboard, uploaded to the media library.
  const bannerName = uniqueName('summer-banner');
  await openLibrary(page);
  trackTestMedia(page, await uploadBannerImage(page, bannerName));

  // Campaigns: the banner, its description and link, running from now on "Below the player".
  await page.goto('/ads/campaigns');
  const newCampaign = page.getByRole('button', { name: 'New campaign' });
  await waitForHydration(newCampaign);
  await newCampaign.click();
  const campaign = page.getByRole('dialog', { name: 'New campaign' });
  await campaign.getByLabel('Name').fill(campaignName);
  await chooseBanner(page, bannerName);
  await campaign.getByLabel('Image description').fill(altText);
  await campaign.getByLabel('Where it leads').fill('/games');
  await campaign.getByRole('checkbox', { name: 'Below the player' }).check();
  await campaign.getByRole('button', { name: 'Add campaign' }).click();
  await expect(page.getByText(/^Campaign added\./)).toBeVisible();

  // The website: the banner under the player of a game, labelled, leading where the admin said.
  const site = await openWebsite(context);
  await site.setViewportSize(COMPUTER);
  // The banner comes from the media host, which the website's CSP allows: nothing is refused.
  await site.addInitScript(() => {
    const refused: string[] = [];
    Reflect.set(window, 'zappyoCspRefusals', refused);
    document.addEventListener('securitypolicyviolation', (event) => {
      refused.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  await expectOnWebsite(site, gamePath(withAds), async () => {
    await expect(belowPlayer(site)).toBeAttached();
    await belowPlayer(site).scrollIntoViewIfNeeded();
    await expect(belowPlayer(site)).toHaveAttribute('data-ad-state', 'filled');
  });
  await expect(belowPlayer(site)).toHaveAttribute('data-ad-provider', 'internal_promo');
  await expect(belowPlayer(site).getByText('Advertisement', { exact: true })).toBeVisible();
  const banner = belowPlayer(site).getByRole('link', { name: altText });
  await expect(banner).toHaveAttribute('href', '/games');
  await expect(banner.getByRole('img', { name: altText })).toBeVisible();
  const refused: unknown = await site.evaluate((): unknown =>
    Reflect.get(window, 'zappyoCspRefusals'),
  );
  expect(refused).toEqual([]);

  // Only on game pages: the homepage and the game list have no ad.
  for (const path of ['/', '/games']) {
    await site.goto(onWebsite(path));
    await expect(site.getByRole('main'), path).toBeVisible();
    await expect(site.locator('[data-ad-placement]'), path).toHaveCount(0);
  }
  // Only on tablets and computers: a phone's game page leaves the place out.
  await site.setViewportSize(PHONE);
  await site.goto(onWebsite(gamePath(withAds)));
  await expect(site.getByRole('heading', { level: 1 })).toHaveText(withAds.title);
  await expect(belowPlayer(site)).toBeAttached();
  await expect(belowPlayer(site)).toBeHidden();
  await expect(site.getByText('Advertisement', { exact: true })).toBeHidden();
  await site.setViewportSize(COMPUTER);

  // The game's Advertising tab: ads off for one game. Its page has no ad; the other game's still has.
  await page.goto(`/games/${withoutAds.id}/advertising`);
  const advertising = page.getByRole('form', { name: 'Advertising' });
  await waitForHydration(advertising);
  await advertising.getByRole('switch', { name: 'Show ads on this game' }).click();
  await advertising.getByRole('button', { name: 'Save' }).click();
  await expect(
    page.getByText('Advertising saved. The website updates within a few seconds.'),
  ).toBeVisible();
  await expectOnWebsite(site, gamePath(withoutAds), async () => {
    await expect(site.getByRole('heading', { level: 1 })).toHaveText(withoutAds.title);
    await expect(site.locator('[data-ad-placement]')).toHaveCount(0);
  });
  await site.goto(onWebsite(gamePath(withAds)));
  await expect(belowPlayer(site)).toBeAttached();

  // The emergency switch: the typed words and a reason, then every ad is gone.
  await page.goto('/ads');
  const turnAllOff = page.getByRole('button', { name: 'Turn all ads off' });
  await waitForHydration(turnAllOff);
  await turnAllOff.click();
  const confirm = page.getByRole('alertdialog', { name: 'Turn all ads off?' });
  const confirmButton = confirm.getByRole('button', { name: 'Turn all ads off' });
  await confirm.getByLabel('Reason (required)').fill('End-to-end drill of the emergency switch');
  await expect(confirmButton).toBeDisabled();
  await confirm.getByLabel('Type "ADS OFF" to confirm').fill('ADS OFF');
  await confirmButton.click();
  await expect(page.getByText(/^Every ad is off\. The website updates/)).toBeVisible();
  await expectOnWebsite(site, gamePath(withAds), async () => {
    await expect(site.getByRole('heading', { level: 1 })).toHaveText(withAds.title);
    await expect(site.locator('[data-ad-placement]')).toHaveCount(0);
    await expect(site.getByText('Advertisement', { exact: true })).toHaveCount(0);
  });
});

/**
 * A time about two minutes ahead on a whole minute (a campaign's dates are typed to the minute), as the
 * campaign form's "Ends" field takes it in the browser's time zone, and the same moment in milliseconds.
 */
async function nextWholeMinuteBut(page: Page): Promise<{ typed: string; at: number }> {
  return page.evaluate(() => {
    const end = new Date(Date.now() + 120_000);
    end.setSeconds(0, 0);
    const two = (value: number): string => String(value).padStart(2, '0');
    const typed = `${String(end.getFullYear())}-${two(end.getMonth() + 1)}-${two(end.getDate())}T${two(end.getHours())}:${two(end.getMinutes())}`;
    return { typed, at: end.getTime() };
  });
}

test('a campaign stops at its end, and the ad rules and ads.txt saved in the panel reach the website', async ({
  page,
  context,
}) => {
  test.setTimeout(360_000);
  const suffix = uniqueSuffix();
  const campaignName = `Weekend offer ${suffix}`;
  campaignNames.push(campaignName);
  const altText = `The weekend offer ${suffix}`;
  const { games } = await publishedGamesInNewCategory(page, `Ad end ${suffix}`, [
    `Quick Quiz ${suffix}`,
  ]);
  const [game] = games;
  if (game === undefined) {
    throw new Error('The test game was not published.');
  }
  await fillWithOurPromotions('game_below_player');

  // A campaign that ends in one to two minutes, added in the panel.
  const bannerName = uniqueName('weekend-banner');
  await openLibrary(page);
  trackTestMedia(page, await uploadBannerImage(page, bannerName));
  await page.goto('/ads/campaigns');
  const newCampaign = page.getByRole('button', { name: 'New campaign' });
  await waitForHydration(newCampaign);
  await newCampaign.click();
  const campaign = page.getByRole('dialog', { name: 'New campaign' });
  await campaign.getByLabel('Name').fill(campaignName);
  await chooseBanner(page, bannerName);
  await campaign.getByLabel('Image description').fill(altText);
  await campaign.getByLabel('Where it leads').fill('/games');
  const end = await nextWholeMinuteBut(page);
  await campaign.getByLabel('Ends').fill(end.typed);
  await campaign.getByRole('checkbox', { name: 'Below the player' }).check();
  await campaign.getByRole('button', { name: 'Add campaign' }).click();
  await expect(page.getByText(/^Campaign added\./)).toBeVisible();

  // Running: the banner is under the player.
  const site = await openWebsite(context);
  await site.setViewportSize(COMPUTER);
  await expectOnWebsite(site, gamePath(game), async () => {
    await expect(belowPlayer(site)).toBeAttached();
    await belowPlayer(site).scrollIntoViewIfNeeded();
    await expect(belowPlayer(site)).toHaveAttribute('data-ad-state', 'filled');
  });
  await expect(belowPlayer(site).getByRole('link', { name: altText })).toBeVisible();

  // Meanwhile, "Ad rules": the gap and the number of interstitials, in the public ad configuration.
  await page.goto('/ads/settings');
  const rules = page.getByRole('form', { name: 'Ad rules' });
  await waitForHydration(rules);
  await rules.getByLabel('Shortest gap between interstitials').fill('420');
  await rules.getByLabel('Most interstitials in one visit').fill('2');
  await rules.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^Ad rules saved\./)).toBeVisible();
  await expect(async () => {
    const answer = await page.request.get(`${API_TEST_URL}/v1/ads/config`);
    const config = dataOf(PublicAdsConfigSchema).parse(await answer.json());
    expect(config.data.inGame.interstitialMinSeconds).toBe(420);
    expect(config.data.inGame.interstitialMaxPerSession).toBe(2);
  }).toPass({ timeout: 15_000 });

  // "ads.txt": the saved file is the website's /ads.txt.
  const adsTxtLine = 'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0';
  await page.goto('/ads/ads-txt');
  const adsTxt = page.getByRole('form', { name: 'ads.txt' });
  await waitForHydration(adsTxt);
  await adsTxt.getByLabel('Contents of ads.txt').fill(`# Zappyo ${suffix}\n${adsTxtLine}`);
  await adsTxt.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^ads\.txt saved\./)).toBeVisible();
  const website = await websiteRequest();
  try {
    await expect(async () => {
      const file = await website.get('/ads.txt');
      expect(file.status()).toBe(200);
      expect((await file.text()).split('\n').filter((line) => line !== '')).toEqual([
        `# Zappyo ${suffix}`,
        adsTxtLine,
      ]);
    }).toPass({ timeout: 30_000, intervals: [500, 1_000, 2_000] });
  } finally {
    await website.dispose();
  }

  // Ended: once its end has passed, and not before, the game page has no ad.
  await expect(async () => {
    await site.goto(`${WEB_TEST_ORIGIN}${gamePath(game)}`);
    await expect(site.getByRole('heading', { level: 1 })).toHaveText(game.title);
    await expect(site.locator('[data-ad-placement]')).toHaveCount(0);
  }).toPass({ timeout: Math.max(end.at - Date.now(), 0) + 60_000, intervals: [5_000] });
  expect(Date.now(), 'the campaign showed until its end').toBeGreaterThanOrEqual(end.at);
});
