/**
 * Builds the one-file SDK script (`zappyo-sdk.js`) that games copy into their build (decision FE-0018):
 * `src/script.ts` and everything it imports, `zod/mini` included, bundled, minified and wrapped so it adds
 * nothing to the page but `window.ZappyoGameSDK`.
 *
 * Usage: node scripts/build-sdk-script.mjs [output file]   (default: dist/zappyo-sdk.js)
 */
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

export const SDK_SCRIPT_NAME = 'zappyo-sdk.js';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

/** Bundles the script into `outfile`. */
export async function buildSdkScript(outfile) {
  await build({
    absWorkingDir: packageRoot,
    entryPoints: ['src/script.ts'],
    outfile,
    bundle: true,
    format: 'iife',
    minify: true,
    target: 'es2020',
    platform: 'browser',
    legalComments: 'none',
    logLevel: 'warning',
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await buildSdkScript(process.argv[2] ?? `dist/${SDK_SCRIPT_NAME}`);
}
