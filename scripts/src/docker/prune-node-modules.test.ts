import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { pruneNodeModules } from './prune-node-modules.js';

let root = '';

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

/** A store entry `.pnpm/<entry>/node_modules/<name>` with one file, linked to `dependencies`. */
function storePackage(
  entry: string,
  name: string,
  dependencies: Record<string, string> = {},
): void {
  const folder = path.join(root, 'node_modules/.pnpm', entry, 'node_modules');
  mkdirSync(path.join(folder, name), { recursive: true });
  writeFileSync(path.join(folder, name, 'index.js'), '');
  for (const [dependency, dependencyEntry] of Object.entries(dependencies)) {
    const link = path.join(folder, dependency);
    mkdirSync(path.dirname(link), { recursive: true });
    symlinkSync(
      path.join(root, 'node_modules/.pnpm', dependencyEntry, 'node_modules', dependency),
      link,
    );
  }
}

/** The app's own dependency `node_modules/<name>` → its store entry. */
function appDependency(name: string, entry: string): void {
  const link = path.join(root, 'node_modules', name);
  mkdirSync(path.dirname(link), { recursive: true });
  symlinkSync(path.join(root, 'node_modules/.pnpm', entry, 'node_modules', name), link);
}

/** A deploy folder like the API's: the Prisma client with the CLI and TypeScript as its peers. */
function apiLikeLayout(): void {
  root = mkdtempSync(path.join(tmpdir(), 'zappyo-prune-'));
  storePackage('fastify@5', 'fastify', { 'light-my-request': 'light-my-request@6' });
  storePackage('light-my-request@6', 'light-my-request');
  storePackage('@prisma+client@7_prisma@7_typescript@6', '@prisma/client', {
    '@prisma/client-runtime-utils': '@prisma+client-runtime-utils@7',
    prisma: 'prisma@7',
    typescript: 'typescript@6',
  });
  storePackage('@prisma+client-runtime-utils@7', '@prisma/client-runtime-utils');
  storePackage('prisma@7', 'prisma', { '@prisma/studio-core': '@prisma+studio-core@0' });
  storePackage('@prisma+studio-core@0', '@prisma/studio-core');
  storePackage('typescript@6', 'typescript');
  appDependency('fastify', 'fastify@5');
  appDependency('@prisma/client', '@prisma+client@7_prisma@7_typescript@6');
}

const store = (): string => path.join(root, 'node_modules/.pnpm');

describe('pruneNodeModules', () => {
  it('removes the Prisma CLI and TypeScript with what only they need', () => {
    apiLikeLayout();

    const report = pruneNodeModules(root);

    expect(report.removedStoreEntries.sort()).toEqual([
      '@prisma+studio-core@0',
      'prisma@7',
      'typescript@6',
    ]);
    expect(existsSync(path.join(store(), 'prisma@7'))).toBe(false);
  });

  it('keeps everything the app reaches, through any depth', () => {
    apiLikeLayout();

    pruneNodeModules(root);

    for (const kept of [
      'fastify@5',
      'light-my-request@6',
      '@prisma+client@7_prisma@7_typescript@6',
      '@prisma+client-runtime-utils@7',
    ]) {
      expect(existsSync(path.join(store(), kept)), kept).toBe(true);
    }
    expect(existsSync(path.join(root, 'node_modules/@prisma/client/index.js'))).toBe(true);
  });

  it('deletes the links that pointed at the removed packages', () => {
    apiLikeLayout();

    const report = pruneNodeModules(root);

    const clientFolder = path.join(store(), '@prisma+client@7_prisma@7_typescript@6/node_modules');
    expect(existsSync(path.join(clientFolder, 'prisma'))).toBe(false);
    expect(report.removedLinks).toBe(2);
  });

  it('changes nothing the second time', () => {
    apiLikeLayout();
    pruneNodeModules(root);

    expect(pruneNodeModules(root)).toEqual({ removedStoreEntries: [], removedLinks: 0 });
  });
});
