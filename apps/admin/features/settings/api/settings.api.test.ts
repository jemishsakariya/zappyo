import type { z } from 'zod';
import { SETTINGS_DEFAULTS } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getGamesSettings, saveGamesSettings } from './settings.api';

const client = vi.hoisted(() => ({
  get: vi.fn<(path: string, schema: z.ZodType, options: unknown) => Promise<unknown>>(),
  send: vi.fn<
    (method: string, path: string, schema: z.ZodType, options: unknown) => Promise<unknown>
  >(),
}));
vi.mock('@/services/api-client', () => ({ apiClient: client }));

const GROUP = { group: 'games', values: SETTINGS_DEFAULTS.games, secrets: {}, updatedAt: null };

beforeEach(() => {
  client.get.mockReset().mockResolvedValue(undefined);
  client.send.mockReset().mockResolvedValue(undefined);
});

describe('the settings calls', () => {
  it('read the Games group with GET, its values checked', async () => {
    const signal = new AbortController().signal;
    await getGamesSettings(signal);
    expect(client.get).toHaveBeenCalledWith('/settings/games', expect.anything(), { signal });
    const schema = client.get.mock.calls[0]?.[1];
    expect(schema?.safeParse(GROUP).success).toBe(true);
    expect(
      schema?.safeParse({ ...GROUP, values: { trustedExternalDomains: ['x.com'] } }).success,
    ).toBe(false);
    await getGamesSettings();
    expect(client.get).toHaveBeenLastCalledWith('/settings/games', expect.anything(), {});
  });

  it('save the whole Games group with PUT', async () => {
    const body = { values: SETTINGS_DEFAULTS.games, updatedAt: null };
    await saveGamesSettings(body);
    expect(client.send).toHaveBeenCalledWith('PUT', '/settings/games', expect.anything(), {
      body,
    });
    const schema = client.send.mock.calls[0]?.[2];
    expect(schema?.safeParse({ ...GROUP, updatedAt: '2026-12-12T10:00:00.000Z' }).success).toBe(
      true,
    );
  });
});
