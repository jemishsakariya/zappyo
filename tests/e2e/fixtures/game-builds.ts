/**
 * Game builds in the end-to-end scenarios: a game created through the API, builds uploaded through the
 * admin panel's own upload and processed by the real worker, versions made live from the version history,
 * and the build the public game resource plays (what the website's game page reads).
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { createTestGame, deleteTestGames, type TestGame } from '@admin-tests/games';
import { CLICK_EFFECT_TIMEOUT_MS, clickUntil, waitForHydration } from '@admin-tests/hydration';
import { requiredEnv } from '@admin-tests/test-env';
import { fixtureBytes, type FixtureName } from '@zappyo/test-fixtures';
import pg from 'pg';

import { API_TEST_URL } from './admin-accounts';

export { createTestGame, deleteTestGames, type TestGame };

/** The worker scans and unpacks the build; with every browser project at once that takes a while. */
export const PROCESSED_TIMEOUT_MS = 120_000;

export const versionHistory = (page: Page): Locator =>
  page.getByRole('region', { name: 'Version history' });

/** One version in the history: a table row on a wide screen, a card on a phone. */
export function versionEntry(page: Page, versionNumber: number): Locator {
  return versionHistory(page)
    .locator('tr, li')
    .filter({
      has: page.getByRole('link', { name: `Version ${String(versionNumber)}`, exact: true }),
    });
}

/** The "Active build" line at the top of the Builds tab. */
export function activeBuildLine(page: Page): Locator {
  return page.getByRole('region', { name: 'Builds' }).getByRole('definition').first();
}

/** A build to upload: a fixture of the catalogue, or an archive made apart (the Godot sample). */
export type BuildArchive = FixtureName | { name: string; buffer: Buffer };

/**
 * Uploads a test build on the open Builds tab and waits until the worker has made it ready. The first
 * build goes through the file chooser; later ones are set on the ZIP input itself, as in the admin panel's
 * own browser tests (in Playwright's Firefox a second file chooser on the page does not always open).
 */
export async function uploadReadyVersion(
  page: Page,
  archive: BuildArchive,
  versionNumber: number,
): Promise<void> {
  const name = typeof archive === 'string' ? archive : archive.name;
  const buffer = typeof archive === 'string' ? fixtureBytes(archive) : archive.buffer;
  const upload = page.getByRole('group', { name: 'Upload a build' });
  const button = upload.getByRole('button', { name: 'Choose ZIP file' });
  await waitForHydration(button);
  await expect(button).toBeEnabled();
  const file = { name, mimeType: 'application/zip', buffer };
  if (versionNumber === 1) {
    const chooser = await clickUntil(button, () =>
      page.waitForEvent('filechooser', { timeout: CLICK_EFFECT_TIMEOUT_MS }),
    );
    await chooser.setFiles(file);
  } else {
    await page.getByTestId('build-zip-input').setInputFiles(file);
  }
  await expect(upload.getByRole('status')).toHaveText(
    `“${name}” is uploaded. The new build is being checked now.`,
  );
  await expect(versionEntry(page, versionNumber).getByText('Ready')).toBeVisible({
    timeout: PROCESSED_TIMEOUT_MS,
  });
}

/** Opens a version's row menu in the history and chooses Activate. */
export async function chooseActivate(page: Page, versionNumber: number): Promise<void> {
  await versionHistory(page)
    .getByRole('button', { name: `Actions for Version ${String(versionNumber)}` })
    .click();
  await page.getByRole('menuitem', { name: 'Activate' }).click();
}

/**
 * Marks the game published straight in PostgreSQL. The API publishes only a game with every detail the
 * website needs (scenario 7 covers that); these scenarios are about its builds.
 */
export async function markPublished(gameId: string): Promise<void> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    const updated = await client.query(
      `update games set status = 'PUBLISHED', published_at = now() where id = $1`,
      [gameId],
    );
    expect(updated.rowCount).toBe(1);
  } finally {
    await client.end();
  }
}

/** The build the public game resource tells the website to play, or `null` when it has none. */
export async function publicBuildId(slug: string): Promise<string | null> {
  const response = await fetch(`${API_TEST_URL}/v1/games/${encodeURIComponent(slug)}`);
  if (response.status !== 200) {
    return null;
  }
  const body: unknown = await response.json();
  const data: unknown =
    typeof body === 'object' && body !== null ? Reflect.get(body, 'data') : null;
  const play: unknown =
    typeof data === 'object' && data !== null ? Reflect.get(data, 'play') : null;
  const buildId: unknown =
    typeof play === 'object' && play !== null ? Reflect.get(play, 'buildId') : null;
  return typeof buildId === 'string' ? buildId : null;
}

/** The id of a version, read from its link in the history (`/games/{id}/builds/{buildId}`). */
export async function buildIdOf(page: Page, versionNumber: number): Promise<string> {
  const href = await versionHistory(page)
    .getByRole('link', { name: `Version ${String(versionNumber)}`, exact: true })
    .getAttribute('href');
  const buildId = href?.split('/').at(-1);
  if (buildId === undefined || buildId === '') {
    throw new Error(`No link for version ${String(versionNumber)}.`);
  }
  return buildId;
}

/** Makes a version live from the history's row menu and waits for the panel to say so. */
export async function makeLive(page: Page, title: string, versionNumber: number): Promise<void> {
  const version = `version ${String(versionNumber)}`;
  await chooseActivate(page, versionNumber);
  await page
    .getByRole('alertdialog', { name: `Make ${version} the live version of '${title}'?` })
    .getByRole('button', { name: 'Make live' })
    .click();
  await expect(page.getByText(`Version ${String(versionNumber)} is now live.`)).toBeVisible();
}

/**
 * A value on a build's page (`/games/{id}/builds/{buildId}`), by its section ("About this build",
 * "Detection", "Safety checks") and its label.
 */
export function buildDetail(page: Page, section: string, label: string): Locator {
  return page.getByRole('region', { name: section }).locator(`dt:text-is("${label}") + dd`);
}
