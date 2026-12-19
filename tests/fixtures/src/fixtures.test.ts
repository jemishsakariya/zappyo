/**
 * P2-PL-02 self-check: each fixture really has the property it exists to test, so a pipeline test that
 * passes against it proves the pipeline, not a broken fixture.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { brotliDecompressSync, crc32, gunzipSync, inflateRawSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { FIXTURE_NAMES, FIXTURES, type FixtureName } from './catalogue.js';
import { EICAR_SHA256, eicarTestFile } from './content.js';
import { fixtureBytes, fixturePath, GENERATED_FOLDER } from './generate.js';
import { gameHeaderSamples } from './header-samples.js';
import { readZipDirectory, readZipEntry, type ZipDirectoryEntry } from './read-zip.js';

const SYMLINK_TYPE = 0o120000;
const FILE_TYPE_BITS = 0o170000;
const ENCRYPTED_FLAG = 1;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** `PK\x03\x04`: a plain ZIP starts with its first entry's local header. */
const LOCAL_FILE_HEADER = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

function directoryOf(name: FixtureName): ZipDirectoryEntry[] {
  const entries = readZipDirectory(fixtureBytes(name));
  if (entries === undefined) {
    throw new Error(`${name} has no ZIP directory.`);
  }
  return entries;
}

function entryOf(name: FixtureName, path: string): ZipDirectoryEntry {
  const entry = directoryOf(name).find((candidate) => candidate.path === path);
  if (entry === undefined) {
    throw new Error(`${name} has no entry ${path}.`);
  }
  return entry;
}

function contentOf(name: FixtureName, path: string): Buffer {
  return readZipEntry(fixtureBytes(name), entryOf(name, path));
}

function pathsOf(name: FixtureName): string[] {
  return directoryOf(name).map((entry) => entry.path);
}

describe('the catalogue', () => {
  it('lists every fixture of kyp/backend/testing.md that can be generated', () => {
    expect(FIXTURE_NAMES).toEqual(
      expect.arrayContaining([
        'html5-minimal.zip',
        'html5-nested-root.zip',
        'html5-no-index.zip',
        'game-header-samples.zip',
        'example-canvas-sdk.zip',
        'example-canvas-plain.zip',
        'example-phaser-sdk.zip',
        'example-phaser-plain.zip',
        'sample-threejs-cubes.zip',
        'sample-playcanvas-orbs.zip',
        'sample-threaded-worker.zip',
        'folder-upload',
        'evil-path-traversal.zip',
        'evil-absolute-path.zip',
        'evil-backslash-path.zip',
        'evil-symlink.zip',
        'evil-zip-bomb.zip',
        'evil-lying-sizes.zip',
        'evil-too-many-files.zip',
        'evil-duplicate-paths.zip',
        'evil-php-inside.zip',
        'evil-exe-renamed.zip',
        'evil-eicar.zip',
        'evil-nested-zip-only.zip',
        'evil-deep-nesting.zip',
        'evil-huge-file-name.zip',
        'polyglot-image-zip.zip',
        'polyglot-html-zip.zip',
        'broken-truncated.zip',
        'not-a-zip.zip',
        'encrypted.zip',
        'raw-unity-project.zip',
      ]),
    );
  });

  it('writes each fixture to the git-ignored generated folder, the same bytes every time', () => {
    for (const name of FIXTURE_NAMES) {
      const path = fixturePath(name);
      expect(relative(GENERATED_FOLDER, path)).toBe(name);
      if (FIXTURES[name].kind === 'zip') {
        expect(readFileSync(path).equals(fixtureBytes(name)), name).toBe(true);
      }
    }
    // Every fixture is built twice, the Phaser examples (1.4 MB each) included: slow on a busy machine.
  }, 30_000);
});

