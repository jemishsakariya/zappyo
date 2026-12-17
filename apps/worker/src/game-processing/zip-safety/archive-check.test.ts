import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  createZip,
  FIXTURES,
  fixtureBytes,
  fixturePath,
  minimalGameFiles,
  type FixtureName,
  type ZipEntry,
} from '@zappyo/test-fixtures';
import { SETTINGS_DEFAULTS } from '@zappyo/validation';
import { afterAll, describe, expect, it } from 'vitest';

import { checkArchive, RATIO_CHECK_MIN_BYTES, type ArchiveLimits } from './archive-check.js';

const LIMITS: ArchiveLimits = SETTINGS_DEFAULTS.uploads;
const MIB = 1024 * 1024;

const scratch = mkdtempSync(join(tmpdir(), 'zappyo-zip-safety-'));
afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

let written = 0;
/** Writes a made-up archive for one test and returns its path. */
function archiveOf(bytes: Buffer): string {
  written += 1;
  const path = join(scratch, `${String(written)}.zip`);
  writeFileSync(path, bytes);
  return path;
}

function gameWith(...extra: ZipEntry[]): string {
  return archiveOf(createZip([...minimalGameFiles(), ...extra]));
}

/** What the fixture catalogue says the archive check must answer. */
function expectedCodeOf(name: FixtureName): string {
  const { expected } = FIXTURES[name];
  if (expected.status === 'READY') {
    throw new Error(`${name} is a good build.`);
  }
  return expected.code;
}

describe('checkArchive with the fixtures', () => {
  it.each<FixtureName>([
    'html5-minimal.zip',
    'html5-nested-root.zip',
    'html5-no-index.zip',
    'html5-with-os-leftovers.zip',
    'raw-unity-project.zip',
  ])('lets %s through (later stages judge it)', async (name) => {
    expect(await checkArchive(fixturePath(name), LIMITS)).toMatchObject({ ok: true });
  });

  it('counts the files and their declared size', async () => {
    const files = minimalGameFiles();
    const declared = files.reduce((total, file) => total + Buffer.byteLength(file.data), 0);
    expect(await checkArchive(fixturePath('html5-minimal.zip'), LIMITS)).toEqual({
      ok: true,
      fileCount: files.length,
      declaredBytes: declared,
    });
  });

  it.each<[FixtureName, RegExp]>([
    ['evil-path-traversal.zip', /"\.\.\/\.\.\/etc\/passwd" climbs out of its folder/],
    ['evil-absolute-path.zip', /"\/tmp\/zappyo-evil\.txt" is absolute/],
    ['evil-drive-letter.zip', /"C:\/zappyo-evil\.txt" starts with a drive letter/],
    ['evil-backslash-path.zip', /"js\\\\extra\.js" uses a backslash/],
    ['evil-symlink.zip', /"img\/passwd" is a symbolic link/],
    ['evil-duplicate-paths.zip', /"js\/game\.js" is in the archive twice/],
    ['evil-duplicate-paths-case.zip', /"JS\/Game\.js" is in the archive twice/],
    ['evil-zip-bomb.zip', /"data\/level\.bin" would grow more than 100 times/],
    ['evil-too-many-files.zip', /20001 entries; the limit is 20000/],
    ['evil-nested-zip-only.zip', /only other archives \("game\.zip"\)/],
    ['encrypted.zip', /password-protected/],
    ['broken-truncated.zip', /not a ZIP archive we can read/],
    ['not-a-zip.zip', /not a ZIP archive we can read/],
    ['evil-deep-nesting.zip', /more than 20 folders/],
    ['evil-huge-file-name.zip', /longer than/],
    ['polyglot-image-zip.zip', /other data in front of the ZIP archive/],
    ['polyglot-html-zip.zip', /other data in front of the ZIP archive/],
  ])('refuses %s with its own code and reason', async (name, reason) => {
    const result = await checkArchive(fixturePath(name), LIMITS);
    expect(result).toMatchObject({ ok: false, code: expectedCodeOf(name) });
    expect(result).toHaveProperty('message', expect.stringMatching(reason));
  });

  it('cuts a 60,000-byte name to 200 characters in its message', async () => {
    const result = await checkArchive(fixturePath('evil-huge-file-name.zip'), LIMITS);

    expect(result).toHaveProperty('message', expect.stringMatching(/^.{1,400}$/s));
  });

  it('leaves evil-lying-sizes.zip to extraction: its directory looks safe', async () => {
    expect(await checkArchive(fixturePath('evil-lying-sizes.zip'), LIMITS)).toMatchObject({
      ok: true,
    });
  });

  it('reads the limits from the settings, not from constants', async () => {
    const result = await checkArchive(fixturePath('html5-minimal.zip'), {
      ...LIMITS,
      maxFileCount: 2,
    });
    expect(result).toMatchObject({ ok: false, code: 'TOO_MANY_FILES' });
  });
});

