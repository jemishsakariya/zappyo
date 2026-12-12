/**
 * P2-AD-26: the Games settings screen in a real browser, against the real API. A domain an external game
 * was refused for is reached from the game's "Add it to the trusted domains" link, added, and the next
 * check gets past the domain. The retention numbers are kept after a reload. A wrong line is shown on the
 * field, and a save made from an older version opens the stale-update dialog. axe passes on each. Each test
 * holds the settings lock and puts the group back as it found it.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { csrfToken } from './support/categories';
import { createTestGame, deleteTestGames } from './support/games';
import { waitForHydration } from './support/hydration';
import {
  holdGamesSettings,
  readGamesSettings,
  writeGamesSettings,
  type GamesSettingsGroup,
} from './support/settings';
import { ADMIN_TEST_ORIGIN } from './support/test-servers';

function suffix(): string {
  return randomBytes(3).toString('hex');
}

async function expectNoAxeViolations(page: Page): Promise<void> {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

const settingsForm = (page: Page) => page.getByRole('form', { name: 'Games settings' });
const domainsBox = (page: Page) =>
  settingsForm(page).getByRole('textbox', { name: 'Trusted external domains' });
const keptBox = (page: Page) =>
  settingsForm(page).getByRole('spinbutton', { name: /Inactive versions kept per game/ });

async function openSettings(page: Page): Promise<void> {
  await page.goto('/system/settings');
  await expect(page).toHaveURL('/system/settings/games');
  await expect(settingsForm(page)).toBeVisible();
  await waitForHydration(settingsForm(page));
}

/** Checks an external game's address on its Game configuration tab. */
async function checkAddress(page: Page, address: string): Promise<void> {
  const form = page.getByRole('form', { name: 'Game address' });
  await form.getByRole('textbox', { name: /Game address/ }).fill(address);
  await form.getByRole('button', { name: 'Check URL' }).click();
  await expect(page.getByText('Address checked and saved').last()).toBeVisible();
}

const checks = (page: Page) =>
  page.getByRole('form', { name: 'Game address' }).getByRole('list', { name: 'Address checks' });

let release: (() => Promise<void>) | null = null;
let before: GamesSettingsGroup | null = null;

test.beforeEach(async ({ page, context }) => {
  test.slow();
  await signInThroughApi(context, await createTestAdmin());
  release = await holdGamesSettings();
  before = await readGamesSettings(page);
});

test.afterEach(async ({ page }) => {
  try {
    if (before !== null) {
      await writeGamesSettings(page, before.values);
    }
  } finally {
    before = null;
    await release?.();
    release = null;
  }
});

test.afterEach(deleteTestGames);

test('a refused domain is added from the game, and the next check gets past it', async ({
  page,
}) => {
  const domain = `${suffix()}.settings-check.test`;
  const game = await createTestGame(page, `Trusted Domain ${suffix()}`, []);
  const moved = await page.request.patch(`/api/v1/admin/games/${game.id}`, {
    headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
    data: { integrationMethod: 'EXTERNAL_URL', updatedAt: game.updatedAt },
  });
  expect(moved.status()).toBe(200);
  await page.goto(`/games/${game.id}/configuration`);
  await waitForHydration(page.getByRole('form', { name: 'Game address' }));
  await checkAddress(page, `https://play.${domain}/game`);
  await expect(checks(page).getByRole('listitem').nth(1)).toContainText(
    'The domain is on the allowed list: failed',
  );

  await page.getByRole('link', { name: 'Add it to the trusted domains' }).click();
  await expect(page).toHaveURL('/system/settings/games');
  await expect(settingsForm(page)).toBeVisible();
  await waitForHydration(settingsForm(page));
  await expect(
    page
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('link', { name: 'Games' }),
  ).toHaveAttribute('aria-current', 'page');
  await expectNoAxeViolations(page);
  const kept = before?.values.keptInactiveBuilds === 50 ? 49 : 50;
  await domainsBox(page).fill(
    [...(before?.values.trustedExternalDomains ?? []), domain].join('\n'),
  );
  await keptBox(page).fill(String(kept));
  await settingsForm(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Games settings saved')).toBeVisible();
  expect((await readGamesSettings(page)).values).toMatchObject({
    trustedExternalDomains: expect.arrayContaining([domain]),
    keptInactiveBuilds: kept,
  });

  await page.reload();
  await expect(domainsBox(page)).toHaveValue(new RegExp(domain.replaceAll('.', '\\.')));
  await expect(keptBox(page)).toHaveValue(String(kept));

  // The API reads the list on every check: the domain now passes, and the check goes on to the page,
  // which does not exist.
  await page.goto(`/games/${game.id}/configuration`);
  await waitForHydration(page.getByRole('form', { name: 'Game address' }));
  await checkAddress(page, `https://play.${domain}/game-2`);
  await expect(checks(page).getByRole('listitem').nth(1)).toContainText(
    'The domain is on the allowed list: passed',
  );
  await expect(checks(page).getByRole('listitem').nth(2)).toContainText('The page answers: failed');
  await expect(page.getByRole('link', { name: 'Add it to the trusted domains' })).toHaveCount(0);
});

test('a wrong line is shown on the field, and nothing is saved', async ({ page }) => {
  await openSettings(page);
  await domainsBox(page).fill('gamezop.com\nhttps://example.org/games');
  await settingsForm(page).getByRole('button', { name: 'Save' }).click();
  await expect(
    settingsForm(page).getByText(
      'Line 2: use a domain name such as gamezop.com, without https:// or a path.',
    ),
  ).toBeVisible();
  await expectNoAxeViolations(page);
  expect((await readGamesSettings(page)).updatedAt).toBe(before?.updatedAt);
});

test('a save made from an older version opens the stale-update dialog', async ({ page }) => {
  await openSettings(page);
  const mine = `${suffix()}.mine.test`;
  await domainsBox(page).fill(mine);

  // Someone else saves the group meanwhile.
  const theirs = `${suffix()}.theirs.test`;
  await writeGamesSettings(page, {
    ...(before?.values ?? { keptInactiveBuilds: 5, inactiveBuildMinAgeDays: 7 }),
    trustedExternalDomains: [theirs],
  });

  await settingsForm(page).getByRole('button', { name: 'Save' }).click();
  const dialog = page.getByRole('alertdialog', {
    name: 'Someone else saved this while you were editing',
  });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Trusted external domains:');
  await expectNoAxeViolations(page);

  await dialog.getByRole('button', { name: 'Load the latest version' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(domainsBox(page)).toHaveValue(theirs);
  await domainsBox(page).fill(`${theirs}\n${mine}`);
  await settingsForm(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Games settings saved')).toBeVisible();
  expect((await readGamesSettings(page)).values.trustedExternalDomains).toEqual([theirs, mine]);
});
