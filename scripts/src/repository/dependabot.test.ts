/**
 * Checks .github/dependabot.yml (P8-PL-14, decision 0037): every kind of dependency is covered and every
 * folder it names exists, so a moved folder cannot silently stop its update pull requests.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const CONFIG = readFileSync(path.join(ROOT, '.github/dependabot.yml'), 'utf8');

function valuesOf(pattern: RegExp): string[] {
  return [...CONFIG.matchAll(pattern)].map((match) => match[1] ?? '');
}

/** A folder Dependabot reads: `/x/*` stands for every folder directly inside `/x`. */
function foldersOf(entry: string): string[] {
  const relative = entry.replace(/^\//, '');
  if (!relative.endsWith('/*')) return [path.join(ROOT, relative)];
  const parent = path.join(ROOT, relative.slice(0, -2));
  return readdirSync(parent, { withFileTypes: true })
    .filter((item) => item.isDirectory())
    .map((item) => path.join(parent, item.name));
}

describe('the Dependabot configuration', () => {
  it('covers the pnpm workspace, the actions, the Dockerfiles and the Compose files', () => {
    expect(valuesOf(/^\s*- package-ecosystem: (\S+)$/gm)).toEqual([
      'npm',
      'github-actions',
      'docker',
      'docker-compose',
    ]);
  });

  it('names only folders that exist', () => {
    const entries = [...valuesOf(/^\s+directory: (\S+)$/gm), ...valuesOf(/^\s+- (\/\S*)$/gm)];

    expect(entries.length).toBeGreaterThanOrEqual(7);
    const folders = entries.flatMap(foldersOf);
    expect(folders.length).toBeGreaterThan(entries.length);
    expect(folders.filter((folder) => !existsSync(folder))).toEqual([]);
  });

  it('reads the Dockerfiles where they live', () => {
    expect(
      readdirSync(path.join(ROOT, 'infrastructure/docker')).filter((name) =>
        name.endsWith('.Dockerfile'),
      ),
    ).not.toEqual([]);
    expect(valuesOf(/^\s+directory: (\S+)$/gm)).toContain('/infrastructure/docker');
  });

  it('proposes no major version of a base or service image, which would change the tech stack', () => {
    const blocks = CONFIG.split(/^\s*- package-ecosystem: /m).slice(1);
    const images = blocks.filter((block) => /^docker(-compose)?\n/.test(block));

    expect(images).toHaveLength(2);
    for (const block of images) {
      expect(block).toMatch(
        /ignore:\n\s+- dependency-name: '\*'\n\s+update-types: \[version-update:semver-major\]/,
      );
    }
  });

  it('never merges an update by itself', () => {
    expect(CONFIG).not.toMatch(/auto-?merge/i);
  });
});
