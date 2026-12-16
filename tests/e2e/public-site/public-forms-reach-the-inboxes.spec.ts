/**
 * The public forms reach the staff inboxes (P6-PL-04): a message sent on the website's `/contact-us`
 * appears in the admin panel's contact inbox, and a problem reported from a game page's report dialog
 * appears in the game reports inbox, each with what the visitor wrote, as text. The bot check is faked
 * (nothing reaches Cloudflare). Every browser comes from one address and the forms allow 5 messages and
 * 10 reports an hour from one, so each send takes its turn with the limit forgotten first
 * (`fixtures/submissions.ts`).
 */
import { expect, test } from '@playwright/test';
import { deleteContactMessages, deleteGameReports } from '@admin-tests/inbox';
import { CLICK_EFFECT_TIMEOUT_MS, clickUntil, waitForHydration } from '@admin-tests/hydration';
import { fakeBotCheck } from '@web-tests/bot-check-fake';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { deleteTestGames } from '../fixtures/game-builds';
import { uniqueTestAddress } from '../fixtures/mail-catcher';
import { deleteTestCategories } from '../fixtures/publication';
import {
  expectOnWebsite,
  gamePath,
  openWebsite,
  publishedGamesInNewCategory,
  uniqueSuffix,
} from '../fixtures/public-site';
import { adminListEntry, takeTurn } from '../fixtures/submissions';
import { WEB_TEST_ORIGIN } from '../fixtures/website';

let contactSubject: string | null = null;
let reportedGameId: string | null = null;

test.afterEach(async () => {
  if (contactSubject !== null) {
    await deleteContactMessages(contactSubject);
    contactSubject = null;
  }
  if (reportedGameId !== null) {
    await deleteGameReports(reportedGameId);
    reportedGameId = null;
  }
});
test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

test('a message sent on the contact page appears in the contact inbox', async ({
  page,
  context,
}) => {
  const reached = await fakeBotCheck(page, 'pass');
  const subject = `Sound stops on level 2 ${uniqueSuffix()}`;
  contactSubject = subject;
  const message = 'The sound stops after level 2. <script>alert(1)</script> & more.';

  await page.goto(`${WEB_TEST_ORIGIN}/contact-us`);
  await expect(page.getByText('Security check (test)')).toBeVisible();
  const name = page.getByLabel('Your name', { exact: true });
  await waitForHydration(name);
  await name.fill('Ada Lovelace');
  await page.getByLabel('Your email', { exact: true }).fill(uniqueTestAddress('contact'));
  await page.getByLabel('Topic', { exact: true }).selectOption({ label: 'A problem with a game' });
  await page.getByLabel('Subject', { exact: true }).fill(subject);
  await page.getByLabel('Message', { exact: true }).fill(message);
  await takeTurn('contact', async () => {
    await page.getByRole('button', { name: 'Send message' }).click();
    await expect(
      page.getByText(/Thank you\. Your message is on its way to the team\./),
    ).toBeVisible();
  });

  await signInThroughApi(context, await createTestAdmin({ roles: ['content-manager'] }));
  await page.goto('/inbox/contact');
  await expect(page.getByRole('heading', { level: 1, name: 'Contact messages' })).toBeVisible();
  const search = page.getByRole('searchbox', { name: 'Search by name, email or subject' });
  await waitForHydration(search);
  await search.fill(subject);
  const open = page.getByRole('button', { name: subject, exact: true });
  const row = adminListEntry(page, open);
  await expect(row).toContainText('New');
  await expect(row).toContainText('A problem with a game');
  // The searched list may draw itself again just as the click lands; a person would click again.
  const drawer = page.getByRole('dialog', { name: subject });
  await waitForHydration(open);
  await clickUntil(open, () => drawer.waitFor({ timeout: CLICK_EFFECT_TIMEOUT_MS }));
  await expect(drawer.getByText(message)).toBeVisible();
  expect(await drawer.locator('script').count()).toBe(0);
  expect(reached).toEqual([]);
});

test('a problem reported from a game page appears in the game reports inbox', async ({
  page,
  context,
}) => {
  await signInThroughApi(context, await createTestAdmin({ roles: ['game-manager'] }));
  const title = `Reported Game ${uniqueSuffix()}`;
  const {
    games: [game],
  } = await publishedGamesInNewCategory(page, `Reports ${uniqueSuffix()}`, [title]);
  if (game === undefined) {
    throw new Error('The game was not published.');
  }
  reportedGameId = game.id;
  const details = 'Space does <b>nothing</b> on the second level.';

  const site = await openWebsite(context);
  const reached = await fakeBotCheck(site, 'pass');
  const report = site
    .locator('section')
    .filter({ has: site.getByRole('heading', { level: 1, name: title }) })
    .getByRole('button', { name: 'Report a problem' });
  await expectOnWebsite(site, gamePath(game), async () => {
    await expect(report).toBeVisible({ timeout: 2_000 });
  });
  await waitForHydration(report);
  await report.click();
  const dialog = site.getByRole('dialog', { name: 'Report a problem' });
  await expect(dialog.getByText('Security check (test)')).toBeVisible();
  await dialog.getByRole('radio', { name: 'Broken controls' }).check();
  await dialog.getByLabel('Details (optional)').fill(details);
  await takeTurn('game-report', async () => {
    await dialog.getByRole('button', { name: 'Send report' }).click();
    await expect(site.getByText('Report sent. Thank you.')).toBeVisible();
  });
  await site.close();

  await page.goto(`/inbox/game-reports?gameId=${game.id}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Game reports' })).toBeVisible();
  const open = page.getByRole('button', { name: title, exact: true });
  const row = adminListEntry(page, open);
  await expect(row).toContainText('Controls do not work');
  await expect(row).toContainText('New');
  const drawer = page.getByRole('dialog', { name: `Report about “${title}”` });
  await waitForHydration(open);
  await clickUntil(open, () => drawer.waitFor({ timeout: CLICK_EFFECT_TIMEOUT_MS }));
  await expect(drawer.getByText(details)).toBeVisible();
  expect(await drawer.locator('b').count()).toBe(0);
  expect(reached).toEqual([]);
});
