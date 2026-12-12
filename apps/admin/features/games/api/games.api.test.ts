import type { z } from 'zod';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { sampleCategory } from '@/test/category-samples';
import { DEFAULT_RUNTIME_CONFIG } from '@zappyo/validation';

import { sampleAdminGame, sampleGame } from '@/test/game-samples';

import {
  changeGameStatus,
  createGame,
  deleteGameForever,
  duplicateGame,
  findGameSlugs,
  getGame,
  getPublishCheck,
  getRuntimeConfig,
  listGameCategories,
  listGames,
  moveGameToBin,
  orderGames,
  runBulkGames,
  putExternalSource,
  restoreGame,
  scheduleGame,
  setGameDisabled,
  putGameMedia,
  putRuntimeConfig,
  updateGame,
} from './games.api';

const client = vi.hoisted(() => ({
  get: vi.fn<(path: string, schema: z.ZodType, options: unknown) => Promise<unknown>>(),
  list: vi.fn<(path: string, schema: z.ZodType, options: unknown) => Promise<unknown>>(),
  send: vi.fn<
    (method: string, path: string, schema: z.ZodType, options: unknown) => Promise<unknown>
  >(),
  sendWithoutData: vi.fn<(method: string, path: string, options?: unknown) => Promise<void>>(),
}));
vi.mock('@/services/api-client', () => ({ apiClient: client }));

const ID = '01900000-0000-7000-8000-000000000001';

beforeEach(() => {
  for (const mock of Object.values(client)) {
    mock.mockReset().mockResolvedValue(undefined);
  }
});

