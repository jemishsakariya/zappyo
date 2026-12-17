/**
 * The admin half of scenarios 13 and 14 (kyp/testing.md section 4): a game made with an engine we support
 * is uploaded, processed by the real worker, made live, and played in the admin panel's private preview
 * through the real game-host proxy. The website half (the game page) is P2-FE-15. Returns the game frame,
 * for a check that the engine really started.
 */
import { randomBytes } from 'node:crypto';

import { expect, type Frame, type Page } from '@playwright/test';
import {
  buildDetail,
  buildIdOf,
  createTestGame,
  makeLive,
  uploadReadyVersion,
  type BuildArchive,
} from './game-builds';
import {
  playInPreviewScreen,
  previewHostname,
  routeGameHostsToProxy,
  type ProxyContainer,
} from './game-host';

export interface EngineGameCase {
  fixture: BuildArchive;
  /** The engine the worker should find, as the panel names it. */
  engine: string;
  /** Whether the build loads the Zappyo SDK, so the worker suggests its loading events. */
  usesSdk: boolean;
}

export async function integrateEngineGame(
  page: Page,
  proxy: ProxyContainer,
  { fixture, engine, usesSdk }: EngineGameCase,
): Promise<Frame> {
  const title = `${engine} Game ${randomBytes(3).toString('hex')}`;
  const game = await createTestGame(page, title, []);
  await page.goto(`/games/${game.id}/builds`);
  await uploadReadyVersion(page, fixture, 1);
  await makeLive(page, title, 1);
  const buildId = await buildIdOf(page, 1);

  // The worker found the engine…
  await page.goto(`/games/${game.id}/builds/${buildId}`);
  await expect(buildDetail(page, 'Detection', 'Detected engine')).toContainText(engine);
  await expect(buildDetail(page, 'Safety checks', 'Malware scan')).toHaveText('Clean');

  // …which the Game configuration tab shows for the live version, with the SDK's loading events
  // suggested only for a build that loads the SDK.
  await page.goto(`/games/${game.id}/configuration`);
  const setup = page.getByRole('form', { name: 'Game setup' });
  await expect(setup.locator('dt:text-is("Engine found") + dd')).toHaveText(engine);
  const loadingEvents = page
    .getByRole('form', { name: 'Player settings' })
    .getByRole('group', { name: 'SDK features' })
    .getByRole('checkbox', { name: 'Loading and pause events' });
  await expect(loadingEvents).toBeChecked({ checked: usesSdk });

  // The build plays in the private preview, through the game host.
  await routeGameHostsToProxy(page, proxy);
  const frame = await playInPreviewScreen(page, game.id, buildId, 1);
  expect(new URL(frame.url()).hostname).toBe(previewHostname(game.gameKey));
  await expect(frame.locator('canvas').first()).toBeVisible();
  return frame;
}
