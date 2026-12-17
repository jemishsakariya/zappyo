import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

/*
 * P7-FE-07: list orders, play counts, ratings and badges are decided by the API (decision 0030 section 5),
 * never in the website's code. This test reads the website's own source files and fails when one of them
 * gives a game a badge or sorts games by plays or votes.
 */

const WEBSITE_ROOT = path.resolve(import.meta.dirname, '../../..');
/** Folders that are not the website's code: dependencies, the build, the browser tests. */
const SKIPPED_FOLDERS = new Set(['node_modules', '.next', 'tests', 'test', 'public', 'coverage']);
/** The component gallery shows sample cards with every badge, on purpose. */
const SAMPLE_FOLDER = path.join('app', 'internal', 'gallery');

function sourceFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) {
      return SKIPPED_FOLDERS.has(entry.name) ? [] : sourceFiles(full);
    }
    const isSource = /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name);
    return isSource ? [full] : [];
  });
}

/** A badge written by the website: `badge: 'HOT'`, `badge = "TOP"`. */
const BADGE_RULE = /badge\s*[:=]\s*['"](HOT|NEW|TOP)['"]/;
/** A list sorted by plays or votes. */
const POPULARITY_SORT = /\.(sort|toSorted)\([^)]*(playsCount|likePercent|likes|dislikes)/;

describe('ranking rules', () => {
  const files = sourceFiles(WEBSITE_ROOT).filter(
    (file) => !path.relative(WEBSITE_ROOT, file).startsWith(SAMPLE_FOLDER),
  );

  it('reads the website’s source files', () => {
    expect(
      files.some((file) =>
        file.endsWith(path.join('features', 'catalog', 'components', 'game-badge.tsx')),
      ),
    ).toBe(true);
  });

  it('never gives a game a badge or sorts games by plays or votes in website code', () => {
    const offending = files.filter((file) => {
      const text = readFileSync(file, 'utf8');
      return BADGE_RULE.test(text) || POPULARITY_SORT.test(text);
    });
    expect(offending.map((file) => path.relative(WEBSITE_ROOT, file))).toEqual([]);
  });
});