describe('the good builds', () => {
  it('html5-minimal holds index.html, a script and a valid PNG, and every CRC matches', () => {
    const archive = fixtureBytes('html5-minimal.zip');
    const entries = directoryOf('html5-minimal.zip');
    expect(entries.map((entry) => entry.path)).toEqual([
      'index.html',
      'js/game.js',
      'img/logo.png',
    ]);
    for (const entry of entries) {
      const content = readZipEntry(archive, entry);
      expect(content.length, entry.path).toBe(entry.declaredSize);
      expect(crc32(content), entry.path).toBe(entry.crc);
    }
    const png = contentOf('html5-minimal.zip', 'img/logo.png');
    expect(png.subarray(1, 4).toString('ascii')).toBe('PNG');
    expect(png.subarray(12, 16).toString('ascii')).toBe('IHDR');
    expect(contentOf('html5-minimal.zip', 'index.html').toString()).toContain('src="js/game.js"');
  });

  it('html5-nested-root keeps every file inside one top-level folder', () => {
    const paths = pathsOf('html5-nested-root.zip');
    expect(paths).toContain('racing-game/index.html');
    expect(paths.every((path) => path.startsWith('racing-game/'))).toBe(true);
  });

  it('html5-no-index has two HTML files in the root and no index.html', () => {
    const html = pathsOf('html5-no-index.zip').filter((path) => path.endsWith('.html'));
    expect(html).toEqual(['game.html', 'menu.html']);
  });

  it('html5-with-os-leftovers carries __MACOSX and .DS_Store next to a good game', () => {
    expect(pathsOf('html5-with-os-leftovers.zip')).toEqual(
      expect.arrayContaining(['index.html', '__MACOSX/._index.html', '.DS_Store']),
    );
  });

  it('folder-upload is a folder tree with the same three files', () => {
    const root = fixturePath('folder-upload');
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((path) => statSync(join(root, path)).isFile())
      .sort();
    expect(files).toEqual(['img/logo.png', 'index.html', 'js/game.js']);
  });
});

describe('the game header samples', () => {
  it('have one entry per path, and pre-compressed samples hold real Brotli or gzip data', () => {
    const samples = gameHeaderSamples();
    expect(new Set(samples.map((sample) => sample.path)).size).toBe(samples.length);
    for (const sample of samples) {
      if (sample.contentEncoding === 'br') {
        expect(brotliDecompressSync(sample.data).length, sample.path).toBeGreaterThan(0);
      } else if (sample.contentEncoding === 'gzip') {
        expect(gunzipSync(sample.data).length, sample.path).toBeGreaterThan(0);
      }
      expect(sample.cacheControl.includes('no-transform'), sample.path).toBe(
        sample.contentEncoding !== undefined,
      );
    }
  });

  it('are all inside game-header-samples.zip, byte for byte, next to an index.html', () => {
    const paths = pathsOf('game-header-samples.zip');
    expect(paths).toContain('index.html');
    // A repeated path would make the pipeline reject the archive.
    expect(new Set(paths.map((path) => path.toLowerCase())).size).toBe(paths.length);
    for (const sample of gameHeaderSamples()) {
      expect(
        contentOf('game-header-samples.zip', sample.path).equals(sample.data),
        sample.path,
      ).toBe(true);
    }
  });
});

describe('the malicious archives', () => {
  it('evil-path-traversal has a ../ entry', () => {
    expect(pathsOf('evil-path-traversal.zip')).toContain('../../etc/passwd');
  });

  it('evil-absolute-path and evil-drive-letter have absolute entries', () => {
    expect(pathsOf('evil-absolute-path.zip')).toContain('/tmp/zappyo-evil.txt');
    expect(pathsOf('evil-drive-letter.zip')).toContain('C:/zappyo-evil.txt');
  });

  it('evil-backslash-path uses a backslash as a separator and nothing else is wrong with it', () => {
    const paths = pathsOf('evil-backslash-path.zip');
    expect(paths).toContain('js\\extra.js');
    expect(paths.filter((path) => path.includes('..'))).toEqual([]);
  });

  it('evil-symlink has an entry whose Unix mode is a symbolic link', () => {
    const link = entryOf('evil-symlink.zip', 'img/passwd');
    expect(link.unixMode & FILE_TYPE_BITS).toBe(SYMLINK_TYPE);
    expect(contentOf('evil-symlink.zip', 'img/passwd').toString()).toBe('/etc/passwd');
  });

  it('evil-duplicate-paths repeats a path exactly, and the case variant only case-insensitively', () => {
    const exact = pathsOf('evil-duplicate-paths.zip');
    expect(exact.filter((path) => path === 'js/game.js')).toHaveLength(2);
    const caseVariant = pathsOf('evil-duplicate-paths-case.zip');
    expect(new Set(caseVariant).size).toBe(caseVariant.length);
    expect(caseVariant.filter((path) => path.toLowerCase() === 'js/game.js')).toHaveLength(2);
  });

  it('evil-zip-bomb declares its real size, with a ratio far above 100:1', () => {
    const bomb = entryOf('evil-zip-bomb.zip', 'data/level.bin');
    expect(bomb.declaredSize).toBe(10 * 1024 * 1024);
    expect(bomb.declaredSize / bomb.compressedSize).toBeGreaterThan(100);
    expect(fixtureBytes('evil-zip-bomb.zip').length).toBeLessThan(100 * 1024);
  });

  it('evil-lying-sizes declares 1 KB in both headers but inflates to 4 MB', () => {
    const archive = fixtureBytes('evil-lying-sizes.zip');
    const liar = entryOf('evil-lying-sizes.zip', 'data/level.bin');
    expect(liar.declaredSize).toBe(1024);
    const localDeclaredSize = archive.readUInt32LE(liar.localHeaderOffset + 22);
    expect(localDeclaredSize).toBe(1024);
    expect(readZipEntry(archive, liar).length).toBe(4 * 1024 * 1024);
    // The declared sizes alone look safe: the whole archive's declared ratio is under 100:1.
    const entries = directoryOf('evil-lying-sizes.zip');
    const declared = entries.reduce((sum, entry) => sum + entry.declaredSize, 0);
    const compressed = entries.reduce((sum, entry) => sum + entry.compressedSize, 0);
    expect(declared / compressed).toBeLessThan(100);
  });

  it('evil-too-many-files has 20,001 entries', () => {
    expect(directoryOf('evil-too-many-files.zip')).toHaveLength(20_001);
  });

  it('evil-php-inside carries a .php file', () => {
    expect(pathsOf('evil-php-inside.zip')).toContain('api/shell.php');
  });

  it('evil-exe-renamed hides a Windows program header behind a .png name', () => {
    const content = contentOf('evil-exe-renamed.zip', 'img/sprite.png');
    expect(content.subarray(0, 2).toString('ascii')).toBe('MZ');
    const peOffset = content.readUInt32LE(0x3c);
    expect(content.subarray(peOffset, peOffset + 4).toString('latin1')).toBe('PE\0\0');
  });

  it('evil-eicar stores the exact EICAR test file, which is never in the repository', () => {
    expect(createHash('sha256').update(eicarTestFile()).digest('hex')).toBe(EICAR_SHA256);
    expect(entryOf('evil-eicar.zip', 'eicar.com').method).toBe(0);
    expect(contentOf('evil-eicar.zip', 'eicar.com').equals(eicarTestFile())).toBe(true);
  });

  it('evil-nested-zip-only holds nothing but another ZIP', () => {
    expect(pathsOf('evil-nested-zip-only.zip')).toEqual(['game.zip']);
    const inner = contentOf('evil-nested-zip-only.zip', 'game.zip');
    expect(readZipDirectory(inner)?.map((entry) => entry.path)).toContain('index.html');
  });
});

