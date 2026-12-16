/**
 * P6-AD-11 in a real browser, against the real API: a reviewer finds a developer in the list, opens their
 * page with the submission and the game, and saves internal notes that are there after a reload. Someone
 * who can only view submissions reads the notes and has no form. axe passes on both screens.
 */
import { randomBytes } from 'node:crypto';

import type { Page } from '@playwright/test';

import { deleteDeveloper, seedDeveloper } from './support/developers';
import { axeViolations, expect, test } from './support/fixtures';
import { createTestGame, deleteTestGames } from './support/games';

function suffix(): string {
  return randomBytes(3).toString('hex');
}

async function settled(page: Page, heading: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

let madeDeveloperId: string | null = null;

test.afterEach(async () => {
  if (madeDeveloperId !== null) {
    await deleteDeveloper(madeDeveloperId);
    madeDeveloperId = null;
  }
});
test.afterEach(deleteTestGames);

test('a reviewer finds a developer, sees what they sent and keeps notes', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['submission-reviewer', 'game-manager'] });
  const tag = suffix();
  const game = await createTestGame(page, `Studio Game ${tag}`, []);
  const developer = await seedDeveloper(
    { name: `Pixel Forge ${tag}`, email: `forge-${tag}@example.test` },
    { submissionTitle: `Rocket Run ${tag}`, gameId: game.id },
  );
  madeDeveloperId = developer.id;

  await page.goto('/developers');
  await settled(page, 'Developers');
  await page.getByRole('searchbox', { name: 'Search by name or email' }).fill(developer.email);
  await expect(page).toHaveURL(/\?q=forge-/);
  const link = page.getByRole('link', { name: developer.name, exact: true });
  const row = page.getByRole('row').filter({ has: link });
  await expect(row).toContainText('Verified');
  await expect(row).toContainText('Test Contact');
  expect(await axeViolations(page)).toEqual([]);

  await link.click();
  await expect(page).toHaveURL(`/developers/${developer.id}`);
  await settled(page, developer.name);
  const submissions = page.getByRole('list', { name: 'Submissions' });
  await expect(submissions).toContainText(`Rocket Run ${tag}`);
  await expect(submissions).toContainText('Needs review');
  const games = page.getByRole('list', { name: 'Games' });
  await expect(games.getByRole('link', { name: `Studio Game ${tag}` })).toHaveAttribute(
    'href',
    `/games/${game.id}`,
  );
  expect(await axeViolations(page)).toEqual([]);

  const form = page.getByRole('form', { name: 'Internal notes' });
  await form.getByRole('textbox', { name: /Internal notes/ }).fill('Asked for a smaller zip.');
  await form.getByRole('button', { name: 'Save notes' }).click();
  await expect(page.getByText('Notes saved')).toBeVisible();
  await page.reload();
  await settled(page, developer.name);
  await expect(
    page
      .getByRole('form', { name: 'Internal notes' })
      .getByRole('textbox', { name: /Internal notes/ }),
  ).toHaveValue('Asked for a smaller zip.');
});

test('someone who only views submissions reads the notes without a form', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['game-manager'] });
  const tag = suffix();
  const developer = await seedDeveloper(
    {
      name: `Solo Studio ${tag}`,
      email: `solo-${tag}@example.test`,
      internalNotes: 'Answers <b>fast</b>.',
    },
    { submissionTitle: `Moon Miner ${tag}` },
  );
  madeDeveloperId = developer.id;

  await page.goto(`/developers/${developer.id}`);
  await settled(page, developer.name);
  await expect(page.getByText('Answers <b>fast</b>.')).toBeVisible();
  await expect(page.getByRole('form', { name: 'Internal notes' })).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Games' })).toHaveCount(0);
  await expect(page.getByText(/^No games yet/)).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
});
