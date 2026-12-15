import type { z } from 'zod';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { sampleSection, sampleSectionTypes } from '@/test/homepage-samples';

import {
  createSection,
  deleteSection,
  listSections,
  listSectionTypes,
  reorderSections,
  replaceSectionGames,
  updateSection,
} from './homepage.api';

const client = vi.hoisted(() => ({
  get: vi.fn<(path: string, schema: z.ZodType, options: unknown) => Promise<unknown>>(),
  send: vi.fn<
    (method: string, path: string, schema: z.ZodType, options: unknown) => Promise<unknown>
  >(),
  sendWithoutData: vi.fn<(method: string, path: string, options?: unknown) => Promise<void>>(),
}));
vi.mock('@/services/api-client', () => ({ apiClient: client }));

const ID = '01900000-0000-7000-8000-000000000001';
const UPDATED_AT = '2026-12-02T10:00:00.000Z';

beforeEach(() => {
  for (const mock of Object.values(client)) {
    mock.mockReset().mockResolvedValue(undefined);
  }
});

describe('the homepage calls', () => {
  it('read the section types and the sections, each checked', async () => {
    const signal = new AbortController().signal;
    await listSectionTypes(signal);
    expect(client.get).toHaveBeenCalledWith('/homepage/section-types', expect.anything(), {
      signal,
    });
    expect(client.get.mock.calls[0]?.[1].safeParse(sampleSectionTypes()).success).toBe(true);

    await listSections();
    expect(client.get).toHaveBeenLastCalledWith('/homepage/sections', expect.anything(), {});
    const schema = client.get.mock.calls[1]?.[1];
    expect(schema?.safeParse([sampleSection({ id: ID })]).success).toBe(true);
    expect(schema?.safeParse([{ id: ID }]).success).toBe(false);
  });

  it('create, change and delete a section, its id made safe for the path', async () => {
    const body = { title: 'Racing', type: 'MANUAL' as const, settings: {}, isVisible: true };
    await createSection(body);
    expect(client.send).toHaveBeenCalledWith('POST', '/homepage/sections', expect.anything(), {
      body,
    });
    expect(client.send.mock.calls[0]?.[2].safeParse(sampleSection({ id: ID })).success).toBe(true);

    await updateSection('a/b', { isVisible: false, updatedAt: UPDATED_AT });
    expect(client.send).toHaveBeenLastCalledWith(
      'PATCH',
      '/homepage/sections/a%2Fb',
      expect.anything(),
      { body: { isVisible: false, updatedAt: UPDATED_AT } },
    );

    await deleteSection('a/b');
    expect(client.sendWithoutData).toHaveBeenCalledWith('DELETE', '/homepage/sections/a%2Fb');
  });

  it('save the order and a hand-picked list', async () => {
    await reorderSections([ID, 'b']);
    expect(client.send).toHaveBeenCalledWith('PUT', '/homepage/sections/order', expect.anything(), {
      body: { sectionIds: [ID, 'b'] },
    });
    await replaceSectionGames('a/b', { gameIds: [ID], updatedAt: UPDATED_AT });
    expect(client.send).toHaveBeenLastCalledWith(
      'PUT',
      '/homepage/sections/a%2Fb/games',
      expect.anything(),
      { body: { gameIds: [ID], updatedAt: UPDATED_AT } },
    );
  });
});
