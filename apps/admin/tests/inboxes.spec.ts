/**
 * P6-AD-06 and P6-AD-07 in a real browser, against the real API: a contact message sent through the public
 * route is triaged in its drawer (status, priority, a note, the resolution with its reason) and leaves the
 * open list; a game report opens from the staff email's link, and Hide game disables the game and
 * resolves the report with the same reason. The sidebar counts what is open; axe passes on each screen.
 */
import { randomBytes } from 'node:crypto';

import type { Page } from '@playwright/test';
import { z } from 'zod';

import { axeViolations, expect, test } from './support/fixtures';
import {
  createTestGame,
  deleteTestGames,
  markTestGamePublished,
  readTestGame,
} from './support/games';
import {
  deleteContactMessages,
  deleteGameReports,
  sendContactMessage,
  sendGameReport,
} from './support/inbox';

const ListSchema = z.object({ data: z.array(z.object({ id: z.string() })) });

function suffix(): string {
  return randomBytes(3).toString('hex');
}

/** The heading is there and nothing is loading. */
async function settled(page: Page, heading: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Main' });

let madeSubject: string | null = null;
let madeGameId: string | null = null;

test.afterEach(async () => {
  if (madeSubject !== null) {
    await deleteContactMessages(madeSubject);
    madeSubject = null;
  }
  if (madeGameId !== null) {
    await deleteGameReports(madeGameId);
    madeGameId = null;
  }
});
test.afterEach(deleteTestGames);

test('a contact message is triaged, noted and resolved in its drawer', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['content-manager'] });
  const subject = `Black screen ${suffix()}`;
  madeSubject = subject;
  await sendContactMessage({
    name: 'Mia Visitor',
    email: 'mia@example.test',
    subject,
    message: 'The game stays black. <script>alert(1)</script>',
  });

  await page.goto('/inbox/contact');
  await settled(page, 'Contact messages');
  await expect(
    sidebar(page).getByRole('link', { name: /^Contact messages \(\d+ waiting\)$/ }),
  ).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search by name, email or subject' }).fill(subject);
  await expect(page).toHaveURL(/\?q=Black\+screen/);
  await page.getByRole('button', { name: subject, exact: true }).click();
  await expect(page).toHaveURL(/\/inbox\/contact\?q=.+&open=[0-9a-f-]{36}$/);
  const drawer = page.getByRole('dialog', { name: subject });
  await expect(drawer.getByText('The game stays black. <script>alert(1)</script>')).toBeVisible();
  await expect(drawer.getByRole('link', { name: 'Reply by email' })).toHaveAttribute(
    'href',
    `mailto:mia@example.test?subject=${encodeURIComponent(`Re: ${subject}`)}`,
  );
  expect(await axeViolations(page)).toEqual([]);

  const form = drawer.getByRole('form', { name: 'Status and priority of the message' });
  await form.getByRole('combobox', { name: 'Status' }).selectOption('IN_PROGRESS');
  await form.getByRole('combobox', { name: 'Priority' }).selectOption('HIGH');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Changes saved')).toBeVisible();
  const history = drawer.getByRole('list', { name: 'History' });
  await expect(history.getByRole('listitem')).toHaveCount(2);

  await drawer.getByRole('textbox', { name: 'Add a note' }).fill('Asked the game team.');
  await drawer.getByRole('button', { name: 'Add note' }).click();
  await expect(
    drawer.getByRole('list', { name: 'Internal notes' }).getByText('Asked the game team.'),
  ).toBeVisible();

  await form.getByRole('combobox', { name: 'Status' }).selectOption('RESOLVED');
  await form.getByRole('textbox', { name: 'Reason for the status change' }).fill('Fixed by QA');
  await form.getByRole('textbox', { name: 'Resolution' }).fill('The game was re-uploaded.');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(history.getByRole('listitem')).toHaveCount(4);
  await expect(history).toContainText('Fixed by QA');
  await expect(history).toContainText('The game was re-uploaded.');

  // Resolved, it leaves the open list behind the drawer.
  await drawer.getByRole('button', { name: 'Close' }).click();
  await expect(page).not.toHaveURL(/open=/);
  await expect(page.getByRole('button', { name: subject, exact: true })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Status' }).selectOption('RESOLVED');
  await expect(page.getByRole('button', { name: subject, exact: true })).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
});

test('a report opens from its link, and Hide game disables the game and resolves the report', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['game-manager'] });
  const title = `Reported Game ${suffix()}`;
  const game = await createTestGame(page, title, []);
  madeGameId = game.id;
  await markTestGamePublished(game.id);
  await sendGameReport(game.slug, { reason: 'NOT_LOADING', message: 'Stays black.' });
  await sendGameReport(game.slug, {
    reason: 'COPYRIGHT',
    message: 'This is <b>my</b> game.',
    reporterEmail: 'owner@example.test',
  });
  const listed = await page.request.get(
    `/api/v1/admin/game-reports?gameId=${game.id}&reason=COPYRIGHT`,
  );
  const reportId = ListSchema.parse(await listed.json()).data[0]?.id ?? '';

  // The link of the staff email (BE-0028).
  await page.goto(`/inbox/game-reports?open=${reportId}`);
  const drawer = page.getByRole('dialog', { name: `Report about “${title}”` });
  await expect(drawer.getByText('This is <b>my</b> game.')).toBeVisible();
  await expect(drawer).toContainText('2 open reports for this game.');
  await expect(drawer.getByRole('link', { name: 'Open the game editor' })).toHaveAttribute(
    'href',
    `/games/${game.id}`,
  );
  await expect(drawer.getByRole('link', { name: /Public page/ })).toHaveAttribute(
    'href',
    new RegExp(`/games/${game.slug}$`),
  );
  await expect(drawer.locator('[aria-busy="true"]')).toHaveCount(0);
  expect(await axeViolations(page)).toEqual([]);

  await drawer.getByRole('button', { name: 'Hide game' }).click();
  const confirm = page.getByRole('alertdialog', { name: `Hide “${title}” now?` });
  await expect(confirm.getByRole('button', { name: 'Hide game' })).toBeDisabled();
  await confirm.getByRole('textbox', { name: 'Reason (required)' }).fill('Copyright claim');
  await confirm.getByRole('button', { name: 'Hide game' }).click();
  await expect(drawer.getByText(/This game is disabled/)).toBeVisible();
  const history = drawer.getByRole('list', { name: 'History' });
  await expect(history).toContainText('Copyright claim');
  await expect(history).toContainText('Resolved');
  await expect(drawer.getByRole('link', { name: /Public page/ })).toHaveCount(0);
  expect((await readTestGame(page, game.id)).status).toBe('PUBLISHED');
  const disabled = await page.request.get(`/api/v1/admin/games/${game.id}`);
  expect(
    z.object({ data: z.object({ isDisabled: z.boolean() }) }).parse(await disabled.json()).data
      .isDisabled,
  ).toBe(true);

  // The other report of the game stays open, and its row says the game is disabled.
  await drawer.getByRole('button', { name: 'Close' }).click();
  await settled(page, 'Game reports');
  const row = page.getByRole('row').filter({ has: page.getByRole('button', { name: title }) });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Disabled');
  await expect(row).toContainText('Does not load');
  expect(await axeViolations(page)).toEqual([]);
});
