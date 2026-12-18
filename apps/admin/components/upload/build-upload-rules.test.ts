import type { UploadLimits } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  FOLDER_MAX_FILE_BYTES,
  folderOf,
  folderRefusal,
  isOsLeftover,
  rulesText,
  zipRefusal,
} from './build-upload-rules';

const MB = 1024 * 1024;

const LIMITS: UploadLimits = {
  maxArchiveBytes: 500 * MB,
  maxExtractedBytes: 1024 * MB,
  maxFileCount: 5000,
  maxSingleFileBytes: 200 * MB,
  maxMediaBytes: 10 * MB,
};

/** A file that says it is `size` bytes without holding them. */
function sizedFile(name: string, size: number): File {
  const file = new File(['x'], name);
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

function folderFile(relativePath: string, size = 1): { relativePath: string; file: File } {
  return { relativePath, file: sizedFile(relativePath.split('/').at(-1) ?? '', size) };
}

describe('isOsLeftover', () => {
  it.each([
    'game/.DS_Store',
    'game/assets/.ds_store',
    'game/Thumbs.db',
    'game/desktop.ini',
    'game/._index.html',
    'game/__MACOSX/index.html',
    'game/sub/__macosx/a/b.js',
  ])('leaves out %s', (path) => {
    expect(isOsLeftover(path)).toBe(true);
  });

  it.each([
    'game/index.html',
    'game/thumbs.dbx',
    'game/x._a',
    'game/MACOSX/a.js',
    'game/.nojekyll',
    'game/.well-known/a.json',
  ])('keeps %s', (path) => {
    expect(isOsLeftover(path)).toBe(false);
  });
});

describe('folderOf', () => {
  it('names the folder from the first path and leaves out the leftovers', () => {
    const chosen = [
      folderFile('my-game/.DS_Store'),
      folderFile('my-game/index.html'),
      folderFile('my-game/js/game.js'),
      folderFile('my-game/Thumbs.db'),
    ];
    const folder = folderOf(chosen);
    expect(folder.folderName).toBe('my-game');
    expect(folder.files.map(({ relativePath }) => relativePath)).toEqual([
      'my-game/index.html',
      'my-game/js/game.js',
    ]);
    expect(folder.files[0]?.file).toBe(chosen[1]?.file);
    expect(folderOf([])).toEqual({ folderName: '', files: [] });
  });
});

describe('zipRefusal', () => {
  it('accepts a ZIP file within the limit, whatever the case of its extension', () => {
    expect(zipRefusal(sizedFile('game.zip', 500 * MB), LIMITS)).toBeNull();
    expect(zipRefusal(sizedFile('GAME.ZIP', 1), LIMITS)).toBeNull();
  });

  it('refuses another kind of file, an empty file and one over the limit', () => {
    expect(zipRefusal(sizedFile('game.rar', 1), LIMITS)).toEqual({
      message: "“game.rar” is not a ZIP file. Choose a .zip file, or choose the game's folder.",
      overLimit: false,
    });
    expect(zipRefusal(sizedFile('game.zip.txt', 1), LIMITS)?.message).toMatch(/is not a ZIP file/);
    expect(zipRefusal(sizedFile('game.zip', 0), LIMITS)).toEqual({
      message: '“game.zip” is empty.',
      overLimit: false,
    });
    expect(zipRefusal(sizedFile('game.zip', 500 * MB + 1), LIMITS)).toEqual({
      message: '“game.zip” is 500 MB. The largest ZIP file allowed is 500 MB.',
      overLimit: true,
    });
  });
});

describe('folderRefusal', () => {
  it('accepts a folder within every limit', () => {
    expect(folderRefusal([folderFile('g/index.html', FOLDER_MAX_FILE_BYTES)], LIMITS)).toBeNull();
  });

  it('refuses an empty folder', () => {
    expect(folderRefusal([], LIMITS)).toEqual({
      message: 'The folder is empty.',
      overLimit: false,
    });
  });

  it('refuses too many files', () => {
    const files = Array.from({ length: 3 }, (_, index) => folderFile(`g/${String(index)}.js`));
    expect(folderRefusal(files, { ...LIMITS, maxFileCount: 2 })).toEqual({
      message: 'The folder has 3 files. The most allowed is 2.',
      overLimit: true,
    });
    expect(folderRefusal(files.slice(0, 2), { ...LIMITS, maxFileCount: 2 })).toBeNull();
  });

  it('suggests a ZIP for a file too big to go in one piece, a size no setting changes', () => {
    expect(folderRefusal([folderFile('g/video.mp4', FOLDER_MAX_FILE_BYTES + 1)], LIMITS)).toEqual({
      message:
        '“g/video.mp4” is 64 MB. One file of a folder can be at most 64 MB: upload the game as a ZIP file instead.',
      overLimit: false,
    });
  });

  it('refuses a file over the single-file limit', () => {
    const limits = { ...LIMITS, maxSingleFileBytes: 10 * MB };
    expect(folderRefusal([folderFile('g/big.bin', 10 * MB + 1)], limits)).toEqual({
      message: '“g/big.bin” is 10 MB. The largest file allowed is 10 MB.',
      overLimit: true,
    });
    expect(folderRefusal([folderFile('g/big.bin', 10 * MB)], limits)).toBeNull();
  });

  it('refuses a folder holding more than a game may', () => {
    const limits = { ...LIMITS, maxExtractedBytes: 100 * MB };
    const files = [folderFile('g/a.bin', 60 * MB), folderFile('g/b.bin', 41 * MB)];
    expect(folderRefusal(files, limits)).toEqual({
      message: 'The folder holds 101 MB. The most a game can hold is 100 MB.',
      overLimit: true,
    });
    expect(
      folderRefusal([folderFile('g/a.bin', 60 * MB), folderFile('g/b.bin', 40 * MB)], limits),
    ).toBeNull();
  });
});

describe('rulesText', () => {
  it('names every limit, with the smaller of the two file limits', () => {
    expect(rulesText(LIMITS)).toBe(
      "A .zip file up to 500 MB, or the game's folder: up to 5,000 files and 1 GB in all, each file at most 64 MB.",
    );
    expect(rulesText({ ...LIMITS, maxSingleFileBytes: 20 * MB })).toMatch(
      /each file at most 20 MB\.$/,
    );
  });
});
