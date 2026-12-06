import { describe, expect, it } from 'vitest';

import { checkContract, type ContractCase } from '../../test/contract-checks.js';
import {
  CompleteUploadSessionBodySchema,
  CreateUploadSessionBodySchema,
  SignUploadPartsBodySchema,
  UploadLimitsSchema,
} from './uploads.schemas.js';

const GAME_ID = '0190f0f0-0000-7000-8000-00000000000a';
const ZIP_UPLOAD = {
  purpose: 'GAME_BUILD',
  kind: 'ZIP',
  gameId: GAME_ID,
  fileName: 'car-racing.zip',
  sizeBytes: 50_000_000,
  checksumSha256: 'a'.repeat(64),
};
const FOLDER_UPLOAD = {
  purpose: 'GAME_BUILD',
  kind: 'FOLDER',
  gameId: GAME_ID,
  fileName: 'car-racing',
  manifest: [
    { relativePath: 'index.html', sizeBytes: 300 },
    { relativePath: 'js/game.js', sizeBytes: 1200 },
  ],
};
const MEDIA_UPLOAD = {
  purpose: 'MEDIA',
  kind: 'SINGLE_FILE',
  fileName: 'icon.png',
  mimeType: 'image/png',
  sizeBytes: 20_000,
};

const CASES: ContractCase[] = [
  {
    name: 'ZIP',
    schema: CreateUploadSessionBodySchema,
    valid: ZIP_UPLOAD,
    longField: 'fileName',
    enumField: 'kind',
  },
  {
    name: 'folder',
    schema: CreateUploadSessionBodySchema,
    valid: FOLDER_UPLOAD,
    longField: 'fileName',
  },
  {
    name: 'media',
    schema: CreateUploadSessionBodySchema,
    valid: MEDIA_UPLOAD,
    enumField: 'mimeType',
  },
  { name: 'sign parts', schema: SignUploadPartsBodySchema, valid: { partNumbers: [1, 2, 3] } },
  {
    name: 'sign files',
    schema: SignUploadPartsBodySchema,
    valid: { relativePaths: ['index.html'] },
  },
  {
    name: 'complete',
    schema: CompleteUploadSessionBodySchema,
    valid: { parts: [{ partNumber: 1, etag: '"abc"' }] },
  },
];

describe('upload session contracts', () => {
  it.each(CASES)(
    '$name: accepts a valid body and refuses unknown keys, long text and bad enums',
    (contract) => {
      checkContract(contract);
    },
  );

  it('needs a .zip name for a ZIP, and a game for a game build', () => {
    expect(
      CreateUploadSessionBodySchema.safeParse({ ...ZIP_UPLOAD, fileName: 'game.rar' }).success,
    ).toBe(false);
    const { gameId: _gameId, ...withoutGame } = ZIP_UPLOAD;
    expect(CreateUploadSessionBodySchema.safeParse(withoutGame).success).toBe(false);
  });

  it('refuses a mismatched purpose and kind, and SVG media', () => {
    expect(
      CreateUploadSessionBodySchema.safeParse({ ...MEDIA_UPLOAD, purpose: 'GAME_BUILD' }).success,
    ).toBe(false);
    expect(
      CreateUploadSessionBodySchema.safeParse({ ...MEDIA_UPLOAD, mimeType: 'image/svg+xml' })
        .success,
    ).toBe(false);
  });

  it('refuses folder paths that leave the folder, and repeated paths', () => {
    for (const relativePath of ['../secret', '/etc/passwd', 'a\\b.js', 'a/../../b', 'a\u0000b']) {
      const manifest = [{ relativePath, sizeBytes: 1 }];
      expect(
        CreateUploadSessionBodySchema.safeParse({ ...FOLDER_UPLOAD, manifest }).success,
        relativePath,
      ).toBe(false);
    }
    const repeated = [FOLDER_UPLOAD.manifest[0], FOLDER_UPLOAD.manifest[0]];
    expect(
      CreateUploadSessionBodySchema.safeParse({ ...FOLDER_UPLOAD, manifest: repeated }).success,
    ).toBe(false);
  });

  it('signs at most 100 parts at once, each once, numbered 1 to 10,000', () => {
    const many = Array.from({ length: 101 }, (_, index) => index + 1);
    expect(SignUploadPartsBodySchema.safeParse({ partNumbers: many }).success).toBe(false);
    expect(SignUploadPartsBodySchema.safeParse({ partNumbers: [1, 1] }).success).toBe(false);
    expect(SignUploadPartsBodySchema.safeParse({ partNumbers: [0] }).success).toBe(false);
    expect(SignUploadPartsBodySchema.safeParse({ partNumbers: [10_001] }).success).toBe(false);
  });

  it('completes a folder upload with an empty body', () => {
    expect(CompleteUploadSessionBodySchema.safeParse({}).success).toBe(true);
  });

  it('gives the five upload limits and nothing else of the settings group', () => {
    const limits = {
      maxArchiveBytes: 500,
      maxExtractedBytes: 900,
      maxFileCount: 3,
      maxSingleFileBytes: 400,
      maxMediaBytes: 50,
    };
    expect(
      UploadLimitsSchema.parse({
        ...limits,
        forbiddenFileExtensions: ['.php'],
        maxCompressionRatio: 9,
      }),
    ).toEqual(limits);
    expect(UploadLimitsSchema.safeParse({ ...limits, maxMediaBytes: 0 }).success).toBe(false);
  });
});
