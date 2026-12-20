/**
 * P8-AD-17 in a real browser, against the real API: the consent screen offers Cookiebot; a wrong Domain
 * Group ID is refused on the screen, a right one is saved, still there after a reload and in the
 * website's ad configuration. axe passes on the screen. The test holds the `consent` group's lock and puts
 * the settings back as it found them.
 */
import type { Page } from '@playwright/test';
import { z } from 'zod';

import { AdminConsentSettingsSchema, PublicAdsConfigSchema } from '@zappyo/validation';

import { csrfToken } from './support/categories';
import { axeViolations, expect, test } from './support/fixtures';
import { waitForHydration } from './support/hydration';
import { holdSettingsGroup } from './support/settings';
import { ADMIN_TEST_ORIGIN, API_TEST_URL } from './support/test-servers';

const DOMAIN_GROUP_ID = '3f2a8c1e-5b7d-4e9f-a1c2-6d8e0b4f7a93';
const ConsentResponseSchema = z.object({ data: AdminConsentSettingsSchema });
const PublicConfigResponseSchema = z.object({ data: PublicAdsConfigSchema });

/** The consent settings as the API gives them. */
async function readConsent(page: Page): Promise<z.infer<typeof AdminConsentSettingsSchema>> {
  const response = await page.request.get('/api/v1/admin/ads/consent');
  expect(response.status()).toBe(200);
  return ConsentResponseSchema.parse(await response.json()).data;
}

/** The consent tool and id the website's ad configuration carries now. */
async function publicConsentTool(): Promise<string> {
  const response = await fetch(`${API_TEST_URL}/v1/ads/config`);
  const { consent } = PublicConfigResponseSchema.parse(await response.json()).data;
  return `${consent.tool} ${consent.toolId ?? ''}`;
}

/** The consent screen has loaded its settings. */
async function settled(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: 'Consent' })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

test('Cookiebot is chosen with its Domain Group ID, saved and reaches the website', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['advertising-manager'], twoFactor: true });
  const release = await holdSettingsGroup('consent');
  const before = await readConsent(page);
  try {
    await page.goto('/ads/consent');
    await settled(page);
    const form = page.getByRole('form', { name: 'Consent' });
    const cookiebot = form.getByRole('radio', { name: 'Cookiebot' });
    await waitForHydration(cookiebot);
    await cookiebot.check();
    const idField = form.getByRole('textbox', { name: /^Cookiebot Domain Group ID/ });
    await idField.fill('not-a-domain-group-id');
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(
      form.getByText(
        'Enter the Domain Group ID as Cookiebot shows it, like 12345678-90ab-cdef-1234-567890abcdef.',
      ),
    ).toBeVisible();

    await idField.fill(DOMAIN_GROUP_ID);
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText(/^Consent settings saved/)).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);

    await page.reload();
    await settled(page);
    await expect(cookiebot).toBeChecked();
    await expect(idField).toHaveValue(DOMAIN_GROUP_ID);
    await expect.poll(publicConsentTool).toBe(`COOKIEBOT ${DOMAIN_GROUP_ID}`);
  } finally {
    try {
      const { updatedAt } = await readConsent(page);
      const response = await page.request.put('/api/v1/admin/ads/consent', {
        headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
        data: {
          requireConsent: before.requireConsent,
          tool: before.tool,
          toolId: before.toolId,
          withoutConsent: before.withoutConsent,
          updatedAt,
        },
      });
      expect(response.status(), await response.text()).toBe(200);
    } finally {
      await release();
    }
  }
});
