import { describe, expect, it } from 'vitest';

import {
  APPLY_BUILD_HEADERS,
  CHECK_EXTERNAL_URL,
  DELETE_BUILD_FILES,
  DELETE_GAME_FILES,
  DELETE_MEDIA_FILES,
  DISABLE_GAME_ORIGIN,
  PROCESS_BUILD,
  PROCESS_IMAGE,
} from './index.js';

const ID = '0190f0f0-0000-7000-8000-00000000000a';

describe('Phase 2 job specs', () => {
  it('carry ids only and refuse anything else in the payload', () => {
    for (const spec of [PROCESS_BUILD, APPLY_BUILD_HEADERS, DELETE_BUILD_FILES]) {
      expect(spec.payload.safeParse({ buildId: ID }).success, spec.name).toBe(true);
      expect(spec.payload.safeParse({ buildId: ID, path: 'x' }).success, spec.name).toBe(false);
    }
    for (const spec of [PROCESS_IMAGE, DELETE_MEDIA_FILES]) {
      expect(spec.payload.safeParse({ mediaAssetId: ID }).success, spec.name).toBe(true);
    }
    expect(DISABLE_GAME_ORIGIN.payload.safeParse({ gameId: 'not-an-id' }).success).toBe(false);
  });

  it('names the game key and builds of a game deleted forever, and nothing that could leave its folder', () => {
    const payload = { gameId: ID, gameKey: 'g7k2m9xq', buildIds: [ID] };
    expect(DELETE_GAME_FILES.payload.safeParse(payload).success).toBe(true);
    expect(DELETE_GAME_FILES.payload.safeParse({ ...payload, buildIds: [] }).success).toBe(true);
    for (const gameKey of ['', 'G7K2', 'g7/..', 'preview-abc']) {
      expect(DELETE_GAME_FILES.payload.safeParse({ ...payload, gameKey }).success, gameKey).toBe(
        false,
      );
    }
    expect(DELETE_GAME_FILES.payload.safeParse({ ...payload, buildIds: ['x'] }).success).toBe(
      false,
    );
    expect(DELETE_GAME_FILES.payload.safeParse({ ...payload, prefix: 'games/' }).success).toBe(
      false,
    );
    expect(DELETE_GAME_FILES.jobId?.(payload)).toBe(`delete-game-files.${ID}`);
  });

  it('give one job id per piece of work, without colons', () => {
    expect(PROCESS_BUILD.jobId?.({ buildId: ID })).toBe(`process-build.${ID}`);
    expect(CHECK_EXTERNAL_URL.jobId?.({ gameId: ID, date: '2026-12-06' })).toBe(
      `check-external-url.${ID}.2026-12-06`,
    );
  });

  it('gives process-build the 60-minute timeout and five attempts of jobs-and-worker.md', () => {
    expect(PROCESS_BUILD).toMatchObject({
      queue: 'game-processing',
      attempts: 5,
      timeoutMs: 3_600_000,
    });
  });
});
