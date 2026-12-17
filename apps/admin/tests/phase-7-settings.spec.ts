/**
 * P7-AD-07 and P7-AD-08 in a real browser, against the real API: the general, analytics, upload, player
 * default and maintenance settings are changed, saved and still there after a reload; the general change
 * reaches the website's settings and shows in the audit log (P7-AD-06); the player defaults are saved in
 * the Games group without touching its other values; a feature flag switched off makes its website route
 * answer `403 FEATURE_DISABLED`; the logo, icon and favicon chosen from the media library are saved by id
 * and reach the website's settings as URLs (P7-AD-11). axe passes on each screen. Each test holds its
 * group's lock and puts the group back as it found it.
 */
import { randomBytes } from 'node:crypto';

import type { Page } from '@playwright/test';
import { z } from 'zod';

import { csrfToken } from './support/categories';
import { axeViolations, expect, test } from './support/fixtures';
import { CLICK_EFFECT_TIMEOUT_MS, clickUntil, waitForHydration } from './support/hydration';
import { openLibrary, uniqueName, uploadInLibrary } from './support/media-library';
import {
  holdSettingsGroup,
  readSettingsValues,
  writeSettingsValues,
  type LockedSettingsGroup,
} from './support/settings';
import { ADMIN_TEST_ORIGIN, API_TEST_URL } from './support/test-servers';

function suffix(): string {
  return randomBytes(3).toString('hex');
}

/** The settings screen has loaded its group. */
async function settled(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

let restore: (() => Promise<void>) | null = null;

/** Holds the group's lock for the test and puts its values back after it. */
async function holdGroup(page: Page, group: LockedSettingsGroup): Promise<void> {
  const release = await holdSettingsGroup(group);
  const before = await readSettingsValues(page, group);
  restore = async () => {
    try {
      await writeSettingsValues(page, group, before);
    } finally {
      await release();
    }
  };
}

test.afterEach(async () => {
  await restore?.();
  restore = null;
});

const PublicSettingsSchema = z.object({
  data: z.object({ siteName: z.string(), tagline: z.string() }),
});

test('the general settings are saved, reach the website and show in the audit log', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['administrator'] });
  await holdGroup(page, 'general');
  const tag = suffix();
  await page.goto('/system/settings/general');
  await settled(page);
  const form = page.getByRole('form', { name: 'General settings' });
  const tagline = form.getByRole('textbox', { name: /Tagline/ });
  await waitForHydration(tagline);
  await tagline.fill(`Play free games ${tag}`);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^General settings saved/)).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);

  await page.reload();
  await settled(page);
  await expect(tagline).toHaveValue(`Play free games ${tag}`);
  await expect
    .poll(async () => {
      const response = await fetch(`${API_TEST_URL}/v1/settings`);
      return PublicSettingsSchema.parse(await response.json()).data.tagline;
    })
    .toBe(`Play free games ${tag}`);

  // The save is the newest entry about the group in the audit log, with the new value in its details.
  await page.goto('/system/audit-log?entityType=settings&entityId=general');
  const newest = page
    .getByRole('table', { name: 'Audit log' })
    .getByRole('button', { name: 'Saved the general settings' })
    .first();
  await waitForHydration(newest);
  await newest.click();
  const drawer = page.getByRole('dialog', { name: 'Saved the general settings' });
  await expect(drawer).toContainText(`Play free games ${tag}`);
  await expect(drawer).toContainText('settings.updated');
  expect(await axeViolations(page)).toEqual([]);
});

test('the analytics settings are saved and still there after a reload', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['administrator'] });
  await holdGroup(page, 'analytics');
  await page.goto('/system/settings/analytics');
  await settled(page);
  const form = page.getByRole('form', { name: 'Analytics settings' });
  const window = form.getByRole('spinbutton', { name: /Trending window/ });
  await waitForHydration(window);
  // A longer window keeps the half-life within it.
  const current = Number(await window.inputValue());
  const next = String(current < 30 ? current + 1 : current - 1);
  await window.fill(next);
  const measurementId = form.getByRole('textbox', { name: /Google Analytics measurement id/ });
  await measurementId.fill('not-an-id');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(
    form.getByText('Use a measurement id such as G-AB12CD34EF, or leave it empty.'),
  ).toBeVisible();
  await measurementId.fill('');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^Analytics settings saved/)).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);

  await page.reload();
  await settled(page);
  await expect(window).toHaveValue(next);
});

