import { lstatSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

import {
  createZip,
  FIXTURES,
  fixtureBytes,
  fixturePath,
  minimalGameFiles,
  type FixtureName,
} from '@zappyo/test-fixtures';
import { SETTINGS_DEFAULTS } from '@zappyo/validation';
import { afterAll, describe, expect, it } from 'vitest';

import { extractArchive, nestedRootOf } from './extract.js';

const LIMITS = SETTINGS_DEFAULTS.uploads;
const scratch = mkdtempSync(join(tmpdir(), 'zappyo-extract-'));
afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

let made = 0;
function emptyFolder(): string {
  made += 1;
  return mkdtempSync(join(scratch, `build-${String(made)}-`));
}

function archiveOf(bytes: Buffer): string {
  made += 1;
  const path = join(scratch, `archive-${String(made)}.zip`);
  writeFileSync(path, bytes);
  return path;
}

/** Every file and link under `folder`, as paths relative to it. */
function listFiles(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((item) => !item.isDirectory())
    .map((item) => relative(folder, join(item.parentPath, item.name)).split('\\').join('/'))
    .sort();
}

const MINIMAL_PATHS = minimalGameFiles()
  .map((file) => file.path)
  .sort();

describe('extractArchive', () => {
  it('writes every file with its real content, size and non-executable permissions', async () => {
    const folder = emptyFolder();
    const result = await extractArchive(fixturePath('html5-minimal.zip'), folder, LIMITS);

    expect(result).toMatchObject({ ok: true, strippedRoot: null, skipped: [] });
    expect(listFiles(folder)).toEqual(MINIMAL_PATHS);
    for (const file of minimalGameFiles()) {
      const target = join(folder, file.path);
      expect(readFileSync(target)).toEqual(Buffer.from(file.data));
      expect(lstatSync(target).mode & 0o111).toBe(0);
    }
    if (result.ok) {
      expect(result.files.map((file) => file.path).sort()).toEqual(MINIMAL_PATHS);
      expect(result.totalBytes).toBe(
        minimalGameFiles().reduce((total, file) => total + Buffer.byteLength(file.data), 0),
      );
    }
  });

  it('removes a single nested root folder from every path', async () => {
    const folder = emptyFolder();
    const result = await extractArchive(fixturePath('html5-nested-root.zip'), folder, LIMITS);

    expect(result).toMatchObject({ ok: true, strippedRoot: 'racing-game' });
    expect(listFiles(folder)).toEqual(MINIMAL_PATHS);
  });

  it('skips operating-system leftovers and reports them', async () => {
    const folder = emptyFolder();
    const result = await extractArchive(fixturePath('html5-with-os-leftovers.zip'), folder, LIMITS);

    expect(result).toMatchObject({ ok: true });
    expect(listFiles(folder)).toEqual(MINIMAL_PATHS);
    if (result.ok) {
      expect(result.skipped.length).toBeGreaterThan(0);
      expect(result.skipped.some((path) => path.startsWith('__MACOSX/'))).toBe(true);
      expect(result.skipped.some((path) => path.endsWith('.DS_Store'))).toBe(true);
    }
  });

  it('stops evil-lying-sizes.zip at the size its directory declares', async () => {
    const name: FixtureName = 'evil-lying-sizes.zip';
    const folder = emptyFolder();
    const result = await extractArchive(fixturePath(name), folder, LIMITS);

    expect(FIXTURES[name].expected).toMatchObject({ code: 'ZIP_BOMB_SUSPECTED', stage: 'EXTRACT' });
    expect(result).toMatchObject({ ok: false, code: 'ZIP_BOMB_SUSPECTED' });
    expect(result).toHaveProperty(
      'message',
      expect.stringMatching(/"data\/level\.bin" holds more data/),
    );
    const written = join(folder, 'data', 'level.bin');
    expect(lstatSync(written).size).toBeLessThanOrEqual(1024);
  });

  it('stops when the real total passes the extracted-size limit', async () => {
    const archive = archiveOf(
      createZip([
        ...minimalGameFiles(),
        { path: 'data/big.bin', data: Buffer.alloc(2 * 1024 * 1024) },
      ]),
    );
    const result = await extractArchive(archive, emptyFolder(), { maxExtractedBytes: 1024 * 1024 });
    expect(result).toMatchObject({ ok: false, code: 'ARCHIVE_TOO_LARGE' });
  });

  it('refuses damaged compressed data', async () => {
    const bytes = createZip([{ path: 'index.html', data: 'x'.repeat(5_000) }]);
    // The deflated data starts after the 30-byte local header and the 10-byte name.
    bytes.fill(0xff, 40, 50);
    const result = await extractArchive(archiveOf(bytes), emptyFolder(), LIMITS);
    expect(result).toMatchObject({ ok: false, code: 'INVALID_ARCHIVE' });
  });

  it('refuses a file whose content does not match its checksum', async () => {
    const bytes = createZip([{ path: 'index.html', data: 'hello, world', method: 'store' }]);
    bytes[40] = 'j'.charCodeAt(0);
    const result = await extractArchive(archiveOf(bytes), emptyFolder(), LIMITS);
    expect(result).toMatchObject({ ok: false, code: 'INVALID_ARCHIVE' });
    expect(result).toHaveProperty('message', expect.stringMatching(/"index\.html" is damaged/));
  });

  it('refuses a file shorter than the archive declares', async () => {
    const bytes = createZip([{ path: 'index.html', data: 'hello', declaredUncompressedSize: 100 }]);
    const result = await extractArchive(archiveOf(bytes), emptyFolder(), LIMITS);
    expect(result).toMatchObject({ ok: false, code: 'INVALID_ARCHIVE' });
    expect(result).toHaveProperty('message', expect.stringMatching(/"index\.html" is damaged/));
  });

  it('refuses a password-protected archive', async () => {
    const result = await extractArchive(fixturePath('encrypted.zip'), emptyFolder(), LIMITS);
    expect(result).toMatchObject({ ok: false, code: 'INVALID_ARCHIVE' });
    expect(result).toHaveProperty('message', expect.stringMatching(/password-protected/));
  });

  it('refuses an archive that is not a ZIP', async () => {
    const result = await extractArchive(fixturePath('not-a-zip.zip'), emptyFolder(), LIMITS);
    expect(result).toMatchObject({ ok: false, code: 'INVALID_ARCHIVE' });
  });

  it('stops at the next file once the build is cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      extractArchive(fixturePath('html5-minimal.zip'), emptyFolder(), LIMITS, {
        signal: controller.signal,
      }),
    ).rejects.toThrow(/abort/i);
  });
});

