/**
 * P8-AD-14 in a real browser, against the real API: the General settings offer the website's five accent
 * colours as named choices; Green is chosen, saved, still chosen after a reload and in the website's
 * settings; the arrow key moves the choice to Violet, and Purple is chosen back. axe passes on the screen. The test holds the `general`
 * group's lock and puts the group back as it found it.
 */
import type { Page } from '@playwright/test';
import { z } from 'zod';

import { axeViolations, expect, test } from './support/fixtures';
import { waitForHydration } from './support/hydration';
import { holdSettingsGroup, readSettingsValues, writeSettingsValues } from './support/settings';
import { API_TEST_URL } from './support/test-servers';

const PublicAccentSchema = z.object({ data: z.object({ accent: z.string() }) });

/** The settings screen has loaded its group. */
async function settled(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

/** The accent the website's public settings carry now. */
async function publicAccent(): Promise<string> {
  const response = await fetch(`${API_TEST_URL}/v1/settings`);
  return PublicAccentSchema.parse(await response.json()).data.accent;
}

/** Saves the General settings form and waits for the confirmation. */
async function saveGeneral(page: Page): Promise<void> {
  const form = page.getByRole('form', { name: 'General settings' });
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^General settings saved/)).toBeVisible();
}

test('the accent colour is chosen, saved and reaches the website, then set back to purple', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['administrator'] });
  const release = await holdSettingsGroup('general');
  const before = await readSettingsValues(page, 'general');
  try {
    await page.goto('/system/settings/general');
    await settled(page);
    const accents = page
      .getByRole('form', { name: 'General settings' })
      .getByRole('group', { name: 'Accent colour' });
    const green = accents.getByRole('radio', { name: 'Green' });
    await waitForHydration(green);
    await expect(accents.getByRole('radio')).toHaveCount(5);
    await green.check();
    await saveGeneral(page);
    expect(await axeViolations(page)).toEqual([]);

    await page.reload();
    await settled(page);
    await expect(green).toBeChecked();
    await expect.poll(publicAccent).toBe('green');

    // Native radio buttons: the arrow key moves to the choice before. (Every browser moves within the group;
    // WebKit does not wrap from the last choice back to the first, so the test goes up, not round.)
    await waitForHydration(green);
    await green.focus();
    await page.keyboard.press('ArrowUp');
    await expect(accents.getByRole('radio', { name: 'Violet' })).toBeChecked();
    await accents.getByRole('radio', { name: 'Purple' }).check();
    await saveGeneral(page);
    await page.reload();
    await settled(page);
    await expect(accents.getByRole('radio', { name: 'Purple' })).toBeChecked();
    await expect.poll(publicAccent).toBe('purple');
  } finally {
    try {
      await writeSettingsValues(page, 'general', before);
    } finally {
      await release();
    }
  }
});
