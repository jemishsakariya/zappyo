import { AdminDashboardSchema } from '@zappyo/validation';
import type { z } from 'zod';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getDashboard } from './dashboard.api';

const client = vi.hoisted(() => ({
  get: vi.fn<(path: string, schema: z.ZodType, options: unknown) => Promise<unknown>>(),
}));
vi.mock('@/services/api-client', () => ({ apiClient: client }));

beforeEach(() => {
  client.get.mockReset().mockResolvedValue(undefined);
});

describe('the dashboard call', () => {
  it('reads GET /dashboard for the range with its schema, passing the abort signal on', async () => {
    const range = { from: '2026-12-11', to: '2026-12-17' };
    const signal = new AbortController().signal;
    await getDashboard(range, signal);
    expect(client.get).toHaveBeenCalledWith('/dashboard', AdminDashboardSchema, {
      query: range,
      signal,
    });
    await getDashboard(range);
    expect(client.get).toHaveBeenLastCalledWith('/dashboard', AdminDashboardSchema, {
      query: range,
    });
  });
});
