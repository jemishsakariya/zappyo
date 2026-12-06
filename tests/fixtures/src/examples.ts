/**
 * The SDK example games as game builds (P2-FE-12): read from `packages/game-sdk/dist/examples`, which the
 * game-sdk package build writes (`scripts/build-examples.mjs`), with the SDK script and Phaser already
 * copied in. This package depends on `@zappyo/game-sdk`, so Turborepo builds it first.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

import type { ZipEntry } from './zip-writer.js';

/** The same from `src/` and from `dist/`: both are two folders below `tests/`. */
export const EXAMPLES_FOLDER = resolve(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'packages',
  'game-sdk',
  'dist',
  'examples',
);

/** The example builds there are. */
export const EXAMPLE_NAMES = ['canvas-sdk', 'canvas-plain', 'phaser-sdk', 'phaser-plain'] as const;
export type ExampleName = (typeof EXAMPLE_NAMES)[number];

/** Every file of one built example, paths relative to its folder with `/`, in a stable order. */
export function exampleGameFiles(name: ExampleName): ZipEntry[] {
  const folder = join(EXAMPLES_FOLDER, name);
  if (!existsSync(folder)) {
    throw new Error(
      `The example "${name}" is not built. Run: pnpm --filter @zappyo/game-sdk build`,
    );
  }
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()
    .map((path) => ({
      path: relative(folder, path).split(sep).join('/'),
      data: readFileSync(path),
    }));
}