describe('the game calls', () => {
  it('read a page of games with the filters as the query, each row checked', async () => {
    const signal = new AbortController().signal;
    const params = {
      page: 1,
      pageSize: 24,
      status: 'DRAFT' as const,
      deleted: 'exclude' as const,
      sort: '-updatedAt' as const,
    };
    await listGames(params, signal);
    expect(client.list).toHaveBeenCalledWith('/games', expect.anything(), {
      query: params,
      signal,
    });
    await listGames(params);
    expect(client.list).toHaveBeenLastCalledWith('/games', expect.anything(), { query: params });
    const schema = client.list.mock.calls[0]?.[1];
    expect(schema?.safeParse(sampleGame({ id: ID })).success).toBe(true);
    expect(schema?.safeParse({ id: ID }).success).toBe(false);
  });

  it('read the categories for the filter as a list', async () => {
    const signal = new AbortController().signal;
    await listGameCategories(signal);
    expect(client.get).toHaveBeenCalledWith('/categories', expect.anything(), { signal });
    await listGameCategories();
    expect(client.get).toHaveBeenLastCalledWith('/categories', expect.anything(), {});
    const schema = client.get.mock.calls[0]?.[1];
    expect(schema?.safeParse([sampleCategory({ id: ID })]).success).toBe(true);
  });

  it('run a bulk action and save the manual order', async () => {
    const body = { action: 'PUBLISH' as const, gameIds: [ID] };
    await runBulkGames(body);
    expect(client.send).toHaveBeenCalledWith('POST', '/games/bulk', expect.anything(), { body });
    expect(
      client.send.mock.calls[0]?.[2].safeParse([{ gameId: ID, isSuccess: true, error: null }])
        .success,
    ).toBe(true);
    await orderGames([ID]);
    expect(client.sendWithoutData).toHaveBeenCalledWith('PUT', '/games/order', {
      body: { orderedGameIds: [ID] },
    });
  });

  it('create a game and check the whole game that comes back', async () => {
    const body = {
      title: 'Car Racing',
      slug: 'car-racing',
      integrationMethod: 'ZIP_UPLOAD' as const,
    };
    await createGame(body);
    expect(client.send).toHaveBeenCalledWith('POST', '/games', expect.anything(), { body });
    const schema = client.send.mock.calls[0]?.[2];
    expect(schema?.safeParse(sampleAdminGame()).success).toBe(true);
    expect(schema?.safeParse(sampleGame({ id: ID })).success).toBe(false);
  });

  it('find the slugs of the games that are not in the bin and hold a text', async () => {
    client.list.mockResolvedValue({
      data: [
        sampleGame({ id: 'a1', slug: 'car-racing' }),
        sampleGame({ id: 'a2', slug: 'car-racing-2' }),
      ],
      meta: { page: 1, pageSize: 100, total: 2, totalPages: 1 },
    });
    expect(await findGameSlugs('car-racing')).toEqual(new Set(['car-racing', 'car-racing-2']));
    expect(client.list).toHaveBeenCalledWith('/games', expect.anything(), {
      query: { q: 'car-racing', page: 1, pageSize: 100, sort: 'title', deleted: 'exclude' },
    });
  });

  it('read one whole game and its publish checklist, the id made safe for the path', async () => {
    const signal = new AbortController().signal;
    await getGame(ID, signal);
    expect(client.get).toHaveBeenCalledWith(`/games/${ID}`, expect.anything(), { signal });
    const gameSchema = client.get.mock.calls[0]?.[1];
    expect(gameSchema?.safeParse(sampleAdminGame()).success).toBe(true);
    expect(gameSchema?.safeParse(sampleGame({ id: ID })).success).toBe(false);
    await getGame('a/b');
    expect(client.get).toHaveBeenLastCalledWith('/games/a%2Fb', expect.anything(), {});

    await getPublishCheck(ID, signal);
    expect(client.get).toHaveBeenLastCalledWith(`/games/${ID}/publish-check`, expect.anything(), {
      signal,
    });
    const checkSchema = client.get.mock.lastCall?.[1];
    expect(checkSchema?.safeParse({ isReady: false, missing: ['icon'] }).success).toBe(true);
    expect(checkSchema?.safeParse({ isReady: false, missing: ['colour'] }).success).toBe(false);
    await getPublishCheck('a/b');
    expect(client.get).toHaveBeenLastCalledWith(
      '/games/a%2Fb/publish-check',
      expect.anything(),
      {},
    );
  });

  it('saves every image with PUT, the answer checked as a whole game', async () => {
    const body = {
      items: [{ role: 'ICON' as const, mediaAssetId: ID }],
      updatedAt: '2026-12-01T10:00:00.000Z',
    };
    await putGameMedia(ID, body);
    expect(client.send).toHaveBeenCalledWith('PUT', `/games/${ID}/media`, expect.anything(), {
      body,
    });
    const schema = client.send.mock.calls[0]?.[2];
    expect(schema?.safeParse(sampleAdminGame()).success).toBe(true);
    expect(schema?.safeParse({ data: [] }).success).toBe(false);
    await putGameMedia('a/b', body);
    expect(client.send).toHaveBeenLastCalledWith('PUT', '/games/a%2Fb/media', expect.anything(), {
      body,
    });
  });

  it('save the Basic fields with PATCH, the answer checked as a whole game', async () => {
    const body = { title: 'Car Racing 2', updatedAt: '2026-12-01T10:00:00.000Z' };
    await updateGame(ID, body);
    expect(client.send).toHaveBeenCalledWith('PATCH', `/games/${ID}`, expect.anything(), { body });
    const schema = client.send.mock.calls[0]?.[2];
    expect(schema?.safeParse(sampleAdminGame()).success).toBe(true);
    expect(schema?.safeParse(sampleGame({ id: ID })).success).toBe(false);
    await updateGame('a/b', body);
    expect(client.send).toHaveBeenLastCalledWith('PATCH', '/games/a%2Fb', expect.anything(), {
      body,
    });
  });
  it('read the player settings with GET, the defaults (no version) allowed', async () => {
    const signal = new AbortController().signal;
    await getRuntimeConfig(ID, signal);
    expect(client.get).toHaveBeenCalledWith(`/games/${ID}/runtime-config`, expect.anything(), {
      signal,
    });
    const schema = client.get.mock.calls[0]?.[1];
    expect(schema?.safeParse({ ...DEFAULT_RUNTIME_CONFIG, updatedAt: null }).success).toBe(true);
    expect(schema?.safeParse(DEFAULT_RUNTIME_CONFIG).success).toBe(false);
    await getRuntimeConfig('a/b');
    expect(client.get).toHaveBeenLastCalledWith(
      '/games/a%2Fb/runtime-config',
      expect.anything(),
      {},
    );
  });

  it('save the player settings with PUT, the answer checked as settings', async () => {
    const body = { ...DEFAULT_RUNTIME_CONFIG, updatedAt: null };
    await putRuntimeConfig(ID, body);
    expect(client.send).toHaveBeenCalledWith(
      'PUT',
      `/games/${ID}/runtime-config`,
      expect.anything(),
      { body },
    );
    const schema = client.send.mock.calls[0]?.[2];
    expect(
      schema?.safeParse({ ...DEFAULT_RUNTIME_CONFIG, updatedAt: '2026-12-01T10:00:00.000Z' })
        .success,
    ).toBe(true);
    expect(schema?.safeParse(sampleAdminGame()).success).toBe(false);
    await putRuntimeConfig('a/b', body);
    expect(client.send).toHaveBeenLastCalledWith(
      'PUT',
      '/games/a%2Fb/runtime-config',
      expect.anything(),
      { body },
    );
  });

  it('check an external address with PUT, the answer carrying the game’s new version', async () => {
    const body = {
      externalUrl: 'https://games.example/play',
      updatedAt: '2026-12-01T10:00:00.000Z',
    };
    await putExternalSource(ID, body);
    expect(client.send).toHaveBeenCalledWith(
      'PUT',
      `/games/${ID}/external-source`,
      expect.anything(),
      { body },
    );
    const schema = client.send.mock.calls[0]?.[2];
    const answer = {
      externalUrl: body.externalUrl,
      externalCheckStatus: 'VALID',
      externalCheckReason: null,
      externalCheckedAt: '2026-12-01T10:00:01.000Z',
      failure: null,
      updatedAt: '2026-12-01T10:00:01.000Z',
    };
    expect(schema?.safeParse(answer).success).toBe(true);
    const { updatedAt: _dropped, ...withoutVersion } = answer;
    expect(schema?.safeParse(withoutVersion).success).toBe(false);
    await putExternalSource('a/b', body);
    expect(client.send).toHaveBeenLastCalledWith(
      'PUT',
      '/games/a%2Fb/external-source',
      expect.anything(),
      { body },
    );
  });

  it.each(['submit-for-review', 'publish', 'cancel-schedule', 'unpublish', 'archive'] as const)(
    'changes the status with %s, reading the whole game back',
    async (change) => {
      client.send.mockResolvedValueOnce(sampleAdminGame());
      await changeGameStatus('a/b', change);
      expect(client.send).toHaveBeenLastCalledWith(
        'POST',
        `/games/a%2Fb/${change}`,
        expect.anything(),
        {},
      );
      const schema = client.send.mock.calls[0]?.[2];
      expect(schema?.safeParse(sampleAdminGame()).success).toBe(true);
    },
  );

  it('schedules with the time, and switches the game off and on with the reason', async () => {
    await scheduleGame(ID, '2030-01-02T10:00:00.000Z');
    expect(client.send).toHaveBeenLastCalledWith(
      'POST',
      `/games/${ID}/schedule`,
      expect.anything(),
      {
        body: { publishAt: '2030-01-02T10:00:00.000Z' },
      },
    );
    await setGameDisabled(ID, true, 'Broken on phones');
    expect(client.send).toHaveBeenLastCalledWith(
      'POST',
      `/games/${ID}/disable`,
      expect.anything(),
      {
        body: { reason: 'Broken on phones' },
      },
    );
    await setGameDisabled(ID, false, 'Fixed');
    expect(client.send).toHaveBeenLastCalledWith('POST', `/games/${ID}/enable`, expect.anything(), {
      body: { reason: 'Fixed' },
    });
  });

  it('duplicate and restore with POST, each answer checked as a whole game', async () => {
    client.send.mockResolvedValue(sampleAdminGame());
    await duplicateGame('a/b');
    expect(client.send).toHaveBeenLastCalledWith(
      'POST',
      '/games/a%2Fb/duplicate',
      expect.anything(),
      {},
    );
    const restored = await restoreGame(ID);
    expect(client.send).toHaveBeenLastCalledWith(
      'POST',
      `/games/${ID}/restore`,
      expect.anything(),
      {},
    );
    expect(restored.id).toBe(sampleAdminGame().id);
    const schema = client.send.mock.calls[0]?.[2];
    expect(schema?.safeParse(sampleAdminGame()).success).toBe(true);
    expect(schema?.safeParse(sampleGame()).success).toBe(false);
  });

  it('move to the bin with DELETE and delete forever with POST, neither reading an answer', async () => {
    await moveGameToBin(ID);
    expect(client.sendWithoutData).toHaveBeenLastCalledWith('DELETE', `/games/${ID}`);
    await deleteGameForever('a/b');
    expect(client.sendWithoutData).toHaveBeenLastCalledWith(
      'POST',
      '/games/a%2Fb/delete-forever',
      {},
    );
    expect(client.send).not.toHaveBeenCalled();
  });
});