test('the upload limits are saved and still there after a reload', async ({ page, signInAs }) => {
  await signInAs({ roles: ['administrator'] });
  await holdGroup(page, 'uploads');
  await page.goto('/system/settings/uploads');
  await settled(page);
  const form = page.getByRole('form', { name: 'Game upload settings' });
  const files = form.getByRole('spinbutton', { name: /Most files in a build/ });
  await waitForHydration(files);
  // A higher limit, so the uploads of tests running beside this one still pass.
  const next = (await files.inputValue()) === '20000' ? '20001' : '20000';
  await files.fill(next);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^Upload settings saved/)).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);

  await page.reload();
  await settled(page);
  await expect(files).toHaveValue(next);
});

const GamesGroupSchema = z.object({
  keptInactiveBuilds: z.number(),
  inactiveBuildMinAgeDays: z.number(),
  playerDefaults: z.object({ loadingTimeoutSeconds: z.number() }),
});

test('the player defaults are saved in the Games group, which keeps its other values', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['administrator'] });
  await holdGroup(page, 'games');
  const before = GamesGroupSchema.parse(await readSettingsValues(page, 'games'));
  await page.goto('/system/settings/player-defaults');
  await settled(page);
  const form = page.getByRole('form', { name: 'Player defaults' });
  const timeout = form.getByRole('spinbutton', { name: /Loading time limit/ });
  await waitForHydration(timeout);
  const next = before.playerDefaults.loadingTimeoutSeconds === 45 ? '46' : '45';
  await timeout.fill(next);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^Player defaults saved/)).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);

  await page.reload();
  await settled(page);
  await expect(timeout).toHaveValue(next);
  const after = GamesGroupSchema.parse(await readSettingsValues(page, 'games'));
  expect(after.playerDefaults.loadingTimeoutSeconds).toBe(Number(next));
  expect(after.keptInactiveBuilds).toBe(before.keptInactiveBuilds);
  expect(after.inactiveBuildMinAgeDays).toBe(before.inactiveBuildMinAgeDays);

  // The Games screen sends the player defaults back as they are.
  await page.goto('/system/settings/games');
  await settled(page);
  const games = page.getByRole('form', { name: 'Games settings' });
  const kept = games.getByRole('spinbutton', { name: /Inactive versions kept per game/ });
  await waitForHydration(kept);
  const keptNext = before.keptInactiveBuilds === 3 ? '4' : '3';
  await kept.fill(keptNext);
  await games.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Games settings saved')).toBeVisible();
  const final = GamesGroupSchema.parse(await readSettingsValues(page, 'games'));
  expect(final.playerDefaults.loadingTimeoutSeconds).toBe(Number(next));
});

test('the maintenance message is saved while the site stays open', async ({ page, signInAs }) => {
  await signInAs({ roles: ['administrator'] });
  await holdGroup(page, 'maintenance');
  const tag = suffix();
  await page.goto('/system/settings/maintenance');
  await settled(page);
  await expect(page.getByRole('region', { name: 'Where the website stands' })).toBeVisible();
  const form = page.getByRole('form', { name: 'Maintenance mode' });
  const message = form.getByRole('textbox', { name: /Message for visitors/ });
  await waitForHydration(message);
  await message.fill(`Back soon ${tag}`);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^Maintenance settings saved/)).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);

  await page.reload();
  await settled(page);
  await expect(message).toHaveValue(`Back soon ${tag}`);
  await expect(form.getByRole('switch', { name: /Maintenance mode on/ })).not.toBeChecked();
});

const ErrorSchema = z.object({ error: z.object({ code: z.string() }) });

/** The status and error code of the website's rating route for a game that need not exist. */
async function ratingAnswer(): Promise<string> {
  const response = await fetch(`${API_TEST_URL}/v1/games/no-such-game-${suffix()}/rating`);
  if (response.status !== 403) {
    return String(response.status);
  }
  return `403 ${ErrorSchema.parse(await response.json()).error.code}`;
}

