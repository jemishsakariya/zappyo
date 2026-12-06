import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { FIXTURES, fixturePath, type FixtureName } from '@zappyo/test-fixtures';
import { SETTINGS_DEFAULTS } from '@zappyo/validation';
import { afterAll, describe, expect, it } from 'vitest';

import { extractArchive, type ExtractedFile } from './extract.js';
import { checkFiles, programKindOf, type FileCheckOptions } from './file-check.js';

const KNOWN = new Set(['.html', '.js', '.png', '.json']);
const OPTIONS: FileCheckOptions = {
  forbiddenFileExtensions: SETTINGS_DEFAULTS.uploads.forbiddenFileExtensions,
  isKnownFileType: (path) => [...KNOWN].some((extension) => path.endsWith(extension)),
  allowedScriptHosts: [],
};

const scratch = mkdtempSync(join(tmpdir(), 'zappyo-file-check-'));
afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

let made = 0;
async function extracted(name: FixtureName): Promise<{ folder: string; files: ExtractedFile[] }> {
  made += 1;
  const folder = mkdtempSync(join(scratch, `${String(made)}-`));
  const result = await extractArchive(fixturePath(name), folder, SETTINGS_DEFAULTS.uploads);
  if (!result.ok) {
    throw new Error(`${name} did not extract: ${result.message}`);
  }
  return { folder, files: result.files };
}

/** A folder holding the given files, as extraction would leave it. */
async function folderWith(
  files: Record<string, string | Buffer>,
): Promise<{ folder: string; files: ExtractedFile[] }> {
  made += 1;
  const folder = mkdtempSync(join(scratch, `${String(made)}-`));
  for (const [path, data] of Object.entries(files)) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), data);
  }
  return {
    folder,
    files: Object.entries(files).map(([path, data]) => ({
      path,
      sizeBytes: Buffer.byteLength(data),
    })),
  };
}

describe('checkFiles with the fixtures', () => {
  it('passes the minimal game with nothing to report', async () => {
    const { folder, files } = await extracted('html5-minimal.zip');
    expect(await checkFiles(folder, files, OPTIONS)).toEqual({
      forbiddenFiles: [],
      unknownFileTypes: [],
      findings: [],
      rejection: null,
    });
  });

  it.each<[FixtureName, string, RegExp]>([
    [
      'evil-php-inside.zip',
      'api/shell.php',
      /"api\/shell\.php" is a server-side script or program \(\.php\)/,
    ],
    ['evil-exe-renamed.zip', 'img/sprite.png', /"img\/sprite\.png" is a Windows program/],
  ])('rejects %s', async (name, path, reason) => {
    const { folder, files } = await extracted(name);
    const result = await checkFiles(folder, files, OPTIONS);
    expect(FIXTURES[name].expected).toEqual({
      status: 'REJECTED',
      code: 'UNSAFE_FILE_TYPE',
      stage: 'FILE_CHECK',
    });
    expect(result.forbiddenFiles).toEqual([path]);
    expect(result.rejection?.code).toBe('UNSAFE_FILE_TYPE');
    expect(result.rejection?.message).toMatch(reason);
  });
});

