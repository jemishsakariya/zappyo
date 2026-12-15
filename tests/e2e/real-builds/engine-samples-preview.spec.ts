/**
 * The open-source engine samples (tests/fixtures/samples/README.md, decision 0023) in the admin panel: each
 * is uploaded, processed by the real worker, found to be its engine, made live and played in the private
 * preview through the real game host (`fixtures/integrations.ts`, as scenarios 13 and 14 do for our own
 * examples). The website half is in `game-page.spec.ts`.
 */
import { readFileSync } from 'node:fs';

import { expect, test, type Frame } from '@playwright/test';
import { godotSamplePath, UNITY_SAMPLE_COMPRESSIONS, unitySamplePath } from '@zappyo/test-fixtures';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { deleteTestGames, type BuildArchive } from '../fixtures/game-builds';
import { startGameHost, type ProxyContainer } from '../fixtures/game-host';
import { integrateEngineGame } from '../fixtures/integrations';

let proxy: ProxyContainer;

test.beforeAll(async () => {
  proxy = await startGameHost();
});

test.afterAll(() => {
  proxy.stop();
});

test.afterEach(deleteTestGames);

test.beforeEach(async ({ context, page }) => {
  // The samples draw with WebGL, which headless Firefox in the development sandbox lacks; the website test
  // checks the player's message for that case.
  const hasWebGl = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    return canvas.getContext('webgl2') !== null || canvas.getContext('webgl') !== null;
  });
  test.skip(!hasWebGl, 'This browser has no WebGL here.');
  await signInThroughApi(context, await createTestAdmin());
});

interface Sample {
  /** The sample's name in the test's title, when it is not the engine's. */
  name?: string;
  engine: string;
  archive: () => BuildArchive;
  /** What shows, beyond a canvas, that the engine really started. */
  started?: (frame: Frame) => Promise<void>;
}

const samples: readonly Sample[] = [
  { engine: 'Three.js', archive: () => 'sample-threejs-cubes.zip' },
  { engine: 'PlayCanvas', archive: () => 'sample-playcanvas-orbs.zip' },
  {
    engine: 'Godot',
    archive: () => ({ name: 'godot-pong.zip', buffer: readFileSync(godotSamplePath()) }),
  },
  // The published Brotli build and the Gzip and uncompressed variants re-packed from it (decision 0023).
  ...UNITY_SAMPLE_COMPRESSIONS.map((compression): Sample => ({
    name: `Unity WebGL (${compression})`,
    engine: 'Unity WebGL',
    archive: () => ({
      name: `unity-loading-test-${compression}.zip`,
      buffer: readFileSync(unitySamplePath(compression)),
    }),
    // The sample's page marks its loading screen finished once `createUnityInstance` has started.
    started: async (frame) => {
      await expect(frame.locator('#unity-loading-container')).toHaveClass(/\bfinished\b/u, {
        timeout: 90_000,
      });
    },
  })),
];

for (const { name, engine, archive, started } of samples) {
  test(`the ${name ?? engine} sample is processed as ${engine}, made live and played in the preview`, async ({
    page,
  }) => {
    test.setTimeout(360_000);
    const frame = await integrateEngineGame(page, proxy, {
      fixture: archive(),
      engine,
      usesSdk: false,
    });
    await started?.(frame);
  });
}
