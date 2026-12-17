/**
 * Removes the packages an image's `node_modules` holds but the app never loads (P8-BE-05,
 * kyp/deployment.md section 3). `@prisma/client` names the Prisma CLI and TypeScript as optional peer
 * dependencies, so `pnpm deploy` copies both, with everything they need (about 300 MB), into the API and
 * worker images. Migrations run from the migrate image instead (decision 0031 section 3).
 *
 * It walks the links pnpm made, starting from the app's own dependencies, never following a link to a
 * build-only package, then deletes every store folder it did not reach and every link left pointing at
 * nothing. Run inside the image build, on the folder `pnpm deploy` wrote:
 *
 *   node scripts/src/docker/prune-node-modules.ts /out
 *
 * Plain Node (its type stripping runs this file directly), with no imports beyond Node itself, because the
 * build stage has no TypeScript runner for scripts.
 */
import { existsSync, lstatSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import path from 'node:path';

/** Packages only builds and the Prisma CLI use. A link to one of them is never followed. */
export const BUILD_ONLY_PACKAGES: readonly string[] = ['prisma', 'typescript'];

/** What a prune removed. */
export type PruneReport = { removedStoreEntries: string[]; removedLinks: number };

/** The package folders directly in a `node_modules` folder, scoped ones as `@scope/name`. */
function packageNamesIn(folder: string): string[] {
  if (!existsSync(folder)) {
    return [];
  }
  return readdirSync(folder)
    .filter((name) => !name.startsWith('.'))
    .flatMap((name) =>
      name.startsWith('@')
        ? readdirSync(path.join(folder, name)).map((inner) => `${name}/${inner}`)
        : [name],
    );
}

/** The real path of a link, or `null` when it points at nothing. */
function targetOf(linkPath: string): string | null {
  try {
    return realpathSync(linkPath);
  } catch {
    return null;
  }
}

/** The store folder (`.pnpm/<entry>`) a real package path is in, or `null` outside the store. */
function storeEntryOf(store: string, realPath: string): string | null {
  const relative = path.relative(store, realPath);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    return null;
  }
  return relative.split(path.sep)[0] ?? null;
}

/** Every store entry the app can reach from its own dependencies. */
function reachableEntries(
  modules: string,
  store: string,
  skipped: ReadonlySet<string>,
): Set<string> {
  const reached = new Set<string>();
  const queue = packageNamesIn(modules)
    .filter((name) => !skipped.has(name))
    .map((name) => path.join(modules, name));
  while (queue.length > 0) {
    const link = queue.pop() ?? '';
    const realPath = targetOf(link);
    const entry = realPath === null ? null : storeEntryOf(store, realPath);
    if (entry === null || reached.has(entry)) {
      continue;
    }
    reached.add(entry);
    // pnpm puts a package's dependencies next to it, in its store entry's node_modules folder.
    const siblings = path.join(store, entry, 'node_modules');
    for (const name of packageNamesIn(siblings)) {
      if (!skipped.has(name)) {
        queue.push(path.join(siblings, name));
      }
    }
  }
  return reached;
}

/** Delete links whose target is gone, in one `node_modules` folder (and its scopes and `.bin`). */
function removeBrokenLinks(folder: string): number {
  let removed = 0;
  const candidates = [
    ...packageNamesIn(folder).map((name) => path.join(folder, name)),
    ...packageNamesIn(path.join(folder, '.bin')).map((name) => path.join(folder, '.bin', name)),
  ];
  for (const candidate of candidates) {
    if (lstatSync(candidate).isSymbolicLink() && targetOf(candidate) === null) {
      rmSync(candidate, { force: true });
      removed += 1;
    }
  }
  return removed;
}

/** Prune `<root>/node_modules` as described above. */
export function pruneNodeModules(
  root: string,
  buildOnlyPackages: readonly string[] = BUILD_ONLY_PACKAGES,
): PruneReport {
  const modules = path.join(root, 'node_modules');
  const store = path.join(modules, '.pnpm');
  const reached = reachableEntries(modules, store, new Set(buildOnlyPackages));
  const removedStoreEntries = readdirSync(store).filter(
    (entry) => entry !== 'node_modules' && !entry.endsWith('.yaml') && !reached.has(entry),
  );
  for (const entry of removedStoreEntries) {
    rmSync(path.join(store, entry), { recursive: true, force: true });
  }
  let removedLinks =
    removeBrokenLinks(modules) + removeBrokenLinks(path.join(store, 'node_modules'));
  for (const entry of reached) {
    removedLinks += removeBrokenLinks(path.join(store, entry, 'node_modules'));
  }
  return { removedStoreEntries, removedLinks };
}

if (import.meta.main) {
  const root = process.argv[2];
  if (root === undefined) {
    throw new Error(
      'Usage: node scripts/src/docker/prune-node-modules.ts <folder with node_modules>',
    );
  }
  const report = pruneNodeModules(root);
  process.stdout.write(
    `Pruned ${String(report.removedStoreEntries.length)} packages and ` +
      `${String(report.removedLinks)} broken links from ${root}/node_modules.\n`,
  );
}
