/**
 * P6-FE-06 (closed state): while developer submissions are closed (the `submissions.isOpen` setting off, or
 * the `developer-terms` page not published, decision 0028 section 3), the homepage's developer blocks and
 * the footer's links to `/submit-game` are left out and `/submit-game` shows a notice saying why instead
 * of the form; opening submissions again brings them back. The
 * setting changes every page, so this runs in "Site-wide Chromium" (playwright.config.ts).
 */
import { randomUUID } from 'node:crypto';

import { type Page } from '@playwright/test';

import { fakeBotCheck } from '../support/bot-check-fake';
import { refreshCaches } from '../support/cache-refresh';
import { expect, test } from '../support/csp-test';
import { withClient } from '../support/database';
import {
  refreshHomepage,
  replaceHomepage,
  restoreHomepage,
  type SavedHomepage,
} from '../support/homepage-state';
import {
  closeSubmissions,
  openSubmissions,
  restoreSubmissions,
  saveSubmissions,
  type SavedSubmissions,
} from '../support/submissions-state';

const MENU_TITLE = 'Developers (test)';
const FOOTER_LINK = 'Submit a game (test)';
const OTHER_LINK = 'Developer FAQ (test)';
/** The standalone developer block, and the one sharing the intro's panel. */
const DEVELOPER_HEADINGS = ['Make games?', 'Have a game of your own?'];

let savedHomepage: SavedHomepage | undefined;
let savedSubmissions: SavedSubmissions | undefined;
const menuId = randomUUID();

async function addFooterMenu(): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `insert into navigation_menus (id, key, location, title, sort_order, updated_at)
       values ($1, $2, 'FOOTER', $3, 1000, now())`,
      [menuId, `submissions-test-${menuId.slice(0, 8)}`, MENU_TITLE],
    );
    const items = [
      [FOOTER_LINK, '/submit-game'],
      [OTHER_LINK, '/faq'],
    ];
    for (const [index, [label, target]] of items.entries()) {
      await client.query(
        `insert into navigation_items
           (id, menu_id, label, link_type, target, opens_new_tab, is_visible, sort_order, updated_at)
         values ($1, $2, $3, 'INTERNAL_PATH', $4, false, true, $5, now())`,
        [randomUUID(), menuId, label, target, index],
      );
    }
  });
}

async function expectDeveloperBlocks(page: Page, shown: boolean): Promise<void> {
  const main = page.getByRole('main');
  for (const heading of DEVELOPER_HEADINGS) {
    await expect(main.getByRole('heading', { level: 2, name: heading })).toHaveCount(shown ? 1 : 0);
  }
  await expect(main.getByRole('link', { name: 'Submit your game' })).toHaveCount(shown ? 2 : 0);
  // The intro text stays either way.
  await expect(main.getByRole('heading', { level: 2, name: 'Free browser games' })).toBeVisible();
}

/**
 * `/submit-game` still explains the programme; the form, or the notice saying why it is closed, follows
 * the setting (P6-FE-06).
 */
async function expectSubmitPage(page: Page, notice: string | null): Promise<void> {
  await page.goto('/submit-game');
  const main = page.getByRole('main');
  await expect(
    main.getByRole('heading', { level: 2, name: 'Submission requirements' }),
  ).toBeVisible();
  await expect(main.getByRole('button', { name: 'Send and add files' })).toHaveCount(
    notice === null ? 1 : 0,
  );
  await expect(main.getByRole('link', { name: 'Go to the form' })).toHaveCount(
    notice === null ? 1 : 0,
  );
  if (notice !== null) {
    await expect(main.getByRole('heading', { name: notice })).toBeVisible();
  }
}

async function expectFooterLink(page: Page, shown: boolean): Promise<void> {
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByRole('link', { name: FOOTER_LINK })).toHaveCount(shown ? 1 : 0);
  // The menu's other link, and so the menu, stay.
  await expect(footer.getByRole('link', { name: OTHER_LINK })).toHaveAttribute('href', '/faq');
}

test.beforeAll(async ({ request }) => {
  savedSubmissions = await saveSubmissions();
  savedHomepage = await replaceHomepage([
    { key: 'test-developer-alone', title: 'Developers', type: 'DEVELOPER_CTA' },
    {
      key: 'test-intro',
      title: 'Free browser games',
      type: 'SEO_TEXT',
      settings: { bodyHtml: '<p>Every game here runs in your browser.</p>' },
    },
    {
      key: 'test-developer-intro',
      title: 'Developers',
      type: 'DEVELOPER_CTA',
      settings: { heading: 'Have a game of your own?' },
    },
  ]);
  await addFooterMenu();
  await refreshHomepage(request);
  await refreshCaches(request, ['navigation']);
  await openSubmissions(request);
});

test.afterAll(async ({ request }) => {
  await withClient((client) =>
    client.query('delete from navigation_menus where id = $1', [menuId]),
  );
  if (savedHomepage !== undefined) {
    await restoreHomepage(savedHomepage);
  }
  if (savedSubmissions !== undefined) {
    await restoreSubmissions(request, savedSubmissions);
  }
  await refreshHomepage(request);
  await refreshCaches(request, ['navigation']);
});

test('closing submissions hides the developer blocks and the footer link, and opening shows them again', async ({
  page,
  request,
}) => {
  // The form's bot check is faked: no test reaches Cloudflare.
  await fakeBotCheck(page, 'pass');
  await page.goto('/');
  await expectDeveloperBlocks(page, true);
  await expectFooterLink(page, true);

  await closeSubmissions(request, 'setting');
  await page.reload();
  await expectDeveloperBlocks(page, false);
  await expectFooterLink(page, false);
  // Every page's footer follows, not only the homepage's.
  await page.goto('/faq');
  await expectFooterLink(page, false);
  await expectSubmitPage(page, 'Submissions are closed for now');

  await openSubmissions(request);
  await page.goto('/');
  await expectDeveloperBlocks(page, true);
  await expectFooterLink(page, true);
  await expectSubmitPage(page, null);
});

test('taking the developer terms back to a draft closes submissions too', async ({
  page,
  request,
}) => {
  await fakeBotCheck(page, 'pass');
  await openSubmissions(request);
  await closeSubmissions(request, 'terms');
  await page.goto('/');
  await expectDeveloperBlocks(page, false);
  await expectFooterLink(page, false);
  await expectSubmitPage(page, 'Submissions open soon');

  await openSubmissions(request);
  await page.goto('/');
  await expectDeveloperBlocks(page, true);
  await expectFooterLink(page, true);
  await expectSubmitPage(page, null);
});
