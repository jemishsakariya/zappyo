/**
 * Scenario 14, "Admin integrates a standard HTML5 Canvas game" (kyp/testing.md section 4), the admin half:
 * our HTML5 Canvas example without the SDK (P2-FE-12, `example-canvas-plain.zip`) is uploaded, found to be
 * HTML5, given no SDK features, made live and played in the private preview through the real game host
 * (`fixtures/integrations.ts`). The website half is P2-FE-15.
 */
import { test } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { deleteTestGames } from '../fixtures/game-builds';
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

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('the Canvas example is processed as HTML5, made live and played in the preview', async ({
  page,
}) => {
  test.setTimeout(360_000);
  await integrateEngineGame(page, proxy, {
    fixture: 'example-canvas-plain.zip',
    engine: 'HTML5',
    usesSdk: false,
  });
});
