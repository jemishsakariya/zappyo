import { describe, expect, it } from 'vitest';

import { checkContract } from '../../test/contract-checks.js';
import {
  GameOriginCheckHeadersSchema,
  PreviewCheckHeadersSchema,
  ProcessingLogSchema,
  ScanResultSchema,
  UpdateBuildBodySchema,
} from './game-builds.schemas.js';

const BUILD_ID = '0190f0f0-0000-7000-8000-00000000000a';

describe('build contracts', () => {
  it('update: accepts an override, refuses unknown keys, long notes and bad engines', () => {
    checkContract({
      name: 'update build',
      schema: UpdateBuildBodySchema,
      valid: {
        entryPoint: 'game/index.html',
        gameTypeOverride: 'GODOT',
        updatedAt: '2026-12-06T10:00:00.000Z',
      },
      longField: 'versionNote',
      enumField: 'gameTypeOverride',
    });
  });

  it('refuses an entry point that leaves the build', () => {
    for (const entryPoint of [
      '../index.html',
      '/index.html',
      'a\\index.html',
      'a//b.html',
      './index.html',
    ]) {
      expect(
        UpdateBuildBodySchema.safeParse({ entryPoint, updatedAt: '2026-12-06T10:00:00.000Z' })
          .success,
        entryPoint,
      ).toBe(false);
    }
  });

  it('checks the stored log and scan result shapes', () => {
    expect(
      ProcessingLogSchema.safeParse([
        { stage: 'EXTRACT', at: '2026-12-06T10:00:00.000Z', message: 'ok' },
      ]).success,
    ).toBe(true);
    expect(
      ProcessingLogSchema.safeParse([
        { stage: 'UNZIP', at: '2026-12-06T10:00:00.000Z', message: 'ok' },
      ]).success,
    ).toBe(false);

    const scan = {
      malware: { status: 'CLEAN', signature: null, path: null },
      forbiddenFiles: [],
      unknownFileTypes: ['data/level.xyz'],
      findings: [
        {
          rule: 'top-navigation',
          severity: 'ADVISORY',
          path: 'js/game.js',
          message: 'Sets top.location',
        },
      ],
      skippedFiles: ['__MACOSX/'],
    };
    expect(ScanResultSchema.safeParse(scan).success).toBe(true);
    expect(
      ScanResultSchema.safeParse({ ...scan, malware: { ...scan.malware, status: 'SKIPPED' } })
        .success,
    ).toBe(false);
  });

  it('reads the proxy check headers, and needs the token for a preview', () => {
    const headers = {
      'x-zappyo-host': 'abcd1234.games.localhost:8080',
      'x-zappyo-game-key': 'abcd1234',
      'x-zappyo-build-id': BUILD_ID,
      'x-zappyo-file-path': 'index.html',
      'x-internal-secret': 'checked before the schema',
    };
    expect(GameOriginCheckHeadersSchema.safeParse(headers).success).toBe(true);
    expect(
      GameOriginCheckHeadersSchema.safeParse({ ...headers, 'x-zappyo-game-key': 'ABC' }).success,
    ).toBe(false);
    expect(PreviewCheckHeadersSchema.safeParse(headers).success).toBe(false);
    expect(
      PreviewCheckHeadersSchema.safeParse({ ...headers, 'x-zappyo-preview-token': 't' }).success,
    ).toBe(true);
  });
});
