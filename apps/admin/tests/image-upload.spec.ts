/**
 * P2-AD-02: the image upload widget in a real browser, end to end. A PNG goes through the API's upload
 * session straight to storage (the storage CORS rule allows this test origin), the worker makes its
 * variants, and the widget shows the image from the media host. The alt text is saved on the asset. Files
 * that break a rule are refused before anything is sent; an image smaller than the required size is
 * refused once processed. axe passes in both themes and the page reports no CSP violation.
 */
import { expect, test, type Page } from '@playwright/test';
import { solidColourPng } from '@zappyo/test-fixtures';
import { AdminMediaAssetDetailSchema } from '@zappyo/validation';
import { z } from 'zod';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { watchForViolations } from './support/csp-watch';
import { CLICK_EFFECT_TIMEOUT_MS, clickUntil, waitForHydration } from './support/hydration';
import { requiredEnv } from './support/test-env';
import { GALLERY_IS_REACHABLE, GALLERY_SKIP_REASON } from './support/gallery';

test.skip(!GALLERY_IS_REACHABLE, GALLERY_SKIP_REASON);

/** Uploading, processing by the worker and the first image load can take a while on a busy machine. */
const PROCESSED_TIMEOUT_MS = 45_000;

const demo = (page: Page) => page.locator('#image-upload-demo');

function mediaHost(): string {
  return new URL(requiredEnv('STORAGE_MEDIA_PUBLIC_BASE_URL')).origin;
}

/** Picks a file through the "Choose image" button, as a person would. */
async function choose(
  page: Page,
  file: { name: string; mimeType: string; buffer: Buffer },
  button = 'Choose image',
): Promise<void> {
  const chooser = await clickUntil(demo(page).getByRole('button', { name: button }), () =>
    page.waitForEvent('filechooser', { timeout: CLICK_EFFECT_TIMEOUT_MS }),
  );
  await chooser.setFiles(file);
}

async function openGallery(page: Page): Promise<void> {
  await page.goto('/internal/gallery');
  const button = demo(page).getByRole('button', { name: 'Choose image' });
  await waitForHydration(button);
  await expect(button).toBeEnabled();
}

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('a PNG uploads to storage, is processed and shows from the media host with its alt text', async ({
  page,
}) => {
  const violations = await watchForViolations(page);
  await openGallery(page);
  await expect(demo(page).getByText('PNG, JPEG, WebP, AVIF or GIF, up to 50 MB.')).toBeVisible();

  await choose(page, {
    name: 'yellow-square.png',
    mimeType: 'image/png',
    buffer: solidColourPng(128, 128, [255, 204, 0, 255]),
  });

  const image = demo(page).locator('img');
  await expect(image).toHaveAttribute('src', new RegExp(`^${mediaHost()}/`), {
    timeout: PROCESSED_TIMEOUT_MS,
  });
  await expect
    .poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth))
    .toBe(128);
  await expect(page.getByTestId('image-upload-value')).toHaveText(/^Chosen: \S+, alt text “”\.$/);

  const altText = demo(page).getByLabel('Alt text (required)');
  await altText.fill('A yellow square');
  await altText.blur();
  await expect(page.getByTestId('image-upload-value')).toHaveText(
    /^Chosen: \S+, alt text “A yellow square”\.$/,
  );
  await expect(demo(page).getByRole('img', { name: 'A yellow square' })).toBeVisible();

  // The alt text is on the asset itself.
  const mediaAssetId = (await page.getByTestId('image-upload-value').textContent())
    ?.replace(/^Chosen: /u, '')
    .split(',')[0];
  const response = await page.request.get(`/api/v1/admin/media/${mediaAssetId ?? ''}`);
  expect(response.ok()).toBe(true);
  const body = z.object({ data: AdminMediaAssetDetailSchema }).parse(await response.json());
  expect(body.data).toMatchObject({ altText: 'A yellow square', status: 'READY' });

  expect(await violations()).toEqual([]);
});

test('files that break a rule are refused before anything is sent', async ({ page }) => {
  const sessions: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/upload-sessions')) {
      sessions.push(request.url());
    }
  });
  await openGallery(page);

  await choose(page, { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(demo(page).getByRole('alert')).toHaveText(
    '“notes.txt” is not an image the media library takes. Use PNG, JPEG, WebP, AVIF or GIF.',
  );

  // A fresh page: in Firefox, Playwright catches only the first file chooser of a page now and then.
  await openGallery(page);
  await choose(page, { name: 'empty.png', mimeType: 'image/png', buffer: Buffer.alloc(0) });
  await expect(demo(page).getByRole('alert')).toHaveText('“empty.png” is empty.');
  expect(sessions).toEqual([]);
});

test('an image smaller than the required size is refused once processed', async ({ page }) => {
  await openGallery(page);
  await choose(page, {
    name: 'tiny.png',
    mimeType: 'image/png',
    buffer: solidColourPng(32, 32, [0, 120, 255, 255]),
  });
  await expect(demo(page).getByRole('alert')).toHaveText(
    'This image is 32 × 32 px. Use one of at least 64 × 64 px.',
    { timeout: PROCESSED_TIMEOUT_MS },
  );
  await expect(demo(page).getByRole('button', { name: 'Choose another image' })).toBeVisible();
  await expect(page.getByTestId('image-upload-value')).toHaveText('No image chosen.');
});

test('the widget passes axe in both themes, empty and with an image', async ({ page }) => {
  for (const theme of ['dark', 'light']) {
    await page.addInitScript((name) => {
      localStorage.setItem('zappyo:admin-theme:v1', name);
    }, theme);
    await openGallery(page);
    const empty = await new AxeBuilder({ page }).include('#image-upload-demo').analyze();
    expect(empty.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);

    await choose(page, {
      name: 'green-square.png',
      mimeType: 'image/png',
      buffer: solidColourPng(96, 96, [0, 160, 80, 255]),
    });
    await expect(demo(page).getByLabel('Alt text (required)')).toBeVisible({
      timeout: PROCESSED_TIMEOUT_MS,
    });
    const chosen = await new AxeBuilder({ page }).include('#image-upload-demo').analyze();
    expect(chosen.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  }
});