describe('checkArchive size and ratio rules', () => {
  const big = (path: string, bytes: number): ZipEntry => ({
    path,
    data: Buffer.alloc(bytes, 1),
    method: 'store',
  });

  it('refuses a single file over the single-file limit', async () => {
    const result = await checkArchive(gameWith(big('data/big.bin', 2 * MIB)), {
      ...LIMITS,
      maxSingleFileBytes: MIB,
    });
    expect(result).toMatchObject({ ok: false, code: 'ARCHIVE_TOO_LARGE' });
    expect(result).toHaveProperty('message', expect.stringMatching(/"data\/big\.bin" is 2 MB/));
  });

  it('refuses files that add up to more than the extracted-size limit', async () => {
    const result = await checkArchive(gameWith(big('data/a.bin', MIB), big('data/b.bin', MIB)), {
      ...LIMITS,
      maxExtractedBytes: MIB + MIB / 2,
      maxSingleFileBytes: MIB,
    });
    expect(result).toMatchObject({ ok: false, code: 'ARCHIVE_TOO_LARGE' });
    expect(result).toHaveProperty('message', expect.stringMatching(/add up to more than 2 MB/));
  });

  it('accepts files exactly at the limits', async () => {
    const result = await checkArchive(gameWith(big('data/a.bin', MIB)), {
      ...LIMITS,
      maxSingleFileBytes: MIB,
    });
    expect(result).toMatchObject({ ok: true });
  });

  it('ignores the ratio of small files, which compress well honestly', async () => {
    const zeros = { path: 'maps/empty.json', data: Buffer.alloc(RATIO_CHECK_MIN_BYTES / 2) };
    expect(await checkArchive(gameWith(zeros), LIMITS)).toMatchObject({ ok: true });
  });

  it('refuses a whole archive whose ratio is too high, even when each file is small', async () => {
    const files = Array.from({ length: 8 }, (_, index) => ({
      path: `maps/${String(index)}.json`,
      data: Buffer.alloc(RATIO_CHECK_MIN_BYTES / 2),
    }));
    const result = await checkArchive(gameWith(...files), LIMITS);
    expect(result).toMatchObject({ ok: false, code: 'ZIP_BOMB_SUSPECTED' });
    expect(result).toHaveProperty('message', expect.stringMatching(/^The archive would grow/));
  });

  it('takes the ratio limit from the setting', async () => {
    // A quarter random bytes, three quarters zeros: it shrinks to about a quarter of its size.
    const data = Buffer.concat([randomBytes(MIB / 2), Buffer.alloc(MIB + MIB / 2)]);
    const archive = gameWith({ path: 'data/level.bin', data });
    expect(await checkArchive(archive, LIMITS)).toMatchObject({ ok: true });
    expect(await checkArchive(archive, { ...LIMITS, maxCompressionRatio: 3 })).toMatchObject({
      ok: false,
      code: 'ZIP_BOMB_SUSPECTED',
    });
  });
});

