/**
 * Keeps kyp/runbooks.md honest (P8-BE-13): every admin screen a runbook names must be a page of the admin
 * panel. A screen is named in backticks as kyp/adminpanel/screens.md writes it: `/system/jobs`,
 * `/games/[gameId]/publication`; a query string is ignored. A path counts as a screen when its first part
 * is one of the admin panel's own top-level folders, so server paths such as `/etc/zappyo` are left alone.
 * The API routes and job names the runbooks give are checked in apps/api and apps/worker (runbooks.test.ts).
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const REPOSITORY = fileURLToPath(new URL('../../../', import.meta.url));
const RUNBOOKS = path.join(REPOSITORY, 'kyp/runbooks.md');
const ADMIN_APP = path.join(REPOSITORY, 'apps/admin/app');

/**
 * `internal` holds only the development gallery; in the runbooks `/internal/…` always means the API's or
 * the website's server-to-server routes.
 */
const NOT_SCREEN_FOLDERS: ReadonlySet<string> = new Set(['internal']);

/** A path in backticks that starts with `/`, without its query string. */
const NAMED_PATH = /`(\/[^`?\s]*)[^`]*`/g;

/** Every page of the admin panel as its address: `(panel)/games/[gameId]/page.tsx` is `/games/[gameId]`. */
function adminScreens(): Set<string> {
  const pages = readdirSync(ADMIN_APP, { recursive: true, encoding: 'utf8' }).filter(
    (file) => path.basename(file) === 'page.tsx',
  );
  return new Set(
    pages.map((file) => {
      const parts = path
        .dirname(file)
        .split(path.sep)
        .filter((part) => part !== '.' && !part.startsWith('('));
      return `/${parts.join('/')}`;
    }),
  );
}

function firstPartOf(screen: string): string {
  return screen.split('/')[1] ?? '';
}

function screensNamedInRunbooks(screens: Set<string>): string[] {
  const topFolders = new Set(
    [...screens].map(firstPartOf).filter((part) => part !== '' && !NOT_SCREEN_FOLDERS.has(part)),
  );
  const text = readFileSync(RUNBOOKS, 'utf8');
  return [...text.matchAll(NAMED_PATH)]
    .map(([, named = '']) => named)
    .filter((named) => topFolders.has(firstPartOf(named)));
}

describe('the admin screens named in kyp/runbooks.md', () => {
  const screens = adminScreens();

  it('names screens at all, so a broken pattern cannot pass by finding none', () => {
    expect(screensNamedInRunbooks(screens).length).toBeGreaterThan(10);
  });

  it('are all pages of the admin panel', () => {
    const unknown = screensNamedInRunbooks(screens).filter((named) => !screens.has(named));
    expect(unknown).toEqual([]);
  });
});
