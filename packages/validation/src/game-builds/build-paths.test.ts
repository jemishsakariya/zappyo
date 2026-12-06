import { describe, expect, it } from 'vitest';

import {
  buildPathKey,
  isArchiveFile,
  isOsLeftover,
  normaliseBuildPath,
  parentFoldersOf,
} from './build-paths.js';

describe('normaliseBuildPath', () => {
  it.each([
    ['index.html', 'index.html', false],
    ['./js/game.js', 'js/game.js', false],
    ['js//game.js', 'js/game.js', false],
    ['js/./game.js', 'js/game.js', false],
    ['img/', 'img', true],
    ['./', '', true],
    ['..game/data..bin', '..game/data..bin', false],
  ])('turns %j into %j', (name, path, isDirectory) => {
    expect(normaliseBuildPath(name)).toEqual({ ok: true, path, isDirectory });
  });

  it.each([
    ['../escape.txt', /`\.\.`/],
    ['js/../../escape.txt', /`\.\.`/],
    ['/etc/passwd', /absolute/],
    ['c:escape.txt', /drive letter/],
    ['js\\game.js', /backslash/],
    ['img/\u001b.png', /control character/],
    ['img/\u0085.png', /control character/],
    ['', /empty/],
    ['.', /empty/],
  ])('refuses %j', (name, problem) => {
    const result = normaliseBuildPath(name);
    expect(result).toMatchObject({ ok: false });
    expect(result).toHaveProperty('problem', expect.stringMatching(problem));
  });

  it('measures limits in UTF-8 bytes, not characters', () => {
    // 128 two-byte letters: 256 bytes, one over the limit, in only 128 characters.
    expect(normaliseBuildPath(`${'é'.repeat(128)}.js`)).toMatchObject({ ok: false });
    expect(normaliseBuildPath(`${'é'.repeat(125)}.js`)).toMatchObject({ ok: true });
  });

  it('allows a whole path of up to 1,024 bytes', () => {
    const folders = `${'n'.repeat(200)}/`.repeat(5);
    expect(normaliseBuildPath(`${folders}${'x'.repeat(19)}`)).toMatchObject({ ok: true });
    expect(normaliseBuildPath(`${folders}${'x'.repeat(20)}`)).toMatchObject({ ok: false });
  });

  it('counts three- and four-byte characters as UTF-8 does', () => {
    // 85 three-byte characters are 255 bytes; 64 four-byte emoji are 256.
    expect(normaliseBuildPath('語'.repeat(85))).toMatchObject({ ok: true });
    expect(normaliseBuildPath('語'.repeat(86))).toMatchObject({ ok: false });
    expect(normaliseBuildPath('🎮'.repeat(63))).toMatchObject({ ok: true });
    expect(normaliseBuildPath('🎮'.repeat(64))).toMatchObject({ ok: false });
  });

  it('allows exactly 20 levels', () => {
    expect(normaliseBuildPath(`${'d/'.repeat(19)}x.js`)).toMatchObject({ ok: true });
    expect(normaliseBuildPath(`${'d/'.repeat(20)}x.js`)).toMatchObject({ ok: false });
  });
});

describe('buildPathKey', () => {
  it('matches paths that differ only in case or Unicode form', () => {
    expect(buildPathKey('JS/Game.js')).toBe(buildPathKey('js/game.js'));
    expect(buildPathKey('img/café.png')).toBe(buildPathKey('img/café.png'));
    expect(buildPathKey('js/game.js')).not.toBe(buildPathKey('js/game2.js'));
  });
});

describe('parentFoldersOf', () => {
  it('lists the folders above a path, nearest to the root first', () => {
    expect(parentFoldersOf('a/b/c.js')).toEqual(['a', 'a/b']);
    expect(parentFoldersOf('index.html')).toEqual([]);
  });
});

describe('isOsLeftover', () => {
  it.each(['__MACOSX/._index.html', '.DS_Store', 'img/.ds_store', 'Thumbs.db', 'a/desktop.ini'])(
    'skips %s',
    (path) => {
      expect(isOsLeftover(path)).toBe(true);
    },
  );

  it.each(['index.html', 'game/__MACOSX/x.js', 'thumbs.dbx'])('keeps %s', (path) => {
    expect(isOsLeftover(path)).toBe(false);
  });
});

describe('isArchiveFile', () => {
  it('knows archive extensions in any case', () => {
    expect(isArchiveFile('game.ZIP')).toBe(true);
    expect(isArchiveFile('Build/game.data.gz')).toBe(true);
    expect(isArchiveFile('zip/index.html')).toBe(false);
  });
});
