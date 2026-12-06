/**
 * P2-FE-12 docs check: the developer guide (`README.md`) names every public call of the SDK and every
 * function of the Unity bridge, so a new call cannot ship without its documentation.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { createGameSdk } from './sdk.js';

const PACKAGE_ROOT = join(import.meta.dirname, '..');
const README = readFileSync(join(PACKAGE_ROOT, 'README.md'), 'utf8');

/** The SDK's calls, read from a real SDK object, so the list cannot fall behind the code. */
function sdkCalls(): string[] {
  const sdk = createGameSdk({
    window: {
      parent: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    },
  });
  return Object.keys(sdk);
}

describe('the developer guide', () => {
  it('describes every public call of the SDK in its table', () => {
    const calls = sdkCalls();
    expect(calls.length).toBeGreaterThan(10);
    for (const call of calls) {
      expect(README, call).toMatch(new RegExp(`^\\| \`${call}\\(`, 'mu'));
    }
  });

  it('shows every C# call of the Unity bridge', () => {
    const csharp = readFileSync(join(PACKAGE_ROOT, 'examples', 'unity', 'ZappyoSdk.cs'), 'utf8');
    const publicCalls = [...csharp.matchAll(/^ {4}public void (\w+)\(/gmu)].map(
      (match) => match[1],
    );
    expect(publicCalls).toHaveLength(10);
    for (const call of publicCalls) {
      expect(README, String(call)).toContain(`${String(call)}(`);
    }
  });

  it('links every example folder', () => {
    for (const folder of ['canvas-sdk', 'canvas-plain', 'phaser-sdk', 'phaser-plain', 'unity']) {
      expect(README).toContain(`(./examples/${folder})`);
    }
  });
});
