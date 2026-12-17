/**
 * P8-AD-09: draws the pictures of the admin guide (kyp/adminpanel/admin-guide.md) from the real panel.
 * It is not a test of the panel and never runs with the suite: the "Admin guide" project alone picks up
 * `*.guide.ts` files. Run it after a change to a screen the guide shows:
 *
 *   pnpm --filter @zappyo/admin guide:images
 *
 * It needs the demo catalogue (`pnpm db:seed:demo`) for the game "Battle Fleet". It makes its own admin,
 * submission and page, and deletes the submission and the page at the end. Pictures are the light theme
 * at 1200 by 760, so they stay small.
 */
import path from 'node:path';

import type { Locator, Page } from '@playwright/test';
import { fixtureBytes, solidColourPng } from '@zappyo/test-fixtures';
import pg from 'pg';
import { z } from 'zod';

import { createTestAdmin, upcomingTotpCode } from './support/admin-accounts';
import { csrfToken } from './support/categories';
import { expect, test } from './support/fixtures';
import { waitForHydration } from './support/hydration';
import {
  deleteTestSubmission,
  sendTestSubmission,
  type TestSubmission,
} from './support/submissions';
import { requiredEnv } from './support/test-env';
import { ADMIN_TEST_ORIGIN } from './support/test-servers';

const IMAGES = path.join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'kyp',
  'adminpanel',
  'guide-images',
);
const DEMO_GAME = 'Battle Fleet';

test.use({ viewport: { width: 1200, height: 760 }, timezoneId: 'UTC', locale: 'en-GB' });

/** Saves the window, or one part of it, as `name`.png in the guide's folder. */
async function picture(page: Page, name: string, part?: Locator): Promise<void> {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  const file = path.join(IMAGES, `${name}.png`);
  await (part ?? page).screenshot({ path: file, animations: 'disabled', caret: 'hide' });
}

/** Runs SQL on the test database. */
async function withDatabase<T>(work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

const ListSchema = z.object({ data: z.array(z.object({ id: z.string(), title: z.string() })) });
const CreatedSchema = z.object({ data: z.object({ id: z.string() }) });

/** Opens a dialog from its button, takes its picture and closes it without doing anything. */
async function dialogPicture(page: Page, button: Locator, name: string): Promise<void> {
  await waitForHydration(button);
  await button.click();
  const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog'));
  await expect(dialog).toBeVisible();
  await picture(page, name, dialog);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
}

test('the pictures of the admin guide', async ({ page }) => {
  test.setTimeout(300_000);
  await page.addInitScript(() => {
    localStorage.setItem('zappyo:admin-theme:v1', 'light');
  });
  const admin = await createTestAdmin({ roles: ['super-admin'], twoFactor: true });
  // A friendly name in the top bar rather than the test's random one.
  await withDatabase((client) =>
    client.query("update admin_users set display_name = 'Alex Morgan' where id = $1", [admin.id]),
  );
  let submission: TestSubmission | null = null;
  let pageId: string | null = null;
  try {
    // 1. Signing in: the password, then the code from the phone.
    await page.goto('/login');
    const email = page.getByLabel('Email');
    await waitForHydration(email);
    await picture(page, 'sign-in');
    await email.fill(admin.email);
    await page.getByLabel('Password').fill(admin.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/login\/two-factor/);
    const code = page.getByLabel('Six-digit code');
    await waitForHydration(code);
    await picture(page, 'two-factor');
    // Typing the sixth digit sends the form. The code the set-up used cannot be used again, so the next one.
    await code.pressSequentially(upcomingTotpCode(admin.totpSecret ?? ''));
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await picture(page, 'dashboard');

    // 2. Games: the list, a new game, the builds and the publication tab of a demo game.
    await page.goto('/games');
    await expect(page.getByRole('heading', { level: 1, name: 'Games' })).toBeVisible();
    await picture(page, 'games-list');
    await page.goto('/games/new');
    await expect(page.getByRole('heading', { level: 1, name: 'New game' })).toBeVisible();
    await picture(page, 'new-game');

    const found = ListSchema.parse(
      await (
        await page.request.get(`/api/v1/admin/games?q=${encodeURIComponent(DEMO_GAME)}&page=1`)
      ).json(),
    ).data.find((game) => game.title === DEMO_GAME);
    if (found === undefined) {
      throw new Error(`The demo game ${DEMO_GAME} is missing. Run pnpm db:seed:demo.`);
    }
    await page.goto(`/games/${found.id}/builds`);
    await expect(page.getByRole('heading', { level: 1, name: DEMO_GAME })).toBeVisible();
    await picture(page, 'game-builds');
    await page.goto(`/games/${found.id}/publication`);
    await expect(page.getByRole('heading', { level: 1, name: DEMO_GAME })).toBeVisible();
    await picture(page, 'game-publication');
    await dialogPicture(
      page,
      page.getByRole('button', { name: 'Disable', exact: true }),
      'game-disable',
    );

    // 3. Advertising: the overview and the emergency switch.
    await page.goto('/ads');
    await expect(page.getByRole('heading', { level: 1, name: 'Advertising' })).toBeVisible();
    await picture(page, 'ads-overview');
    await dialogPicture(
      page,
      page.getByRole('button', { name: 'Turn all ads off', exact: true }),
      'ads-off',
    );

    // 4. A submission from a developer, as the reviewer sees it.
    submission = await sendTestSubmission(
      {
        gameTitle: 'Owl Run',
        developerName: 'Pixel Forge',
        email: 'studio@pixelforge.example',
        description: 'Fly the owl home before dawn. Tap to flap, avoid the branches.',
      },
      [
        { role: 'GAME_ZIP', fileName: 'owl-run.zip', bytes: fixtureBytes('html5-minimal.zip') },
        {
          role: 'ICON',
          fileName: 'icon.png',
          bytes: solidColourPng(256, 256, [255, 140, 0, 255]),
          mimeType: 'image/png',
        },
      ],
    );
    await page.goto(`/submissions/${submission.id}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Owl Run' })).toBeVisible();
    await picture(page, 'submission-review');

    // 5. A page of the website in its editor.
    const created = await page.request.post('/api/v1/admin/pages', {
      headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
      data: {
        title: 'About us',
        // The demo catalogue may have an About us page already; this one has an address of its own.
        slug: 'about-our-team',
        contentHtml: '<h2>Who we are</h2><p>Zappyo is a home for free browser games.</p>',
      },
    });
    expect(created.status(), await created.text()).toBe(201);
    pageId = CreatedSchema.parse(await created.json()).data.id;
    await page.goto(`/pages/${pageId}`);
    await expect(page.getByRole('heading', { level: 1, name: 'About us' })).toBeVisible();
    await expect(page.locator('.ProseMirror')).toBeVisible();
    await picture(page, 'page-editor');

    // 6. What an admin sees on a screen their role does not open.
    await page.goto('/no-access');
    await picture(page, 'no-access');
  } finally {
    if (submission !== null) {
      await deleteTestSubmission(submission);
    }
    if (pageId !== null) {
      const id = pageId;
      await withDatabase((client) => client.query('delete from content_pages where id = $1', [id]));
    }
  }
});
