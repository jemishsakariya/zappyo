import { SETTINGS_DEFAULTS } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { checkFolderManifest, FOLDER_MAX_FILE_BYTES } from './uploads.folder-rules.js';

const LIMITS = SETTINGS_DEFAULTS.uploads;
const MIB = 1024 * 1024;

function files(...paths: string[]) {
  return paths.map((relativePath) => ({ relativePath, sizeBytes: 10 }));
}

describe('checkFolderManifest', () => {
  it('accepts a normal folder and adds up its size', () => {
    expect(
      checkFolderManifest(
        [
          { relativePath: 'index.html', sizeBytes: 100 },
          { relativePath: 'Build/game.wasm.br', sizeBytes: 2_000 },
          { relativePath: 'Build/empty.txt', sizeBytes: 0 },
        ],
        LIMITS,
      ),
    ).toEqual({ ok: true, totalBytes: 2_100 });
  });

  it.each([
    ['../outside.js', /climbs out of its folder/u],
    ['a/../../b.js', /climbs out of its folder/u],
    ['C:/game/index.html', /drive letter/u],
    [`${'a/'.repeat(20)}deep.js`, /deep/u],
    [`${'x'.repeat(256)}.js`, /255 bytes/u],
  ])('refuses the path %s', (relativePath, reason) => {
    const result = checkFolderManifest(files('index.html', relativePath), LIMITS);
    expect(result).toMatchObject({ ok: false, problem: 'INVALID', details: { relativePath } });
    expect(result.ok ? '' : result.message).toMatch(reason);
  });

  it('refuses a path that is not in its plain form', () => {
    for (const relativePath of ['./index.html', 'img//a.png', 'img/']) {
      const result = checkFolderManifest(files(relativePath), LIMITS);
      expect(result.ok ? '' : result.message).toMatch(/not a plain file path/u);
    }
  });

  it('refuses two paths that differ only in letter case or Unicode form', () => {
    const result = checkFolderManifest(files('js/Game.js', 'JS/game.js'), LIMITS);
    expect(result).toMatchObject({
      ok: false,
      problem: 'INVALID',
      details: { relativePath: 'JS/game.js' },
    });
    expect(result.ok ? '' : result.message).toMatch(
      /"js\/Game\.js" and "JS\/game\.js" are the same/u,
    );
    expect(checkFolderManifest(files('caf\u00e9.png', 'cafe\u0301.png'), LIMITS).ok).toBe(false);
  });

  it('refuses a path that is both a file and a folder, in either order', () => {
    const fileFirst = checkFolderManifest(files('Data', 'data/level.json'), LIMITS);
    expect(fileFirst).toMatchObject({ ok: false, details: { relativePath: 'Data' } });
    expect(fileFirst.ok ? '' : fileFirst.message).toMatch(/both a file and a folder/u);
    expect(checkFolderManifest(files('Data', 'DATA/level.json'), LIMITS).ok).toBe(false);
    const folderFirst = checkFolderManifest(files('data/level.json', 'DATA'), LIMITS);
    expect(folderFirst.ok ? '' : folderFirst.message).toMatch(/are the same file or folder/u);
    expect(
      checkFolderManifest(files('data/a.json', 'data/b.json', 'data/sub/c.json'), LIMITS).ok,
    ).toBe(true);
  });

  it('refuses more files than the limit', () => {
    const result = checkFolderManifest(files('a.js', 'b.js', 'c.js'), {
      ...LIMITS,
      maxFileCount: 2,
    });
    expect(result).toEqual({
      ok: false,
      problem: 'TOO_LARGE',
      message: 'The folder has 3 files; the limit is 2.',
      details: { maxFileCount: 2 },
    });
    expect(checkFolderManifest(files('a.js', 'b.js'), { ...LIMITS, maxFileCount: 2 }).ok).toBe(
      true,
    );
  });

  it('refuses one file above the single-file limit', () => {
    const limits = { ...LIMITS, maxSingleFileBytes: 1_000 };
    expect(checkFolderManifest([{ relativePath: 'a.data', sizeBytes: 1_000 }], limits).ok).toBe(
      true,
    );
    const result = checkFolderManifest([{ relativePath: 'a.data', sizeBytes: 1_001 }], limits);
    expect(result).toMatchObject({
      ok: false,
      problem: 'TOO_LARGE',
      details: { relativePath: 'a.data', maxBytes: 1_000 },
    });
    expect(result.ok ? '' : result.message).toMatch(/limit for one file/u);
  });

  it('sends files over 64 MiB to a ZIP upload', () => {
    expect(FOLDER_MAX_FILE_BYTES).toBe(64 * MIB);
    const fits = [{ relativePath: 'Build/game.data', sizeBytes: 64 * MIB }];
    expect(checkFolderManifest(fits, LIMITS).ok).toBe(true);
    const result = checkFolderManifest(
      [{ relativePath: 'Build/game.data', sizeBytes: 64 * MIB + 1 }],
      LIMITS,
    );
    expect(result).toMatchObject({
      ok: false,
      problem: 'TOO_LARGE',
      details: { maxBytes: 64 * MIB },
    });
    expect(result.ok ? '' : result.message).toMatch(/Upload the build as a ZIP file/u);
  });

  it('refuses a folder larger than the extracted size limit', () => {
    const limits = { ...LIMITS, maxExtractedBytes: 20 };
    expect(checkFolderManifest(files('a.js', 'b.js'), limits).ok).toBe(true);
    expect(checkFolderManifest(files('a.js', 'b.js', 'c.js'), limits)).toEqual({
      ok: false,
      problem: 'TOO_LARGE',
      message: 'The folder is larger than the upload limit.',
      details: { maxBytes: 20 },
    });
  });
});
