import type { z } from 'zod';
import { SETTINGS_DEFAULTS } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getContactSettings,
  getDeveloperTermsPage,
  getEmailSettings,
  getGamesSettings,
  getSubmissionsSettings,
  saveContactSettings,
  saveEmailSettings,
  saveGamesSettings,
  saveSubmissionsSettings,
  sendTestEmail,
} from './settings.api';

const client = vi.hoisted(() => ({
  get: vi.fn<(path: string, schema: z.ZodType, options: unknown) => Promise<unknown>>(),
  send: vi.fn<
    (method: string, path: string, schema: z.ZodType, options: unknown) => Promise<unknown>
  >(),
  list: vi.fn<(path: string, schema: z.ZodType, options: unknown) => Promise<unknown>>(),
}));
vi.mock('@/services/api-client', () => ({ apiClient: client }));

const GROUP = { group: 'games', values: SETTINGS_DEFAULTS.games, secrets: {}, updatedAt: null };

beforeEach(() => {
  client.get.mockReset().mockResolvedValue(undefined);
  client.send.mockReset().mockResolvedValue(undefined);
  client.list.mockReset();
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

describe('the Phase 6 settings calls (P6-AD-10)', () => {
  it.each([
    ['submissions', getSubmissionsSettings, saveSubmissionsSettings],
    ['email', getEmailSettings, saveEmailSettings],
    ['contact', getContactSettings, saveContactSettings],
  ] as const)('read and save the %s group, its values checked', async (group, read, save) => {
    await read();
    expect(client.get).toHaveBeenCalledWith(`/settings/${group}`, expect.anything(), {});
    const schema = client.get.mock.calls[0]?.[1];
    const answer = { group, values: SETTINGS_DEFAULTS[group], secrets: {}, updatedAt: null };
    expect(schema?.safeParse(answer).success).toBe(true);
    expect(schema?.safeParse({ ...answer, values: {} }).success).toBe(false);
    const body = { values: SETTINGS_DEFAULTS[group], updatedAt: null };
    await save(body);
    expect(client.send).toHaveBeenCalledWith('PUT', `/settings/${group}`, expect.anything(), {
      body,
    });
  });

  it('queues a test email with POST', async () => {
    await sendTestEmail({ to: 'team@example.test' });
    expect(client.send).toHaveBeenCalledWith('POST', '/settings/email/test', expect.anything(), {
      body: { to: 'team@example.test' },
    });
    await sendTestEmail({});
    expect(client.send).toHaveBeenLastCalledWith(
      'POST',
      '/settings/email/test',
      expect.anything(),
      { body: {} },
    );
  });

  it('finds the developer terms page by its exact slug, or nothing', async () => {
    const page = (slug: string, status: string) => ({ id: `id-${slug}`, slug, status });
    client.list.mockResolvedValueOnce({
      data: [page('developer-terms-old', 'DRAFT'), page('developer-terms', 'PUBLISHED')],
    });
    expect(await getDeveloperTermsPage()).toEqual({
      id: 'id-developer-terms',
      status: 'PUBLISHED',
    });
    expect(client.list).toHaveBeenCalledWith('/pages', expect.anything(), {
      query: { q: 'developer-terms', pageSize: 24 },
    });
    client.list.mockResolvedValueOnce({ data: [page('developer-terms-old', 'DRAFT')] });
    expect(await getDeveloperTermsPage()).toBeNull();
  });
});
