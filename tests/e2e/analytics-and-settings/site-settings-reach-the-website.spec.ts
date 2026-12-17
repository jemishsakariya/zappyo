/**
 * P7-PL-03: what admins change on the settings screens reaches the public website, and the audit log says
 * who changed what and when. A new site name saved on the General settings screen is the website's; the
 * maintenance mode turned on from its screen (with the typed confirmation) closes the website to visitors
 * while the panel keeps working, and turned off opens it again; a publish, a role change and a settings
 * change are in the audit log under the admin who made them, at the time they made them; and the `ratings`
 * feature flag switched off on its screen removes the rating controls from the website's game page while
 * the API refuses ratings, until it is switched on again.
 *
 * Each changes the whole site, so they run in "Site-wide Chromium" (playwright.config.ts), one at a time.
 * Each holds its settings group's lock (shared with the admin panel's tests), and puts the group back as it
 * found it, waiting for the website to follow.
 */
import { expect, test, type Page } from '@playwright/test';
import { waitForHydration } from '@admin-tests/hydration';
import {
  holdSettingsGroup,
  readSettingsValues,
  writeSettingsValues,
  type LockedSettingsGroup,
} from '@admin-tests/settings';
import { z } from 'zod';

import {
  API_TEST_URL,
  createTestAdmin,
  signInThroughApi,
  type TestAdmin,
} from '../fixtures/admin-accounts';
import { deleteTestGames } from '../fixtures/game-builds';
import {
  adminHeaders,
  expectOnWebsite,
  gamePath,
  openWebsite,
  publishTestGame,
  uniqueSuffix,
} from '../fixtures/public-site';
import { createTestCategory, deleteTestCategories } from '../fixtures/publication';
import { WEB_TEST_ORIGIN } from '../fixtures/website';

/** The website reads the maintenance switch at most every 30 seconds; this leaves room for a slow page. */
const MAINTENANCE_SWITCH_MS = 45_000;

let admin: TestAdmin | undefined;
let restoreGroup: (() => Promise<void>) | null = null;
/** A role the test made, deleted after it. */
let madeRoleId: string | null = null;

function signedInAdmin(): TestAdmin {
  if (admin === undefined) {
    throw new Error('No admin is signed in.');
  }
  return admin;
}

test.beforeEach(async ({ context }) => {
  admin = await createTestAdmin();
  await signInThroughApi(context, admin);
});

/** Holds the group's lock for the test and puts its values back after it. */
async function holdGroup(page: Page, group: LockedSettingsGroup): Promise<void> {
  const release = await holdSettingsGroup(group);
  const before = await readSettingsValues(page, group);
  restoreGroup = async () => {
    try {
      await writeSettingsValues(page, group, before);
    } finally {
      await release();
    }
  };
}

test.afterEach(async ({ page }) => {
  try {
    await restoreGroup?.();
  } finally {
    restoreGroup = null;
  }
  if (madeRoleId !== null) {
    const deleted = await page.request.delete(`/api/v1/admin/roles/${madeRoleId}`, {
      headers: await adminHeaders(page),
    });
    expect(deleted.status(), await deleted.text()).toBe(204);
    madeRoleId = null;
  }
});
test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

/** The settings screen has loaded its group. */
async function settled(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

/** The website's header link home, named by the site name. */
function homeLink(site: Page, siteName: string) {
  return site.getByRole('banner').getByRole('link', { name: siteName, exact: true });
}

test('a site name saved on the General settings screen is the website’s', async ({
  page,
  context,
}) => {
  test.setTimeout(150_000);
  await holdGroup(page, 'general');
  const before = await readSettingsValues(page, 'general');
  const oldName = z.string().parse(before.siteName);
  const newName = `Zappyo ${uniqueSuffix()}`;

  await page.goto('/system/settings/general');
  await settled(page);
  const form = page.getByRole('form', { name: 'General settings' });
  const siteName = form.getByRole('textbox', { name: /Site name/ });
  await waitForHydration(siteName);
  await siteName.fill(newName);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^General settings saved/)).toBeVisible();

  const site = await openWebsite(context);
  await expectOnWebsite(site, '/', async () => {
    await expect(homeLink(site, newName)).toHaveAttribute('href', '/', { timeout: 2_000 });
  });
  // The sharing tags name the site too.
  await expect(site.locator('meta[property="og:site_name"]')).toHaveAttribute('content', newName);

  // Put back, and the website follows.
  await writeSettingsValues(page, 'general', before);
  await expectOnWebsite(site, '/', async () => {
    await expect(homeLink(site, oldName)).toBeVisible({ timeout: 2_000 });
  });
});