describe('checkArchive path rules beyond the fixtures', () => {
  it.each<[string, ZipEntry, RegExp]>([
    ['a control character', { path: 'img/a\u0007.png', data: 'x' }, /control character/],
    ['a NUL byte', { path: 'img/a\u0000.png', data: 'x' }, /control character/],
    ['too deep a path', { path: `${'d/'.repeat(20)}x.js`, data: 'x' }, /more than 20 folders/],
    ['too long a name', { path: `img/${'n'.repeat(256)}.png`, data: 'x' }, /longer than 255/],
    [
      'too long a path',
      { path: `${`${'n'.repeat(200)}/`.repeat(6)}x.js`, data: 'x' },
      /longer than 1024 bytes/,
    ],
    ['a file used as a folder', { path: 'index.html/x.js', data: 'x' }, /"index\.html" is both/],
    ['a folder used as a file', { path: 'JS', data: 'x' }, /"JS" is both a file and a folder/],
    ['a device file', { path: 'dev/null', data: '', unixMode: 0o020666 }, /device, pipe or socket/],
  ])('refuses %s', async (_, entry, reason) => {
    const result = await checkArchive(gameWith(entry), LIMITS);
    expect(result).toMatchObject({ ok: false, code: 'UNSAFE_PATH' });
    expect(result).toHaveProperty('message', expect.stringMatching(reason));
  });

  it.each<[string, ZipEntry[]]>([
    [
      'an empty folder, then a file',
      [
        { path: 'saves/', data: '' },
        { path: 'Saves', data: 'x' },
      ],
    ],
    [
      'a file, then an empty folder',
      [
        { path: 'notes', data: 'x' },
        { path: 'NOTES/', data: '' },
      ],
    ],
    [
      'a file, then a folder inside it',
      [
        { path: 'notes', data: 'x' },
        { path: 'notes/old/', data: '' },
      ],
    ],
  ])('refuses the same name as %s', async (_, entries) => {
    const result = await checkArchive(gameWith(...entries), LIMITS);
    expect(result).toMatchObject({ ok: false, code: 'UNSAFE_PATH' });
    expect(result).toHaveProperty('message', expect.stringMatching(/is both a file and a folder/));
  });

  it('refuses names that are not UTF-8', async () => {
    const bytes = createZip([...minimalGameFiles(), { path: 'img/NAME.png', data: 'x' }]);
    // Puts a byte that can never start a UTF-8 character into both copies of the name.
    let at = bytes.indexOf('NAME');
    while (at >= 0) {
      bytes[at] = 0xff;
      at = bytes.indexOf('NAME', at + 1);
    }
    const result = await checkArchive(archiveOf(bytes), LIMITS);
    expect(result).toMatchObject({ ok: false, code: 'UNSAFE_PATH' });
    expect(result).toHaveProperty('message', expect.stringMatching(/not valid UTF-8/));
  });

  it('accepts `./` prefixes, folder entries and a folder listed twice', async () => {
    const result = await checkArchive(
      gameWith(
        { path: './', data: '' },
        { path: 'img/', data: '' },
        { path: 'img/', data: '' },
        { path: './img/title.png', data: 'x' },
      ),
      LIMITS,
    );
    expect(result).toMatchObject({ ok: true });
  });

  it('takes an entry with the folder mode as a folder, even without a trailing slash', async () => {
    const result = await checkArchive(
      gameWith(
        { path: 'assets', data: '', unixMode: 0o040755 },
        { path: 'assets/x.js', data: 'x' },
      ),
      LIMITS,
    );
    expect(result).toMatchObject({ ok: true });
  });

  it('refuses an archive with no files, or with only OS leftovers', async () => {
    const empty = await checkArchive(archiveOf(createZip([{ path: 'game/', data: '' }])), LIMITS);
    expect(empty).toMatchObject({ ok: false, code: 'INVALID_ARCHIVE' });
    const leftovers = await checkArchive(
      archiveOf(createZip([{ path: '__MACOSX/._index.html', data: 'x' }])),
      LIMITS,
    );
    expect(leftovers).toMatchObject({ ok: false, code: 'INVALID_ARCHIVE' });
  });

  it('accepts archives next to the game files (they are not extracted)', async () => {
    expect(
      await checkArchive(gameWith({ path: 'extra/levels.zip', data: 'x' }), LIMITS),
    ).toMatchObject({ ok: true });
  });
});

describe('checkArchive damaged archives', () => {
  it('refuses an archive split over several disks', async () => {
    const bytes = fixtureBytes('html5-minimal.zip');
    const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    bytes.writeUInt16LE(1, end + 4);
    const result = await checkArchive(archiveOf(bytes), LIMITS);
    expect(result).toMatchObject({ ok: false, code: 'INVALID_ARCHIVE' });
    expect(result).toHaveProperty('message', expect.stringMatching(/split over several parts/));
  });

  it('refuses a compression method we cannot read', async () => {
    const bytes = createZip([
      ...minimalGameFiles(),
      { path: 'data/x.bin', data: 'x', method: 'store' },
    ]);
    const central = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    bytes.writeUInt16LE(14, central + 10); // LZMA
    const result = await checkArchive(archiveOf(bytes), LIMITS);
    expect(result).toMatchObject({ ok: false, code: 'INVALID_ARCHIVE' });
    expect(result).toHaveProperty(
      'message',
      expect.stringMatching(/"data\/x\.bin" uses a compression method/),
    );
  });

  it('refuses strong encryption, which the reader stops at while listing the files', async () => {
    const bytes = createZip([...minimalGameFiles(), { path: 'data/x.bin', data: 'x' }]);
    const central = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    bytes.writeUInt16LE(bytes.readUInt16LE(central + 8) | 0x41, central + 8); // encrypted + strong
    const result = await checkArchive(archiveOf(bytes), LIMITS);
    expect(result).toMatchObject({ ok: false, code: 'INVALID_ARCHIVE' });
    expect(result).toHaveProperty('message', expect.stringMatching(/password-protected/));
  });

  it('refuses a missing file', async () => {
    const result = await checkArchive(join(scratch, 'missing.zip'), LIMITS);
    expect(result).toMatchObject({ ok: false, code: 'INVALID_ARCHIVE' });
  });
});