describe('the Phase 8 abuse fixtures (P8-BE-02)', () => {
  it('evil-deep-nesting has a file 400 folders deep, its whole path under 1,024 bytes', () => {
    const deep = pathsOf('evil-deep-nesting.zip').find((path) => path.endsWith('deep.js')) ?? '';

    expect(deep.split('/')).toHaveLength(401);
    expect(Buffer.byteLength(deep)).toBeLessThanOrEqual(1_024);
  });

  it('evil-huge-file-name has a 60,000-byte name', () => {
    const longest = Math.max(...pathsOf('evil-huge-file-name.zip').map((path) => path.length));

    expect(longest).toBe(60_000);
  });

  it.each([
    ['polyglot-image-zip.zip', PNG_SIGNATURE],
    ['polyglot-html-zip.zip', Buffer.from('<!doctype html>')],
  ] as const)(
    '%s starts as another format and is still a readable ZIP of the minimal game',
    (name, start) => {
      const bytes = fixtureBytes(name);

      expect(bytes.subarray(0, start.length).equals(start)).toBe(true);
      expect(bytes.subarray(0, 4).equals(LOCAL_FILE_HEADER)).toBe(false);
      expect(pathsOf(name)).toEqual(pathsOf('html5-minimal.zip'));
      for (const entry of directoryOf(name)) {
        expect(entry.localHeaderOffset).toBeGreaterThan(0);
        expect(crc32(readZipEntry(bytes, entry))).toBe(entry.crc);
      }
    },
  );
});

describe('the broken archives and unsupported builds', () => {
  it('broken-truncated starts like a ZIP but has no directory', () => {
    const archive = fixtureBytes('broken-truncated.zip');
    expect(archive.readUInt32LE(0)).toBe(0x04034b50);
    expect(readZipDirectory(archive)).toBeUndefined();
  });

  it('not-a-zip is plain text', () => {
    const file = fixtureBytes('not-a-zip.zip');
    expect(file.readUInt32LE(0)).not.toBe(0x04034b50);
    expect(readZipDirectory(file)).toBeUndefined();
  });

  it('encrypted marks every entry as encrypted', () => {
    const entries = directoryOf('encrypted.zip');
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every((entry) => (entry.flags & ENCRYPTED_FLAG) !== 0)).toBe(true);
  });

  it('raw-unity-project is a Unity project folder with no HTML file', () => {
    const paths = pathsOf('raw-unity-project.zip');
    expect(paths).toEqual(
      expect.arrayContaining(['Assets/Scenes/Main.unity', 'ProjectSettings/ProjectVersion.txt']),
    );
    expect(paths.filter((path) => path.endsWith('.html'))).toEqual([]);
  });
});