/** The status the website answers for its homepage. */
async function websiteStatus(page: Page): Promise<number> {
  return (await page.request.get(`${WEB_TEST_ORIGIN}/`, { maxRedirects: 0 })).status();
}

test('maintenance mode turned on from its screen closes the website while the panel works, then off', async ({
  page,
  context,
}) => {
  test.setTimeout(4 * MAINTENANCE_SWITCH_MS);
  await holdGroup(page, 'maintenance');
  const message = `Maintenance check ${uniqueSuffix()}. Back in a minute.`;
  restoreGroup = withWebsiteOpenAfter(page, restoreGroup);

  await page.goto('/system/settings/maintenance');
  await settled(page);
  const form = page.getByRole('form', { name: 'Maintenance mode' });
  const switchOn = form.getByRole('switch', { name: /Maintenance mode on/ });
  await waitForHydration(switchOn);
  await expect(switchOn).not.toBeChecked();
  await form.getByRole('textbox', { name: /Message for visitors/ }).fill(message);
  await switchOn.click();
  await form.getByRole('button', { name: 'Save' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Turn maintenance mode on?' });
  await dialog.getByRole('textbox', { name: 'Type "MAINTENANCE" to confirm' }).fill('MAINTENANCE');
  await dialog.getByRole('button', { name: 'Turn maintenance mode on' }).click();
  await expect(page.getByText(/^Maintenance settings saved/)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Where the website stands' })).toContainText(
    'The website is in maintenance mode',
  );

  // Visitors get the maintenance page.
  await expect
    .poll(() => websiteStatus(page), { timeout: MAINTENANCE_SWITCH_MS, intervals: [1_000] })
    .toBe(503);
  const site = await openWebsite(context);
  const answer = await site.goto(`${WEB_TEST_ORIGIN}/games`);
  expect(answer?.status()).toBe(503);
  await expect(site.getByRole('heading', { level: 1, name: 'We’ll be right back' })).toBeVisible();
  await expect(site.getByText(message)).toBeVisible();

  // The panel keeps working: its screens and its API answer, and its top bar says the site is closed.
  await page.goto('/games');
  await expect(page.getByRole('heading', { level: 1, name: 'Games' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Maintenance mode/ }).first()).toBeAttached();
  expect((await page.request.get('/api/v1/admin/games')).status()).toBe(200);

  // Turned off on the same screen (no confirmation needed), the website opens again.
  await page.goto('/system/settings/maintenance');
  await settled(page);
  await waitForHydration(switchOn);
  await expect(switchOn).toBeChecked();
  await switchOn.click();
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^Maintenance settings saved/)).toBeVisible();
  await expect
    .poll(() => websiteStatus(page), { timeout: MAINTENANCE_SWITCH_MS, intervals: [1_000] })
    .toBe(200);
  await site.goto(`${WEB_TEST_ORIGIN}/games`);
  await expect(site.getByRole('heading', { level: 1, name: 'We’ll be right back' })).toHaveCount(0);
});

/** After `restore`, waits until the website answers visitors again, so the next test finds it open. */
function withWebsiteOpenAfter(
  page: Page,
  restore: (() => Promise<void>) | null,
): () => Promise<void> {
  return async () => {
    await restore?.();
    await expect
      .poll(() => websiteStatus(page), { timeout: MAINTENANCE_SWITCH_MS, intervals: [1_000] })
      .toBe(200);
  };
}

const RoleSchema = z.object({ data: z.object({ id: z.string(), updatedAt: z.string() }) });

/** The audit log's row whose summary is `summary`. */
function auditRow(page: Page, summary: string) {
  return page
    .getByRole('table', { name: 'Audit log' })
    .getByRole('row')
    .filter({ has: page.getByRole('button', { name: summary, exact: true }) });
}

