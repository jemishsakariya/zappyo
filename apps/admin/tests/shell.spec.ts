/**
 * P1-AD-12: the layout shell in a real browser at desktop, tablet and phone widths. From 1280px the
 * sidebar is open, from 1024px it shows icons only, below 1024px it is an overlay; the choice made with
 * the menu button survives a reload with no flash; the skip link and the menus work from the keyboard;
 * nothing scrolls sideways on a phone; and axe finds nothing in either theme.
 */
import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';

const SIDEBAR_OPEN_PX = 248;
const SIDEBAR_RAIL_PX = 64;

async function sidebarWidth(page: Page): Promise<number> {
  const box = await page.locator('#panel-sidebar').boundingBox();
  return box?.width ?? 0;
}

/** `within`: only that part, for a menu that hides the rest of the page from screen readers while open. */
async function expectNoAxeViolations(page: Page, within?: string): Promise<void> {
  const builder = new AxeBuilder({ page });
  const results = await (within === undefined ? builder : builder.include(within)).analyze();
  expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
}

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('desktop: the sidebar is open, the menu button switches it to icons and the choice stays', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const sidebar = page.getByRole('navigation', { name: 'Main' });
  await expect(sidebar.getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(sidebar.getByText('Admin users')).toBeVisible();
  expect(await sidebarWidth(page)).toBe(SIDEBAR_OPEN_PX);

  const toggle = page.getByRole('button', { name: 'Toggle menu' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(await sidebarWidth(page)).toBe(SIDEBAR_RAIL_PX);
  // Icons only: the names stay for screen readers, clipped to nothing on screen.
  const label = await sidebar.getByText('Admin users').boundingBox();
  expect(label?.width ?? 0).toBeLessThanOrEqual(1);

  // The saved choice is applied before the first paint: no frame shows the open sidebar.
  await page.addInitScript(() => {
    new MutationObserver(() => {
      const aside = document.getElementById('panel-sidebar');
      if (aside !== null && aside.getBoundingClientRect().width > 64) {
        document.documentElement.dataset.flashed = 'yes';
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Toggle menu' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  expect(await sidebarWidth(page)).toBe(SIDEBAR_RAIL_PX);
  await expect(page.locator('html')).not.toHaveAttribute('data-flashed', 'yes');
});

test('laptop: between 1024 and 1279px the sidebar shows icons with their names as tooltips', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto('/');
  expect(await sidebarWidth(page)).toBe(SIDEBAR_RAIL_PX);
  const roles = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Roles' });
  await expect(roles).toBeVisible();
  await expect(roles).toHaveAttribute('title', 'Roles');
});

test('tablet: the sidebar is an overlay that opens from the menu button and closes with Esc', async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 1000 });
  await page.goto('/');
  await expect(page.locator('#panel-sidebar')).toBeHidden();

  const toggle = page.getByRole('button', { name: 'Toggle menu' });
  await toggle.click();
  const overlay = page.getByRole('dialog', { name: 'Menu' });
  await expect(overlay.getByRole('link', { name: 'Admin users' })).toBeVisible();
  await expectNoAxeViolations(page);
  await page.keyboard.press('Escape');
  await expect(overlay).toBeHidden();
  await expect(toggle).toBeFocused();
});

test('keyboard: the skip link goes to the page, the user menu opens and closes', async ({
  page,
}) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();

  const account = page.getByRole('button', { name: /^Account menu for / });
  await account.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'My account' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toBeHidden();
  await expect(account).toBeFocused();
});

test('the theme toggle switches the panel and remembers the choice', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded') === null) {
      localStorage.setItem('zappyo:admin-theme:v1', 'dark');
      sessionStorage.setItem('seeded', 'yes');
    }
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Switch to light theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByRole('button', { name: 'Switch to dark theme' })).toBeVisible();
});

test('phone: nothing scrolls sideways and the shell passes axe in both themes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const theme of ['dark', 'light']) {
    await page.addInitScript((name) => {
      localStorage.setItem('zappyo:admin-theme:v1', name);
    }, theme);
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.getByRole('button', { name: 'Toggle menu' })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
    await expectNoAxeViolations(page);
  }
});

test('desktop: the shell passes axe in both themes, with the user menu open', async ({ page }) => {
  for (const theme of ['dark', 'light']) {
    await page.addInitScript((name) => {
      localStorage.setItem('zappyo:admin-theme:v1', name);
    }, theme);
    await page.goto('/');
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: /^Account menu for / }).click();
    await expect(page.getByRole('menu')).toBeVisible();
    await expectNoAxeViolations(page, '[role=menu]');
    await page.keyboard.press('Escape');
  }
});

test('the icon column: 40px squares in the middle, no scrollbar beside them', async ({ page }) => {
  // Low enough that the links do not fit and the column scrolls.
  await page.setViewportSize({ width: 1100, height: 600 });
  await page.goto('/games');
  const sidebar = page.locator('#panel-sidebar');
  const current = sidebar.locator('a[aria-current="page"]');
  await expect(current).toHaveAttribute('title', 'Games');

  const column = await sidebar.boundingBox();
  const middle = (column?.x ?? 0) + (column?.width ?? 0) / 2;
  for (const part of [current, current.locator('svg')]) {
    const box = await part.boundingBox();
    // The column's 1px border on the right moves the middle by half a pixel.
    expect(Math.abs((box?.x ?? 0) + (box?.width ?? 0) / 2 - middle)).toBeLessThanOrEqual(1);
  }
  const square = await current.boundingBox();
  expect([square?.width, square?.height]).toEqual([40, 40]);

  const scroller = await sidebar.getByRole('navigation', { name: 'Main' }).evaluate((nav) => {
    const box = nav.parentElement;
    return box === null
      ? null
      : {
          scrolls: box.scrollHeight > box.clientHeight,
          barWidth: box.offsetWidth - box.clientWidth,
        };
  });
  expect(scroller).toEqual({ scrolls: true, barWidth: 0 });
});

test('the account button is as high and as round as the theme button', async ({ page }) => {
  await page.goto('/');
  const shape = (name: RegExp) =>
    page
      .getByRole('banner')
      .getByRole('button', { name })
      .evaluate((node) => {
        const box = node.getBoundingClientRect();
        return { top: box.top, height: box.height, radius: getComputedStyle(node).borderRadius };
      });
  expect(await shape(/^Account menu for /)).toEqual(await shape(/^Switch to /));
});
