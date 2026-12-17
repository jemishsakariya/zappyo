/**
 * Scenario 18, "Admin publishes a blog post" (kyp/testing.md section 4; P4-PL-04, P4-AD-17). A post is
 * written in the admin panel's post editor (P4-AD-12), given its author, category and featured image there,
 * previewed through a real preview link (P4-FE-09), scheduled, then published at once. Until then the
 * website does not show it; once published it is on `/blog`, on its category's page, at `/blog/{slug}` with
 * its own title and canonical address, and in the blog sitemap. The author, category and image are made
 * through the API first, as other scenarios make their categories.
 */
import { expect, test, type Page } from '@playwright/test';
import { waitForHydration } from '@admin-tests/hydration';
import { uniqueName, uploadInLibrary, openLibrary } from '@admin-tests/media-library';
import { typeInEditor } from '@admin-tests/rich-text-typing';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import {
  createTestAuthor,
  createTestBlogCategory,
  deleteTestContent,
  idFromPanelUrl,
  pathsInSitemaps,
  titleAndCanonicalPath,
  trackTestMedia,
  trackTestPost,
  websiteFirstHop,
} from '../fixtures/cms-content';
import {
  expectOnWebsite,
  openWebsite,
  uniqueSuffix,
  WEBSITE_CATCH_UP_MS,
} from '../fixtures/public-site';

test.afterEach(deleteTestContent);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

const statusActions = (page: Page) => page.getByRole('group', { name: 'Status actions' });
const postForm = (page: Page) => page.getByRole('form', { name: 'Post' });

/** A day from now, as a `datetime-local` field takes it (the browser's own time zone). */
function tomorrowAsLocalInput(): string {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const two = (value: number): string => String(value).padStart(2, '0');
  return `${String(date.getFullYear())}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** Chooses the featured image from the library dialog of the post form. */
async function chooseFeaturedImage(page: Page, imageName: string): Promise<void> {
  await postForm(page).getByRole('button', { name: 'Choose Featured image' }).click();
  const picker = page.getByRole('dialog', { name: 'Choose featured image' });
  await picker.getByLabel('Search media').fill(imageName);
  await picker.getByRole('button', { name: `Choose ${imageName}` }).click();
  await picker.getByRole('button', { name: 'Use this file' }).click();
  await expect(picker).toBeHidden();
}

test('a post written in the admin panel is previewed, scheduled, published and listed on the blog', async ({
  page,
  context,
}) => {
  test.setTimeout(240_000);
  const suffix = uniqueSuffix();
  const title = `Ten winter games ${suffix}`;
  const slug = `ten-winter-games-${suffix}`;
  const excerpt = `Our picks for cold evenings, ${suffix}.`;
  const text = `Snow racing tops the list this year ${suffix}.`;
  const authorName = `Robin Writer ${suffix}`;
  const author = await createTestAuthor(page, authorName);
  const category = await createTestBlogCategory(page, `Winter ${suffix}`);
  const imageName = uniqueName('blog-featured');
  await openLibrary(page);
  trackTestMedia(page, await uploadInLibrary(page, imageName));

  // Written in the panel: title, excerpt and text; the slug follows the title.
  await page.goto('/blog/posts/new');
  const create = page.getByRole('button', { name: 'Create post' });
  await waitForHydration(create);
  await page.getByLabel('Title (required)').fill(title);
  await expect(page.getByLabel('Slug (required)')).toHaveValue(slug);
  await page.getByLabel('Excerpt').fill(excerpt);
  await page.getByRole('textbox', { name: 'Content' }).click();
  await typeInEditor(page, text);
  await create.click();
  await expect(page).toHaveURL(/\/blog\/posts\/[0-9a-f-]{36}$/);
  trackTestPost(page, idFromPanelUrl(page));

  // Publishing waits for an author and a featured image, chosen and saved in the Details section.
  await waitForHydration(statusActions(page));
  await expect(
    page.getByText('To publish, add an author and a featured image, then save.'),
  ).toBeVisible();
  await expect(
    statusActions(page).getByRole('button', { name: 'Publish', exact: true }),
  ).toBeDisabled();
  await chooseFeaturedImage(page, imageName);
  await postForm(page).getByLabel('Author').selectOption(author.id);
  await postForm(page).getByLabel('Category').selectOption(category.id);
  await postForm(page).getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Post saved', { exact: true })).toBeVisible();
  await expect(
    statusActions(page).getByRole('button', { name: 'Publish', exact: true }),
  ).toBeEnabled();

  // The preview link shows the draft on the website, under its notice; its address is still a 404.
  const previewOpened = context.waitForEvent('page');
  await statusActions(page).getByRole('button', { name: 'Preview (opens in a new tab)' }).click();
  const preview = await previewOpened;
  await preview.waitForURL(/\/preview\/blog\/posts\/[0-9a-f-]{36}\?token=/);
  await expect(
    preview.getByText('Preview: this post is a draft. Visitors cannot see it.'),
  ).toBeVisible();
  await expect(preview.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(preview.getByText(text)).toBeVisible();
  await preview.close();
  expect(await websiteFirstHop(`/blog/${slug}`)).toBe('404');

  // Scheduled for tomorrow: still off the website.
  await statusActions(page).getByRole('button', { name: 'Schedule…' }).click();
  const schedule = page.getByRole('alertdialog', { name: `Schedule '${title}'?` });
  await schedule.getByLabel('Publish on').fill(tomorrowAsLocalInput());
  await schedule.getByRole('button', { name: 'Schedule publishing', exact: true }).click();
  await expect(page.getByText(/^Post scheduled for /)).toBeVisible();
  await expect(page.getByText(/^Scheduled for .+ Until then only admins see it\.$/)).toBeVisible();
  expect(await websiteFirstHop(`/blog/${slug}`)).toBe('404');

  // Published now instead.
  await statusActions(page).getByRole('button', { name: 'Publish now' }).click();
  const publish = page.getByRole('alertdialog', { name: `Publish '${title}'?` });
  await publish.getByRole('button', { name: 'Publish post', exact: true }).click();
  await expect(
    page.getByText('Post published. The website updates within a few seconds.'),
  ).toBeVisible();
  await expect(page.getByText(`Live at /blog/${slug}.`)).toBeVisible();

  // On the website: the blog lists it, its category page too, and its own page shows it with its author.
  const site = await openWebsite(context);
  const linkToPost = site.locator(`main a[href="/blog/${slug}"]`).first();
  await expectOnWebsite(site, '/blog', async () => {
    await expect(linkToPost).toBeVisible();
  });
  await expectOnWebsite(site, `/blog/category/${category.slug}`, async () => {
    await expect(linkToPost).toBeVisible();
  });
  await expectOnWebsite(site, `/blog/${slug}`, async () => {
    await expect(site.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(site.getByText(text)).toBeVisible();
    await expect(site.getByText(`By ${authorName}`)).toBeVisible();
  });
  const metadata = await titleAndCanonicalPath(site);
  expect(metadata.title.startsWith(`${title} |`), metadata.title).toBe(true);
  expect(metadata.canonicalPath).toBe(`/blog/${slug}`);

  // And the blog sitemap lists it.
  await expect
    .poll(() => pathsInSitemaps('blog'), { timeout: WEBSITE_CATCH_UP_MS })
    .toContain(`/blog/${slug}`);
});
