import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { FIXTURES, fixturePath, type FixtureName } from '@zappyo/test-fixtures';
import { SETTINGS_DEFAULTS } from '@zappyo/validation';
import { afterAll, describe, expect, it } from 'vitest';

import { findEntryPoint } from './entry-point.js';
import { extractArchive } from './extract.js';

const scratch = mkdtempSync(join(tmpdir(), 'zappyo-entry-point-'));
afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

/** The file paths of a fixture as extraction leaves them (nested root removed). */
async function pathsOf(name: FixtureName): Promise<string[]> {
  const result = await extractArchive(
    fixturePath(name),
    mkdtempSync(join(scratch, 'build-')),
    SETTINGS_DEFAULTS.uploads,
  );
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.files.map((file) => file.path);
}

describe('findEntryPoint with the fixtures', () => {
  it.each<FixtureName>([
    'html5-minimal.zip',
    'html5-nested-root.zip',
    'html5-with-os-leftovers.zip',
  ])('finds index.html in %s', async (name) => {
    expect(FIXTURES[name].expected).toEqual({ status: 'READY', entryPoint: 'index.html' });
    expect(findEntryPoint(await pathsOf(name), null)).toEqual({
      ok: true,
      entryPoint: 'index.html',
    });
  });

  it('fails html5-no-index.zip and lists both pages', async () => {
    expect(FIXTURES['html5-no-index.zip'].expected).toMatchObject({
      code: 'ENTRY_POINT_NOT_FOUND',
    });
    const result = findEntryPoint(await pathsOf('html5-no-index.zip'), null);
    expect(result).toMatchObject({
      ok: false,
      code: 'ENTRY_POINT_NOT_FOUND',
      candidates: ['game.html', 'menu.html'],
    });
    expect(result).toHaveProperty('message', expect.stringMatching(/2 HTML files to choose from/));
  });

  it('uses the admin’s choice for html5-no-index.zip', async () => {
    expect(findEntryPoint(await pathsOf('html5-no-index.zip'), 'menu.html')).toEqual({
      ok: true,
      entryPoint: 'menu.html',
    });
  });
});

describe('findEntryPoint rules', () => {
  it('prefers the override to index.html when the file exists', () => {
    expect(findEntryPoint(['index.html', 'play/start.html'], 'play/start.html')).toEqual({
      ok: true,
      entryPoint: 'play/start.html',
    });
  });

  it('refuses an override that is not in the build, with the candidates', () => {
    const result = findEntryPoint(['index.html', 'js/game.js'], 'start.html');
    expect(result).toMatchObject({ ok: false, candidates: ['index.html'] });
    expect(result).toHaveProperty(
      'message',
      expect.stringMatching(/"start\.html" is not in this build/),
    );
  });

  it('takes index.html in any letter case, from the main folder only', () => {
    expect(findEntryPoint(['Index.HTML', 'a.html'], null)).toEqual({
      ok: true,
      entryPoint: 'Index.HTML',
    });
    expect(findEntryPoint(['sub/index.html', 'sub/other.html', 'main.htm'], null)).toEqual({
      ok: true,
      entryPoint: 'main.htm',
    });
  });

  it('takes the only HTML file in the main folder', () => {
    expect(findEntryPoint(['game.html', 'levels/one.html', 'js/game.js'], null)).toEqual({
      ok: true,
      entryPoint: 'game.html',
    });
  });

  it('fails when only folders hold HTML files, main folder first in the list', () => {
    const result = findEntryPoint(['b/z.html', 'a/y/x.html', 'b/a.html'], null);
    expect(result).toMatchObject({ ok: false, candidates: ['b/a.html', 'b/z.html', 'a/y/x.html'] });
  });

  it('fails with its own message when there is no HTML at all', () => {
    const result = findEntryPoint(['js/game.js'], null);
    expect(result).toMatchObject({ ok: false, candidates: [] });
    expect(result).toHaveProperty('message', expect.stringMatching(/no HTML file/));
  });

  it('lists at most 50 candidates', () => {
    const pages = Array.from({ length: 60 }, (_, index) => `page${String(index)}.html`);
    const result = findEntryPoint(pages, null);
    expect(result.ok ? [] : result.candidates).toHaveLength(50);
  });
});
