import type { z } from 'zod';
import { AdminBuildSchema, AdminBuildSummarySchema, PreviewTokenSchema } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  cancelBuild,
  createPreviewToken,
  getBuild,
  listBuilds,
  retryBuild,
  updateBuild,
} from './builds.api';

const client = vi.hoisted(() => ({
  get: vi.fn<(path: string, schema: z.ZodType, options: unknown) => Promise<unknown>>(),
  list: vi.fn<(path: string, schema: z.ZodType, options: unknown) => Promise<unknown>>(),
  send: vi.fn<
    (method: string, path: string, schema: z.ZodType, options: unknown) => Promise<unknown>
  >(),
}));
vi.mock('@/services/api-client', () => ({ apiClient: client }));

const GAME = 'game/1';
const BUILD = 'build?2';

beforeEach(() => {
  for (const mock of Object.values(client)) {
    mock.mockReset().mockResolvedValue(undefined);
  }
});

describe('the build calls', () => {
  it('read one page of the history, newest first, each row checked', async () => {
    const signal = new AbortController().signal;
    await listBuilds(GAME, { page: 2, pageSize: 24 }, signal);
    expect(client.list).toHaveBeenCalledWith('/games/game%2F1/builds', AdminBuildSummarySchema, {
      query: { page: 2, pageSize: 24 },
      signal,
    });
    await listBuilds(GAME, { page: 1, pageSize: 1 });
    expect(client.list).toHaveBeenLastCalledWith(
      '/games/game%2F1/builds',
      AdminBuildSummarySchema,
      {
        query: { page: 1, pageSize: 1 },
      },
    );
  });

  it('read one build, checked', async () => {
    const signal = new AbortController().signal;
    await getBuild(GAME, BUILD, signal);
    expect(client.get).toHaveBeenCalledWith('/games/game%2F1/builds/build%3F2', AdminBuildSchema, {
      signal,
    });
    await getBuild(GAME, BUILD);
    expect(client.get).toHaveBeenLastCalledWith(
      '/games/game%2F1/builds/build%3F2',
      AdminBuildSchema,
      {},
    );
  });

  it('change a build with PATCH and retry it with POST', async () => {
    const body = { entryPoint: 'play/index.html', updatedAt: '2026-12-10T10:05:00.000Z' };
    await updateBuild(GAME, BUILD, body);
    expect(client.send).toHaveBeenCalledWith(
      'PATCH',
      '/games/game%2F1/builds/build%3F2',
      AdminBuildSchema,
      { body },
    );
    await retryBuild(GAME, BUILD);
    expect(client.send).toHaveBeenLastCalledWith(
      'POST',
      '/games/game%2F1/builds/build%3F2/retry',
      AdminBuildSchema,
      {},
    );
  });

  it('stop a build with POST', async () => {
    await cancelBuild(GAME, BUILD);
    expect(client.send).toHaveBeenCalledWith(
      'POST',
      '/games/game%2F1/builds/build%3F2/cancel',
      AdminBuildSchema,
      {},
    );
  });

  it('ask for a private preview address with POST', async () => {
    await createPreviewToken(GAME, BUILD);
    expect(client.send).toHaveBeenCalledWith(
      'POST',
      '/games/game%2F1/builds/build%3F2/preview-token',
      PreviewTokenSchema,
      {},
    );
  });
});
