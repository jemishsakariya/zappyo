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
  it('reads GET /dashboard with its schema, passing the abort signal on', async () => {
    const signal = new AbortController().signal;
    await getDashboard(signal);
    expect(client.get).toHaveBeenCalledWith('/dashboard', AdminDashboardSchema, { signal });
    await getDashboard();
    expect(client.get).toHaveBeenLastCalledWith('/dashboard', AdminDashboardSchema, {});
  });
});
