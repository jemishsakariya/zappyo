/**
 * P4-PL-04 and P4-AD-17: a footer section and a link to a CMS page, added on the admin panel's Navigation
 * screen (P4-AD-16), show in the footer of every website page (P4-FE-11), and the link opens the page. The
 * footer is on every page, so this runs in "Site-wide Chromium" (playwright.config.ts). The published page
 * it links to is made through the API.
 */
import { expect, test } from '@playwright/test';
import { waitForHydration } from '@admin-tests/hydration';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import {
  createTestPage,
  deleteTestContent,
  publishTestPage,
  trackTestMenu,
} from '../fixtures/cms-content';
import { expectOnWebsite, openWebsite, uniqueSuffix } from '../fixtures/public-site';

test.afterEach(deleteTestContent);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('a footer section with a link to a CMS page shows in the website’s footer', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const suffix = uniqueSuffix();
  const pageTitle = `Our story ${suffix}`;
  const cmsPage = await createTestPage(page, {
    title: pageTitle,
    contentHtml: `<p>How the arcade began, ${suffix}.</p>`,
  });
  await publishTestPage(page, cmsPage);
  const sectionTitle = `Arcade ${suffix}`;
  const linkLabel = `The story ${suffix}`;

  // A new footer section, then an item in it that links to the page.
  await page.goto('/navigation?location=FOOTER');
  const newSection = page.getByRole('button', { name: 'New section' });
  await waitForHydration(newSection);
  await newSection.click();
  const sectionDialog = page.getByRole('dialog', { name: 'New section' });
  await sectionDialog.getByLabel('Title (required)').fill(sectionTitle);
  await sectionDialog.getByRole('button', { name: 'Add section' }).click();
  await expect(sectionDialog).toBeHidden();
  await trackTestMenu(page, sectionTitle);
  const section = page.getByRole('region', { name: sectionTitle });
  await section.getByRole('button', { name: 'Add an item' }).click();
  const itemDialog = page.getByRole('dialog', { name: 'New item' });
  await itemDialog.getByLabel('Label (required)').fill(linkLabel);
  await itemDialog.getByRole('radio', { name: 'A CMS page' }).check();
  const pageChoice = itemDialog.getByLabel(/^CMS page/);
  await expect(pageChoice.getByRole('option', { name: pageTitle })).toBeAttached();
  await pageChoice.selectOption(cmsPage.id);
  await itemDialog.getByRole('button', { name: 'Add item' }).click();
  await expect(itemDialog).toBeHidden();
  await expect(section.getByRole('button', { name: linkLabel, exact: true })).toBeVisible();

  // The website's footer has the section and its link, which opens the page.
  const site = await openWebsite(context);
  const footer = site.locator('footer');
  const link = footer.getByRole('link', { name: linkLabel });
  await expectOnWebsite(site, '/', async () => {
    await expect(footer.getByRole('heading', { level: 2, name: sectionTitle })).toBeVisible();
    await expect(link).toHaveAttribute('href', `/${cmsPage.slug}`);
  });
  await link.click();
  await expect(site).toHaveURL(new RegExp(`/${cmsPage.slug}$`));
  await expect(site.getByRole('heading', { level: 1, name: pageTitle })).toBeVisible();
});