test('a feature flag switched off turns its website route off, and on again', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['administrator'] });
  await holdGroup(page, 'features');
  await writeSettingsValues(page, 'features', {
    ratings: true,
    favorites: true,
    gameReports: true,
  });
  await page.goto('/system/feature-flags');
  await expect(page.getByRole('heading', { level: 1, name: 'Feature flags' })).toBeVisible();
  const ratings = page.getByRole('switch', { name: 'Ratings' });
  await waitForHydration(ratings);
  await expect(ratings).toBeChecked();

  await ratings.click();
  const dialog = page.getByRole('alertdialog', { name: 'Turn Ratings off?' });
  await dialog.getByRole('button', { name: 'Turn Ratings off' }).click();
  await expect(dialog).toBeHidden();
  await expect(ratings).not.toBeChecked();
  await expect.poll(ratingAnswer).toBe('403 FEATURE_DISABLED');
  expect(await axeViolations(page)).toEqual([]);

  await page.reload();
  await waitForHydration(ratings);
  await expect(ratings).not.toBeChecked();
  await expect(page.getByText(/^Last changed .* by /)).toBeVisible();
  await ratings.click();
  await page
    .getByRole('alertdialog', { name: 'Turn Ratings on?' })
    .getByRole('button', { name: 'Turn Ratings on' })
    .click();
  await expect(ratings).toBeChecked();
  await expect.poll(ratingAnswer).toBe('404');
});

const BRANDING_IMAGES = ['Logo', 'Icon', 'Favicon'] as const;

const BrandingSchema = z.object({
  data: z.object({
    values: z.object({
      logoMediaId: z.string().nullable(),
      iconMediaId: z.string().nullable(),
      faviconMediaId: z.string().nullable(),
    }),
    logo: z.object({ url: z.string().nullable() }).nullable(),
  }),
});

const PublicBrandingSchema = z.object({
  data: z.object({
    branding: z.object({
      logoUrl: z.string().nullable(),
      iconUrl: z.string().nullable(),
      faviconUrl: z.string().nullable(),
    }),
  }),
});

async function publicBranding(): Promise<z.infer<typeof PublicBrandingSchema>['data']['branding']> {
  const response = await fetch(`${API_TEST_URL}/v1/settings`);
  return PublicBrandingSchema.parse(await response.json()).data.branding;
}

/** Opens the field's picker, finds the file by name and uses it. */
async function chooseImage(page: Page, label: string, fileName: string): Promise<void> {
  const form = page.getByRole('form', { name: 'Branding settings' });
  await form.getByRole('button', { name: new RegExp(`^(Choose|Change) ${label}$`) }).click();
  const picker = page.getByRole('dialog', { name: `Choose ${label.toLowerCase()}` });
  await picker.getByLabel('Search media').fill(fileName);
  // Firefox now and then drops one of these clicks: click again until each has its effect.
  const card = picker.getByRole('button', { name: `Choose ${fileName}` });
  await clickUntil(card, () =>
    expect(card).toHaveAttribute('aria-pressed', 'true', { timeout: CLICK_EFFECT_TIMEOUT_MS }),
  );
  await clickUntil(picker.getByRole('button', { name: 'Use this file' }), () =>
    expect(picker).toBeHidden({ timeout: CLICK_EFFECT_TIMEOUT_MS }),
  );
}

test('the logo, icon and favicon are chosen from the media library and reach the website', async ({
  page,
  signInAs,
}) => {
  test.slow();
  await signInAs({ roles: ['administrator'] });
  const fileName = uniqueName('brand-logo');
  await openLibrary(page);
  const mediaId = await uploadInLibrary(page, fileName);
  await holdGroup(page, 'branding');
  const restoreGroup = restore;
  // Put the group back first, then remove the test image, which nothing uses any more.
  restore = async () => {
    await restoreGroup?.();
    const removed = await page.request.delete(`/api/v1/admin/media/${mediaId}`, {
      headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
    });
    expect(removed.status(), await removed.text()).toBe(204);
  };

  await page.goto('/system/settings/branding');
  await settled(page);
  const form = page.getByRole('form', { name: 'Branding settings' });
  await waitForHydration(form.getByRole('button', { name: /^(Choose|Change) Logo$/ }));
  for (const label of BRANDING_IMAGES) {
    await chooseImage(page, label, fileName);
  }
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^Branding saved/)).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);

  await page.reload();
  await settled(page);
  for (const label of BRANDING_IMAGES) {
    const field = form.getByRole('group', { name: label, exact: true });
    await expect(field.getByRole('button', { name: `Change ${label}` })).toBeVisible();
    await expect(field.locator('img')).toHaveAttribute('src', /\.webp$/);
  }

  const saved = BrandingSchema.parse(
    await (await page.request.get('/api/v1/admin/branding/settings')).json(),
  ).data;
  expect(saved.values).toEqual({
    logoMediaId: mediaId,
    iconMediaId: mediaId,
    faviconMediaId: mediaId,
  });
  const logoUrl = saved.logo?.url ?? '';
  expect(logoUrl).toMatch(/\.webp$/);
  await expect.poll(publicBranding).toEqual({
    logoUrl,
    iconUrl: logoUrl,
    faviconUrl: logoUrl,
  });
});
