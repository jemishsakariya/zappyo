/**
 * P4-FE-11: every menu of the shell comes from the navigation resource. Menus are added, reordered, hidden
 * and removed as the API stores them (rows written straight to the database), and after the `navigation`
 * cache refresh the header, sidebar, footer and social links follow, with a safe `rel` on links to other
 * sites. It changes every page, so it runs in "Site-wide Chromium" (playwright.config.ts).
 */
import { randomUUID } from 'node:crypto';

import { type Locator, type Page } from '@playwright/test';

import { refreshCaches } from '../support/cache-refresh';
import { expect, test } from '../support/csp-test';
import { withClient } from '../support/database';

type Location = 'HEADER' | 'SIDEBAR' | 'FOOTER' | 'SOCIAL';

type TestItem = {
  readonly label: string;
  readonly linkType: 'INTERNAL_PATH' | 'EXTERNAL';
  readonly target: string;
  readonly icon?: string;
  readonly opensNewTab?: boolean;
  readonly isVisible?: boolean;
};

/** Every label starts with this, so the test finds only its own links. */
const PREFIX = 'Nav test';
const RUN = randomUUID().slice(0, 8);
const menuIds: string[] = [];

/** Stores a menu and its items as the API does, after every menu already at its location. */
async function addMenu(
  location: Location,
  title: string,
  items: readonly TestItem[],
): Promise<string> {
  const menuId = randomUUID();
  menuIds.push(menuId);
  await withClient(async (client) => {
    await client.query(
      `insert into navigation_menus (id, key, location, title, sort_order, updated_at)
       values ($1, $2, $3, $4, 1000, now())`,
      [menuId, `nav-test-${RUN}-${location.toLowerCase()}`, location, title],
    );
    for (const [index, item] of items.entries()) {
      await client.query(
        `insert into navigation_items
           (id, menu_id, label, link_type, target, icon, opens_new_tab, is_visible, sort_order, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())`,
        [
          randomUUID(),
          menuId,
          item.label,
          item.linkType,
          item.target,
          item.icon ?? null,
          item.opensNewTab ?? false,
          item.isVisible ?? true,
          index,
        ],
      );
    }
  });
  return menuId;
}

async function removeTestMenus(): Promise<void> {
  if (menuIds.length === 0) {
    return;
  }
  await withClient(async (client) => {
    await client.query('delete from navigation_menus where id = any($1::uuid[])', [menuIds]);
  });
  menuIds.length = 0;
}

/** The labels of this test's links inside one landmark, in page order. */
async function testLabels(landmark: Locator): Promise<string[]> {
  const labels = await landmark.getByRole('link').allTextContents();
  return labels.filter((label) => label.startsWith(PREFIX));
}

/** The `sameAs` list of the site's `Organization` structured data (none when it has no profiles). */
async function organizationSameAs(page: Page): Promise<unknown> {
  const scripts = await page
    .locator('script[type="application/ld+json"]')
    .evaluateAll((elements) => elements.map((element) => element.textContent));
  for (const text of scripts) {
    const parsed: unknown = JSON.parse(text);
    const graph: unknown[] =
      typeof parsed === 'object' &&
      parsed !== null &&
      '@graph' in parsed &&
      Array.isArray(parsed['@graph'])
        ? parsed['@graph']
        : [];
    for (const node of graph) {
      if (
        typeof node === 'object' &&
        node !== null &&
        '@type' in node &&
        node['@type'] === 'Organization'
      ) {
        return 'sameAs' in node ? node.sameAs : [];
      }
    }
  }
  throw new Error('The page has no Organization structured data.');
}

