/** The media library in browser tests: unique file names, opening the library, uploading through it. */
import { randomBytes } from 'node:crypto';

import { expect, type Page } from '@playwright/test';
import { solidColourPng } from '@zappyo/test-fixtures';
import { z } from 'zod';

import { CLICK_EFFECT_TIMEOUT_MS, clickUntil, waitForHydration } from './hydration';

/** Uploading, processing by the worker and the first image load can take a while on a busy machine. */
export const PROCESSED_TIMEOUT_MS = 45_000;

/** A file name no other test uses, so searches find only this test's file. */
export function uniqueName(stem: string): string {
  return `${stem}-${randomBytes(4).toString('hex')}.png`;
}

export async function openLibrary(page: Page, query = ''): Promise<void> {
  await page.goto(`/media${query}`);
  const button = page.getByRole('button', { name: 'Choose image' });
  await waitForHydration(button);
  await expect(button).toBeEnabled();
}

/** Uploads a PNG from the library and waits for its details panel, which opens once it is processed. */
export async function uploadInLibrary(page: Page, name: string): Promise<string> {
  const chooser = await clickUntil(page.getByRole('button', { name: 'Choose image' }), () =>
    page.waitForEvent('filechooser', { timeout: CLICK_EFFECT_TIMEOUT_MS }),
  );
  await chooser.setFiles({
    name,
    mimeType: 'image/png',
    buffer: solidColourPng(96, 96, [200, 40, 40, 255]),
  });
  const details = page.getByRole('dialog', { name });
  await expect(details).toBeVisible({ timeout: PROCESSED_TIMEOUT_MS });
  await expect(details.getByText('Ready')).toBeVisible();
  return mediaIdOf(page, name);
}

/** The id of the one file with this name, from the API as the signed-in admin. */
export async function mediaIdOf(page: Page, name: string): Promise<string> {
  const response = await page.request.get(`/api/v1/admin/media?q=${encodeURIComponent(name)}`);
  expect(response.ok()).toBe(true);
  const body = z
    .object({ data: z.array(z.object({ id: z.string() })).length(1) })
    .parse(await response.json());
  return body.data[0]?.id ?? '';
}