describe('extractArchive never writes outside its folder, even without the archive check', () => {
  it.each<FixtureName>([
    'evil-path-traversal.zip',
    'evil-absolute-path.zip',
    'evil-drive-letter.zip',
    'evil-backslash-path.zip',
  ])('refuses %s before writing anything', async (name) => {
    const parent = emptyFolder();
    const result = await extractArchive(
      fixturePath(name),
      mkdtempSync(join(parent, 'build-')),
      LIMITS,
    );

    expect(result).toMatchObject({ ok: false, code: 'UNSAFE_PATH' });
    expect(listFiles(parent)).toEqual([]);
  });

  it('writes a symlink entry as a plain file, never as a link', async () => {
    const folder = emptyFolder();
    await extractArchive(fixturePath('evil-symlink.zip'), folder, LIMITS);
    for (const path of listFiles(folder)) {
      expect(lstatSync(join(folder, path)).isFile()).toBe(true);
    }
  });

  it('refuses a path that is in the archive twice instead of overwriting it', async () => {
    const result = await extractArchive(
      fixturePath('evil-duplicate-paths.zip'),
      emptyFolder(),
      LIMITS,
    );
    expect(result).toMatchObject({ ok: false, code: 'UNSAFE_PATH' });
    expect(result).toHaveProperty(
      'message',
      expect.stringMatching(/"js\/game\.js" is in the archive twice/),
    );
  });

  it('keeps the bytes of the second copy out of the first', async () => {
    const folder = emptyFolder();
    await extractArchive(fixturePath('evil-duplicate-paths.zip'), folder, LIMITS);
    const original = minimalGameFiles().find((file) => file.path === 'js/game.js');
    expect(readFileSync(join(folder, 'js', 'game.js'), 'utf8')).toBe(original?.data);
  });
});

describe('nestedRootOf', () => {
  it('finds the one folder that holds every file', () => {
    expect(nestedRootOf(['racing/index.html', 'racing/js/game.js'])).toBe('racing');
  });

  it.each([
    [['index.html', 'js/game.js']],
    [['a/index.html', 'b/game.js']],
    [['racing/index.html', 'racing.txt']],
    [[]],
  ])('finds none in %j', (paths) => {
    expect(nestedRootOf(paths)).toBeNull();
  });
});

it('keeps fixtureBytes and fixturePath in step (a sanity check of the test setup)', () => {
  expect(readFileSync(fixturePath('html5-minimal.zip'))).toEqual(fixtureBytes('html5-minimal.zip'));
});