test.describe('menus from the admin panel', () => {
  test.describe.configure({ mode: 'serial' });

  test.afterAll(async ({ request }) => {
    await removeTestMenus();
    await refreshCaches(request, ['navigation']);
  });

  test('added menus appear in the header, sidebar and footer after a refresh', async ({
    page,
    request,
  }) => {
    await addMenu('HEADER', 'Header test', [
      { label: `${PREFIX} all games`, linkType: 'INTERNAL_PATH', target: '/games' },
    ]);
    const sidebarMenu = await addMenu('SIDEBAR', 'Sidebar test', [
      {
        label: `${PREFIX} trending`,
        linkType: 'INTERNAL_PATH',
        target: '/trending-games',
        icon: 'trending',
      },
      { label: `${PREFIX} hidden`, linkType: 'INTERNAL_PATH', target: '/games', isVisible: false },
      {
        label: `${PREFIX} studio`,
        linkType: 'EXTERNAL',
        target: 'https://studio.example.com/',
        icon: 'rocket',
        opensNewTab: true,
      },
    ]);
    await addMenu('FOOTER', `${PREFIX} column`, [
      { label: `${PREFIX} new games`, linkType: 'INTERNAL_PATH', target: '/new-games' },
      { label: `${PREFIX} partner`, linkType: 'EXTERNAL', target: 'https://partner.example.com/' },
    ]);
    await addMenu('SOCIAL', 'Social test', [
      {
        label: `${PREFIX} YouTube`,
        linkType: 'EXTERNAL',
        target: 'https://youtube.example.com/@zappyo',
        opensNewTab: true,
      },
    ]);
    await refreshCaches(request, ['navigation']);
    await page.goto('/');

    const header = page.getByRole('navigation', { name: 'Header' });
    await expect(header.getByRole('link', { name: `${PREFIX} all games` })).toHaveAttribute(
      'href',
      '/games',
    );

    const main = page.getByRole('navigation', { name: 'Main' });
    expect(await testLabels(main)).toEqual([`${PREFIX} trending`, `${PREFIX} studio`]);
    const trending = main.getByRole('link', { name: `${PREFIX} trending` });
    await expect(trending.locator('svg')).toHaveCount(1);
    await expect(trending).not.toHaveAttribute('rel');
    const studio = main.getByRole('link', { name: `${PREFIX} studio` });
    await expect(studio).toHaveAttribute('href', 'https://studio.example.com/');
    await expect(studio).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(studio).toHaveAttribute('target', '_blank');
    // An icon the website does not know (the API reads it as none) leaves the square empty.
    await expect(studio.locator('svg')).toHaveCount(0);

    const footer = page.getByRole('contentinfo');
    await expect(footer.getByRole('heading', { name: `${PREFIX} column` })).toBeVisible();
    expect(await testLabels(footer)).toEqual([
      `${PREFIX} YouTube`,
      `${PREFIX} new games`,
      `${PREFIX} partner`,
    ]);
    const partner = footer.getByRole('link', { name: `${PREFIX} partner` });
    await expect(partner).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(partner).not.toHaveAttribute('target');
    const youtube = page
      .getByRole('navigation', { name: 'Social' })
      .getByRole('link', { name: `${PREFIX} YouTube` });
    await expect(youtube).toHaveAttribute('target', '_blank');
    await expect(youtube).toHaveAttribute('rel', 'noopener noreferrer');
    expect(await organizationSameAs(page)).toEqual(['https://youtube.example.com/@zappyo']);

    // Reorder: the studio link first; then show the hidden link.
    await withClient(async (client) => {
      await client.query(
        `update navigation_items set sort_order = case label when $2 then 0 when $3 then 1 else 2 end,
           is_visible = true, updated_at = now()
         where menu_id = $1`,
        [sidebarMenu, `${PREFIX} studio`, `${PREFIX} hidden`],
      );
    });
    await refreshCaches(request, ['navigation']);
    await page.reload();
    expect(await testLabels(page.getByRole('navigation', { name: 'Main' }))).toEqual([
      `${PREFIX} studio`,
      `${PREFIX} hidden`,
      `${PREFIX} trending`,
    ]);
  });

  test('hidden and removed menus leave every place after a refresh', async ({ page, request }) => {
    await withClient(async (client) => {
      await client.query(
        `update navigation_menus set is_visible = false, updated_at = now()
         where id = any($1::uuid[]) and location = 'FOOTER'`,
        [menuIds],
      );
    });
    await removeTestMenusExceptFooter();
    await refreshCaches(request, ['navigation']);
    await page.goto('/');

    await expect(page.getByRole('navigation', { name: 'Header' })).toHaveCount(0);
    expect(await testLabels(page.getByRole('navigation', { name: 'Main' }))).toEqual([]);
    const footer = page.getByRole('contentinfo');
    await expect(footer.getByRole('heading', { name: `${PREFIX} column` })).toHaveCount(0);
    expect(await testLabels(footer)).toEqual([]);
    expect(await organizationSameAs(page)).toEqual([]);
  });
});

/** Deletes this test's menus except the (hidden) footer one, which the next step checks stays out. */
async function removeTestMenusExceptFooter(): Promise<void> {
  await withClient(async (client) => {
    const removed = await client.query<{ id: string }>(
      `delete from navigation_menus where id = any($1::uuid[]) and location <> 'FOOTER' returning id`,
      [menuIds],
    );
    const removedIds = new Set(removed.rows.map((row) => row.id));
    const kept = menuIds.filter((id) => !removedIds.has(id));
    menuIds.length = 0;
    menuIds.push(...kept);
  });
}
