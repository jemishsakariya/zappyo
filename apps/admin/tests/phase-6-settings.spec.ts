/**
 * P6-AD-10 in a real browser, against the real API: each new settings group is changed, saved and still
 * there after a reload; the Submissions screen says where the developer form stands; Send a test email
 * queues the `email-settings-test` email with its link to the screen; the contact form's new inquiry types
 * reach the website's contact route. axe passes on each screen. Each test holds its group's lock and puts
 * the group back as it found it.
 */
import { randomBytes } from 'node:crypto';

import type { Page } from '@playwright/test';
import { z } from 'zod';

import { latestEmailLink } from './support/admin-accounts';
import { axeViolations, expect, test } from './support/fixtures';
import {
  holdSettingsGroup,
  readSettingsValues,
  writeSettingsValues,
  type Phase6SettingsGroup,
} from './support/settings';
import { ADMIN_TEST_ORIGIN, API_TEST_URL } from './support/test-servers';

function suffix(): string {
  return randomBytes(3).toString('hex');
}

async function settled(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

let restore: (() => Promise<void>) | null = null;

/** Holds the group's lock for the test and puts its values back after it. */
async function holdGroup(page: Page, group: Phase6SettingsGroup): Promise<void> {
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

test('the submissions settings are saved, and the screen says where the form stands', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['administrator'] });
  await holdGroup(page, 'submissions');
  await page.goto('/system/settings/submissions');
  await settled(page);
  const status = page.getByRole('region', { name: 'Where submissions stand' });
  await expect(status).toContainText(/developer terms page/);
  const form = page.getByRole('form', { name: 'Submissions settings' });
  const screenshots = form.getByRole('spinbutton', { name: /Most screenshots/ });
  await screenshots.fill('5');
  await form.getByRole('checkbox', { name: 'Custom' }).check();
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^Submissions settings saved/)).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);

  await page.reload();
  await settled(page);
  await expect(screenshots).toHaveValue('5');
  await expect(form.getByRole('checkbox', { name: 'Custom' })).toBeChecked();
});

test('the email settings are saved, and a test email is queued with its link', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['administrator'] });
  await holdGroup(page, 'email');
  const tag = suffix();
  await page.goto('/system/settings/email');
  await settled(page);
  const form = page.getByRole('form', { name: 'Email settings' });
  await form.getByRole('textbox', { name: /Sender name/ }).fill(`Zappyo ${tag}`);
  await form
    .getByRole('textbox', { name: /Staff notification addresses/ })
    .fill(`staff-${tag}@example.test\nnot an address`);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(
    form.getByText('Line 2: use an email address such as team@example.com.'),
  ).toBeVisible();
  await form
    .getByRole('textbox', { name: /Staff notification addresses/ })
    .fill(`staff-${tag}@example.test`);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Email settings saved. The next email uses them.')).toBeVisible();

  const to = `test-email-${tag}@example.test`;
  const testForm = page.getByRole('form', { name: 'Send a test email' });
  await testForm.getByRole('textbox', { name: /Send to/ }).fill(to);
  await testForm.getByRole('button', { name: 'Send a test email' }).click();
  await expect(page.getByText(`Test email queued for ${to}.`, { exact: false })).toBeVisible();
  await expect
    .poll(() => latestEmailLink('email-settings-test', to, 'settingsUrl').catch(() => null))
    .toBe(`${ADMIN_TEST_ORIGIN}/system/settings/email`);
  expect(await axeViolations(page)).toEqual([]);

  await page.reload();
  await settled(page);
  await expect(form.getByRole('textbox', { name: /Sender name/ })).toHaveValue(`Zappyo ${tag}`);
});

const ContactConfigSchema = z.object({
  data: z.object({ inquiryTypes: z.array(z.object({ key: z.string(), label: z.string() })) }),
});

test('the contact form’s inquiry types are renamed, added and ordered for the website', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['administrator'] });
  await holdGroup(page, 'contact');
  const tag = suffix();
  await page.goto('/system/settings/contact');
  await settled(page);
  const form = page.getByRole('form', { name: 'Contact form settings' });
  await form.getByRole('textbox', { name: 'Inquiry type 2 label' }).fill(`Game trouble ${tag}`);
  await form.getByRole('button', { name: `Move Game trouble ${tag} up` }).click();
  await form.getByRole('button', { name: 'Add an inquiry type' }).click();
  const added = form.getByRole('textbox', { name: /^Inquiry type \d+ label$/ }).last();
  await added.fill(`Press ${tag}`);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^Contact form settings saved/)).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);

  const config = await fetch(`${API_TEST_URL}/v1/contact/config`);
  const types = ContactConfigSchema.parse(await config.json()).data.inquiryTypes;
  expect(types[0]?.label).toBe(`Game trouble ${tag}`);
  expect(types.at(-1)).toEqual({ key: `PRESS_${tag.toUpperCase()}`, label: `Press ${tag}` });
});