describe('checkFiles rules', () => {
  it('matches forbidden extensions in any case, from the setting', async () => {
    const { folder, files } = await folderWith({
      'index.html': '<p>x</p>',
      'tools/RUN.BAT': 'echo',
    });
    expect((await checkFiles(folder, files, OPTIONS)).rejection?.code).toBe('UNSAFE_FILE_TYPE');
    expect(
      (await checkFiles(folder, files, { ...OPTIONS, forbiddenFileExtensions: ['.php'] }))
        .rejection,
    ).toBeNull();
  });

  it('names one forbidden file without counting others when it is alone', async () => {
    const one = await folderWith({ 'a.php': '<?php' });
    expect((await checkFiles(one.folder, one.files, OPTIONS)).rejection?.message).not.toMatch(
      /more/,
    );
    const two = await folderWith({ 'a.php': '<?php', 'b.py': 'print()' });
    expect((await checkFiles(two.folder, two.files, OPTIONS)).rejection?.message).toMatch(
      /\(and 1 more\)/,
    );
  });

  it('counts the other forbidden files in the message', async () => {
    const { folder, files } = await folderWith({
      'a.php': '<?php',
      'b.py': 'print()',
      'c.sh': 'ls',
    });
    const result = await checkFiles(folder, files, OPTIONS);
    expect(result.rejection?.message).toMatch(/\(and 2 more\)/);
    expect(result.forbiddenFiles).toEqual(['a.php', 'b.py', 'c.sh']);
  });

  it('lists unknown file types without refusing them', async () => {
    const { folder, files } = await folderWith({
      'index.html': '<p>x</p>',
      'level.custom': 'data',
    });
    const result = await checkFiles(folder, files, OPTIONS);
    expect(result.unknownFileTypes).toEqual(['level.custom']);
    expect(result.rejection).toBeNull();
  });

  it('lists advisory findings without refusing the build', async () => {
    const { folder, files } = await folderWith({ 'js/save.js': 'document.cookie = "level=3";' });
    const result = await checkFiles(folder, files, OPTIONS);
    expect(result.findings).toMatchObject([{ rule: 'cookie-access', path: 'js/save.js' }]);
    expect(result.rejection).toBeNull();
  });

  it('rejects a build with an always-block finding', async () => {
    const { folder, files } = await folderWith({
      'js/m.js': 'new CoinHive.Anonymous("key").start();',
    });
    const result = await checkFiles(folder, files, OPTIONS);
    expect(result.rejection).toEqual({
      code: 'MALWARE_DETECTED',
      message: '"js/m.js": Contains known in-browser crypto-mining code.',
    });
  });

  it('searches pre-compressed scripts after decompressing them', async () => {
    const { folder, files } = await folderWith({
      'Build/game.framework.js.gz': gzipSync('var m = "coinhive";'),
      'Build/broken.js.br': 'not brotli at all',
    });
    const result = await checkFiles(folder, files, OPTIONS);
    expect(result.findings).toMatchObject([
      { rule: 'crypto-miner', path: 'Build/game.framework.js.gz' },
    ]);
  });

  it('allows script hosts from the game network allowlist', async () => {
    const page = '<script src="https://Lib.Example/x.js"></script>';
    const { folder, files } = await folderWith({ 'index.html': page });
    expect((await checkFiles(folder, files, OPTIONS)).findings).toHaveLength(1);
    expect(
      (await checkFiles(folder, files, { ...OPTIONS, allowedScriptHosts: ['LIB.example'] }))
        .findings,
    ).toEqual([]);
  });

  it('caps each list at 500 entries but still refuses', async () => {
    const many = Object.fromEntries(
      Array.from({ length: 501 }, (_, index) => [`x/${String(index)}.php`, '']),
    );
    const { folder, files } = await folderWith(many);
    const result = await checkFiles(folder, files, OPTIONS);
    expect(result.forbiddenFiles).toHaveLength(500);
    expect(result.rejection?.message).toMatch(/and 500 more/);
  });
});

describe('programKindOf', () => {
  const header = (bytes: number[]): Buffer => Buffer.concat([Buffer.from(bytes), Buffer.alloc(64)]);

  it('knows Linux and macOS programs by their first bytes', () => {
    expect(programKindOf(header([0x7f, 0x45, 0x4c, 0x46]))).toBe('a Linux program');
    expect(programKindOf(header([0xcf, 0xfa, 0xed, 0xfe]))).toBe('a macOS program');
    expect(programKindOf(header([0xca, 0xfe, 0xba, 0xbe]))).toBe('a macOS program');
  });

  it('does not take text that starts with "MZ" for a Windows program', () => {
    expect(
      programKindOf(Buffer.from(`MZ is the start of this note.${' '.repeat(100)}`)),
    ).toBeUndefined();
    expect(programKindOf(Buffer.from('MZ'))).toBeUndefined();
    const dosOnly = Buffer.alloc(128);
    dosOnly.write('MZ', 0, 'latin1');
    dosOnly.writeUInt32LE(0x40, 0x3c);
    dosOnly.write('NE', 0x40, 'latin1');
    expect(programKindOf(dosOnly)).toBeUndefined();
  });
});