test('a publish, a role change and a settings change are in the audit log with who and when', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const by = signedInAdmin();
  const started = Date.now() - 1_000;
  const suffix = uniqueSuffix();

  // A publish.
  const category = await createTestCategory(page, { name: `Audit ${suffix}` });
  const game = await publishTestGame(page, `Audit Game ${suffix}`, category.id);

  // A role change: a role made, then given another permission.
  const roleName = `Audit role ${suffix}`;
  const created = await page.request.post('/api/v1/admin/roles', {
    headers: await adminHeaders(page),
    data: { name: roleName, permissions: ['games.view'] },
  });
  expect(created.status(), await created.text()).toBe(201);
  const role = RoleSchema.parse(await created.json()).data;
  madeRoleId = role.id;
  const changed = await page.request.patch(`/api/v1/admin/roles/${role.id}`, {
    headers: await adminHeaders(page),
    data: { permissions: ['games.view', 'analytics.view'], updatedAt: role.updatedAt },
  });
  expect(changed.status(), await changed.text()).toBe(200);

  // A settings change, on its screen.
  await holdGroup(page, 'general');
  await page.goto('/system/settings/general');
  await settled(page);
  const form = page.getByRole('form', { name: 'General settings' });
  const tagline = form.getByRole('textbox', { name: /Tagline/ });
  await waitForHydration(tagline);
  await tagline.fill(`Free games, checked ${suffix}`);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^General settings saved/)).toBeVisible();
  const finished = Date.now() + 1_000;

  // The admin's own entries: each names them, its action and a time within the test.
  await page.goto(`/system/audit-log?adminUserId=${by.id}`);
  await expect(page.getByText(`Admin: ${by.displayName}`)).toBeVisible();
  const expected = [
    { summary: `Published game ${game.title}`, action: 'games.published' },
    { summary: `Changed the role ${roleName}`, action: 'roles.updated' },
    { summary: 'Saved the general settings', action: 'settings.updated' },
  ];
  for (const { summary, action } of expected) {
    const row = auditRow(page, summary);
    await expect(row, summary).toHaveCount(1);
    await expect(row, summary).toContainText(by.displayName);
    await expect(row, summary).toContainText(by.email);
    await expect(row, summary).toContainText(action);
    const when = Date.parse((await row.locator('time').getAttribute('datetime')) ?? '');
    expect(when, summary).toBeGreaterThanOrEqual(started);
    expect(when, summary).toBeLessThanOrEqual(finished);
  }
});

const ErrorSchema = z.object({ error: z.object({ code: z.string() }) });

/** What the API answers a visitor's like of the game: the status, with the error code when refused. */
async function likeAnswer(slug: string): Promise<string> {
  const response = await fetch(`${API_TEST_URL}/v1/games/${slug}/rating`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', origin: WEB_TEST_ORIGIN },
    body: JSON.stringify({ value: 1 }),
  });
  if (response.status !== 403) {
    return String(response.status);
  }
  return `403 ${ErrorSchema.parse(await response.json()).error.code}`;
}

/** Turns a feature flag on the Feature flags screen, confirming in its dialog. */
async function turnFlag(page: Page, label: string, verb: 'on' | 'off'): Promise<void> {
  await page.goto('/system/feature-flags');
  await expect(page.getByRole('heading', { level: 1, name: 'Feature flags' })).toBeVisible();
  const flag = page.getByRole('switch', { name: label });
  await waitForHydration(flag);
  await flag.click();
  const dialog = page.getByRole('alertdialog', { name: `Turn ${label} ${verb}?` });
  await dialog.getByRole('button', { name: `Turn ${label} ${verb}` }).click();
  await expect(dialog).toBeHidden();
  if (verb === 'on') {
    await expect(flag).toBeChecked();
  } else {
    await expect(flag).not.toBeChecked();
  }
}

test('the ratings flag switched off removes the rating controls and the API refuses, then on', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const suffix = uniqueSuffix();
  const category = await createTestCategory(page, { name: `Ratings ${suffix}` });
  const game = await publishTestGame(page, `Ratings Game ${suffix}`, category.id);
  await holdGroup(page, 'features');
  await writeSettingsValues(page, 'features', {
    ratings: true,
    favorites: true,
    gameReports: true,
  });

  const site = await openWebsite(context);
  const like = site.getByRole('button', { name: /^Like/ });
  const dislike = site.getByRole('button', { name: /^Dislike/ });
  await expectOnWebsite(site, gamePath(game), async () => {
    await expect(like).toBeVisible({ timeout: 2_000 });
  });

  await turnFlag(page, 'Ratings', 'off');
  await expectOnWebsite(site, gamePath(game), async () => {
    await expect(site.getByRole('heading', { level: 1 })).toHaveText(game.title);
    await expect(like).toHaveCount(0, { timeout: 2_000 });
    await expect(dislike).toHaveCount(0);
  });
  // Favorites, another flag, stay.
  await expect(site.getByRole('button', { name: 'Add to favorites' })).toBeVisible();
  await expect.poll(() => likeAnswer(game.slug)).toBe('403 FEATURE_DISABLED');

  await turnFlag(page, 'Ratings', 'on');
  await expectOnWebsite(site, gamePath(game), async () => {
    await expect(like).toBeVisible({ timeout: 2_000 });
    await expect(dislike).toBeVisible();
  });
  const answer = await fetch(`${API_TEST_URL}/v1/games/${game.slug}/rating`);
  expect(answer.status).toBe(200);
});
