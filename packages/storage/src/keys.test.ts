import { describe, expect, it } from 'vitest';

import { StorageError } from './errors.js';
import { checkRelativePath, storageKeys } from './keys.js';

const ID = '0190f0f0-0000-7000-8000-000000000001';

function codeOf(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    return error instanceof StorageError ? error.code : 'OTHER';
  }
  return undefined;
}

describe('storage keys', () => {
  it('builds every key of the layout', () => {
    expect(storageKeys.uploadArchive(ID)).toBe(`uploads/${ID}/archive.zip`);
    expect(storageKeys.uploadPrefix(ID)).toBe(`uploads/${ID}/`);
    expect(storageKeys.uploadFilesPrefix(ID)).toBe(`uploads/${ID}/files/`);
    expect(storageKeys.uploadFile(ID, 'Build/game.wasm.br')).toBe(
      `uploads/${ID}/files/Build/game.wasm.br`,
    );
    expect(storageKeys.buildFile('g7k2m9xq', ID, 'index.html')).toBe(
      `games/g7k2m9xq/builds/${ID}/index.html`,
    );
    expect(storageKeys.buildPrefix('g7k2m9xq', ID)).toBe(`games/g7k2m9xq/builds/${ID}/`);
    expect(storageKeys.gamePrefix('g7k2m9xq')).toBe('games/g7k2m9xq/');
    expect(storageKeys.buildManifest(ID)).toBe(`manifests/${ID}.json`);
    expect(storageKeys.mediaVariant(ID, new Date('2026-12-31T23:30:00Z'), 'w640', 'webp')).toBe(
      `media/2026/12/${ID}/w640.webp`,
    );
    expect(storageKeys.mediaPrefix(ID, new Date('2027-01-01T00:00:00Z'))).toBe(
      `media/2027/01/${ID}/`,
    );
  });

  it('keeps a submission under its own prefix, apart from every game key', () => {
    const fileId = '0190f0f0-0000-7000-8000-000000000002';
    expect(storageKeys.submissionPrefix(ID)).toBe(`submissions/${ID}/`);
    expect(storageKeys.submissionBuildPrefix(ID, fileId)).toBe(
      `submissions/${ID}/builds/${fileId}/`,
    );
    expect(storageKeys.submissionBuildFile(ID, fileId, 'Build/game.js')).toBe(
      `submissions/${ID}/builds/${fileId}/Build/game.js`,
    );
    expect(storageKeys.submissionImagePreview(ID, fileId)).toBe(
      `submissions/${ID}/images/${fileId}.webp`,
    );
    expect(codeOf(() => storageKeys.submissionPrefix('../x'))).toBe('INVALID_KEY');
    expect(codeOf(() => storageKeys.submissionBuildPrefix(ID, 'abc'))).toBe('INVALID_KEY');
    expect(codeOf(() => storageKeys.submissionBuildFile(ID, fileId, '../x.js'))).toBe(
      'INVALID_KEY',
    );
    expect(codeOf(() => storageKeys.submissionImagePreview(ID, '../x'))).toBe('INVALID_KEY');
  });

  it.each([
    ['../escape.js'],
    ['Build/../../escape.js'],
    ['./index.html'],
    ['/etc/passwd'],
    ['C:/windows/file'],
    ['Build\\game.js'],
    ['Build//game.js'],
    ['Build/'],
    [''],
    ['bad\u0000name'],
    ['line\nbreak'],
    [`${'a/'.repeat(20)}file`],
    ['x'.repeat(256)],
  ])('refuses the path trick %j', (path) => {
    expect(codeOf(() => checkRelativePath(path))).toBe('INVALID_KEY');
    expect(codeOf(() => storageKeys.buildFile('g7k2m9xq', ID, path))).toBe('INVALID_KEY');
  });

  it('keeps unusual but safe file names as they are', () => {
    expect(checkRelativePath('StreamingAssets/My Level (1).json')).toBe(
      'StreamingAssets/My Level (1).json',
    );
    expect(checkRelativePath('.well-known/data.txt')).toBe('.well-known/data.txt');
  });

  it('refuses ids, game keys, variants and extensions that are not in the expected form', () => {
    expect(codeOf(() => storageKeys.uploadArchive('../x'))).toBe('INVALID_KEY');
    expect(codeOf(() => storageKeys.uploadFilesPrefix('../x'))).toBe('INVALID_KEY');
    expect(codeOf(() => storageKeys.uploadPrefix('../x'))).toBe('INVALID_KEY');
    expect(codeOf(() => storageKeys.buildPrefix('preview-abc', ID))).toBe('INVALID_KEY');
    expect(codeOf(() => storageKeys.buildPrefix('ABC123', ID))).toBe('INVALID_KEY');
    expect(codeOf(() => storageKeys.gamePrefix(''))).toBe('INVALID_KEY');
    expect(codeOf(() => storageKeys.gamePrefix('abc/../x'))).toBe('INVALID_KEY');
    expect(codeOf(() => storageKeys.buildManifest(ID.toUpperCase()))).toBe('INVALID_KEY');
    expect(codeOf(() => storageKeys.mediaVariant(ID, new Date(), 'photo', 'webp'))).toBe(
      'INVALID_KEY',
    );
    expect(codeOf(() => storageKeys.mediaVariant(ID, new Date(), 'w640', 'web/p'))).toBe(
      'INVALID_KEY',
    );
    expect(codeOf(() => storageKeys.mediaVariant(ID, new Date('nope'), 'w640', 'webp'))).toBe(
      'INVALID_KEY',
    );
  });
});
