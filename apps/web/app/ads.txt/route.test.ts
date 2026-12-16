// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { getAdsTxt } from '@/services/ads.service';
import { ApiUnavailableError } from '@/services/api-errors';

import { GET } from './route';

vi.mock('@/lib/server-log', () => ({ logServerWarning: vi.fn() }));
vi.mock('@/services/ads.service', () => ({ getAdsTxt: vi.fn() }));

describe('GET /ads.txt', () => {
  it('serves the saved file as plain text', async () => {
    vi.mocked(getAdsTxt).mockResolvedValue(
      'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n',
    );
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(await response.text()).toBe(
      'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n',
    );
  });

  it('answers 404 while nothing is saved', async () => {
    vi.mocked(getAdsTxt).mockResolvedValue(null);
    const response = await GET();
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('answers 503 when the API cannot be read', async () => {
    vi.mocked(getAdsTxt).mockRejectedValue(
      new ApiUnavailableError({
        status: 503,
        code: null,
        message: 'Maintenance',
        requestId: null,
        details: null,
        retryAfterSeconds: 30,
      }),
    );
    const response = await GET();
    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe('30');
  });
});
