/**
 * Builds the example games (`examples/<name>/`) into complete game builds under `dist/examples/<name>/`,
 * ready to zip and upload or to open in a browser: each example's own files, plus what a developer copies
 * in themselves: the SDK script (`zappyo-sdk.js`) for the `-sdk` examples and Phaser
 * (`lib/phaser.min.js`) for the Phaser ones. The test fixtures are made from these builds.
 *
 * Usage: node scripts/build-examples.mjs [output folder]   (default: dist/examples)
 */
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildSdkScript, SDK_SCRIPT_NAME } from './build-sdk-script.mjs';

/** Every example that is a game build, and what is copied into it. */
export const EXAMPLES = {
  'canvas-sdk': { usesSdk: true, usesPhaser: false },
  'canvas-plain': { usesSdk: false, usesPhaser: false },
  'phaser-sdk': { usesSdk: true, usesPhaser: true },
  'phaser-plain': { usesSdk: false, usesPhaser: true },
};

const packageRoot = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);

/** Phaser's one-file build, from the installed `phaser` package. */
function phaserScript() {
  return join(dirname(require.resolve('phaser/package.json')), 'dist', 'phaser.min.js');
}

/** Builds every example into `outputFolder`, replacing what was there. */
export async function buildExamples(outputFolder) {
  rmSync(outputFolder, { recursive: true, force: true });
  for (const [name, { usesSdk, usesPhaser }] of Object.entries(EXAMPLES)) {
    const target = join(outputFolder, name);
    cpSync(join(packageRoot, 'examples', name), target, { recursive: true });
    if (usesSdk) {
      await buildSdkScript(join(target, SDK_SCRIPT_NAME));
    }
    if (usesPhaser) {
      mkdirSync(join(target, 'lib'), { recursive: true });
      cpSync(phaserScript(), join(target, 'lib', 'phaser.min.js'));
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await buildExamples(process.argv[2] ?? join(packageRoot, 'dist', 'examples'));
}