describe('the ZIP writer', () => {
  it('writes deflated content that inflates back to the original', () => {
    const archive = fixtureBytes('html5-minimal.zip');
    const script = entryOf('html5-minimal.zip', 'js/game.js');
    expect(script.method).toBe(8);
    const start = script.localHeaderOffset + 30 + 'js/game.js'.length;
    const inflated = inflateRawSync(archive.subarray(start, start + script.compressedSize));
    expect(inflated.toString()).toContain('requestAnimationFrame');
  });

  it('marks every file name as UTF-8 and gives files the 0644 mode', () => {
    for (const entry of directoryOf('html5-minimal.zip')) {
      expect(entry.flags & (1 << 11), entry.path).not.toBe(0);
      expect(entry.unixMode, entry.path).toBe(0o100644);
    }
  });
});

describe('the example game builds', () => {
  it.each([
    ['example-canvas-sdk.zip', ['index.html', 'game.js', 'zappyo-sdk.js']],
    ['example-canvas-plain.zip', ['index.html', 'game.js']],
    ['example-phaser-sdk.zip', ['index.html', 'game.js', 'lib/phaser.min.js', 'zappyo-sdk.js']],
    ['example-phaser-plain.zip', ['index.html', 'game.js', 'lib/phaser.min.js']],
  ] as const)('%s holds the game, its assets and what is copied in', (name, files) => {
    const paths = pathsOf(name);
    expect(paths).toEqual(expect.arrayContaining([...files, 'assets/star.svg', 'style.css']));
    expect(paths.includes('zappyo-sdk.js')).toBe(name.endsWith('-sdk.zip'));
    for (const path of paths) {
      expect(path).not.toMatch(/^\/|\.\.|\\/);
    }
  });

  it('loads every script from the build itself, never inline or from another host', () => {
    for (const name of ['example-canvas-sdk.zip', 'example-phaser-sdk.zip'] as const) {
      const html = contentOf(name, 'index.html').toString('utf8');
      const sources = [...html.matchAll(/<script\b([^>]*)>/gu)].map((match) => match[1] ?? '');
      expect(sources.length, name).toBeGreaterThan(0);
      for (const attributes of sources) {
        expect(attributes, name).toMatch(/\ssrc="(?!https?:|\/\/)[^"]+"/u);
      }
    }
  });
});

describe('the engine samples', () => {
  it.each([
    [
      'sample-threejs-cubes.zip',
      ['index.html', 'game.js', 'lib/three.module.js', 'lib/three.core.js'],
      'Three.js Authors',
    ],
    [
      'sample-playcanvas-orbs.zip',
      ['index.html', 'game.js', 'lib/playcanvas.min.js'],
      'PlayCanvas Engine',
    ],
  ] as const)('%s holds the game and its engine', (name, files, banner) => {
    expect(pathsOf(name)).toEqual(expect.arrayContaining([...files]));
    const engine = files.at(-1) ?? '';
    expect(contentOf(name, engine).subarray(0, 400).toString('utf8')).toContain(banner);
    const html = contentOf(name, 'index.html').toString('utf8');
    for (const match of html.matchAll(/<script\b([^>]*)>/gu)) {
      expect(match[1], name).toMatch(/\ssrc="(?!https?:|\/\/)[^"]+"/u);
    }
  });
});

describe('the threaded test game', () => {
  it('holds a page, its script and a worker of the build, with no script from another host', () => {
    expect(pathsOf('sample-threaded-worker.zip').sort()).toEqual([
      'game.js',
      'index.html',
      'worker.js',
    ]);
    const html = contentOf('sample-threaded-worker.zip', 'index.html').toString('utf8');
    const scripts = [...html.matchAll(/<script\b([^>]*)>/gu)].map((match) => match[1] ?? '');
    expect(scripts).toEqual([' src="game.js"']);
    expect(html).not.toMatch(/https?:\/\//u);
  });

  it('shares memory with its own worker through SharedArrayBuffer and Atomics', () => {
    const page = contentOf('sample-threaded-worker.zip', 'game.js').toString('utf8');
    const worker = contentOf('sample-threaded-worker.zip', 'worker.js').toString('utf8');
    expect(page).toContain("new Worker('worker.js')");
    expect(page).toContain('new SharedArrayBuffer(');
    expect(page).toContain('self.crossOriginIsolated');
    expect(page).toContain('Atomics.notify(');
    expect(page).toContain("fetch('report?'");
    expect(worker).toContain('Atomics.wait(');
    expect(worker).toContain('Atomics.store(');
    // Everything stays inside the build: no other host, no imported code.
    for (const script of [page, worker]) {
      expect(script).not.toMatch(/https?:\/\/|importScripts|\bimport\b/u);
    }
  });
});
