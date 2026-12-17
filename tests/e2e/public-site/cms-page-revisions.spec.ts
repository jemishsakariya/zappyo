/**
 * P4-PL-04 and P4-AD-17: a CMS page written in the admin panel (P4-AD-09) is previewed through a real
 * preview link (P4-FE-08), published, edited, and an older revision restored (P4-AD-10); the public page at
 * `/{slug}` follows each step, with its own title and canonical address.
 */
import { expect, test, type Page } from '@playwright/test';
import { waitForHydration } from '@admin-tests/hydration';
import { typeInEditor } from '@admin-tests/rich-text-typing';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import {
  deleteTestContent,
  idFromPanelUrl,
  titleAndCanonicalPath,
  trackTestPage,
  websiteFirstHop,
} from '../fixtures/cms-content';
import { expectOnWebsite, openWebsite, uniqueSuffix } from '../fixtures/public-site';

test.afterEach(deleteTestContent);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

const statusActions = (page: Page) => page.getByRole('group', { name: 'Status actions' });

/** Replaces the whole text of the page editor's Content field. */
async function replaceContent(page: Page, text: string): Promise<void> {
  const editor = page.getByRole('textbox', { name: 'Content' });
  await editor.click();
  // Selected through the page, not with Ctrl+A, which selects nothing in an emulated iPhone's WebKit.
  await editor.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  });
  await typeInEditor(page, text);
  await expect(editor).toHaveText(text);
}

test('a CMS page is previewed, published, edited and restored to an older revision', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const suffix = uniqueSuffix();
  const title = `About the arcade ${suffix}`;
  const slug = `about-the-arcade-${suffix}`;
  const firstText = `We opened the arcade in ${suffix}.`;
  const secondText = `The arcade moved to a new street in ${suffix}.`;

  // Written in the panel: the slug follows the title.
  await page.goto('/pages/new');
  const create = page.getByRole('button', { name: 'Create page' });
  await waitForHydration(create);
  await page.getByLabel('Title (required)').fill(title);
  await expect(page.getByLabel('Slug (required)')).toHaveValue(slug);
  await replaceContent(page, firstText);
  await create.click();
  await expect(page).toHaveURL(/\/pages\/[0-9a-f-]{36}$/);
  trackTestPage(page, idFromPanelUrl(page));
  await expect(page.getByText('Page created')).toBeVisible();

  // The preview link opens the draft on the website, under its notice; the public address is a 404.
  await waitForHydration(statusActions(page));
  const previewOpened = context.waitForEvent('page');
  await statusActions(page).getByRole('button', { name: 'Preview (opens in a new tab)' }).click();
  const preview = await previewOpened;
  await preview.waitForURL(/\/preview\/pages\/[0-9a-f-]{36}\?token=/);
  await expect(
    preview.getByText('Preview: this page is a draft. Visitors cannot see it.'),
  ).toBeVisible();
  await expect(preview.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(preview.getByText(firstText)).toBeVisible();
  await preview.close();
  expect(await websiteFirstHop(`/${slug}`)).toBe('404');

  // Published: the page is at its address, with its title and canonical.
  await statusActions(page).getByRole('button', { name: 'Publish', exact: true }).click();
  const publish = page.getByRole('alertdialog', { name: `Publish '${title}'?` });
  await publish.getByRole('button', { name: 'Publish page', exact: true }).click();
  await expect(
    page.getByText('Page published. The website updates within a few seconds.'),
  ).toBeVisible();
  const site = await openWebsite(context);
  await expectOnWebsite(site, `/${slug}`, async () => {
    await expect(site.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(site.getByText(firstText)).toBeVisible();
  });
  const metadata = await titleAndCanonicalPath(site);
  expect(metadata.title.startsWith(`${title} |`), metadata.title).toBe(true);
  expect(metadata.canonicalPath).toBe(`/${slug}`);

  // An edit of the live page reaches the website.
  await replaceContent(page, secondText);
  await page
    .getByRole('form', { name: 'Page' })
    .getByRole('button', { name: 'Save', exact: true })
    .click();
  await expect(
    page.getByText('Page saved. The website updates within a few seconds.'),
  ).toBeVisible();
  await expectOnWebsite(site, `/${slug}`, async () => {
    await expect(site.getByText(secondText)).toBeVisible();
  });

  // Revision 1 (the text as created) restored: saved as revision 3, and the website shows it again.
  await page.getByRole('link', { name: 'Revisions' }).click();
  await expect(page).toHaveURL(/\/revisions$/);
  const revisionOne = page.getByRole('button', { name: 'Revision 1', exact: true });
  await expect(page.getByRole('button', { name: 'Revision 2', exact: true })).toBeVisible();
  await waitForHydration(revisionOne);
  await revisionOne.click();
  await page.getByRole('button', { name: 'Restore…' }).click();
  const restore = page.getByRole('alertdialog', { name: 'Restore revision 1?' });
  await restore.getByRole('button', { name: 'Restore revision', exact: true }).click();
  await expect(
    page.getByText('Revision 1 restored as revision 3. The website updates within a few seconds.'),
  ).toBeVisible();
  await expectOnWebsite(site, `/${slug}`, async () => {
    await expect(site.getByText(firstText)).toBeVisible();
    await expect(site.getByText(secondText)).toHaveCount(0);
  });
});
