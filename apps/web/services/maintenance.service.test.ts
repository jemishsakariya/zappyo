// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiUnavailableError } from './api-errors';
import { fetchMaintenance, MAINTENANCE_TIMEOUT_MS } from './maintenance.service';

const SETTINGS = {
  siteName: 'Zappyo',
  tagline: 'Play.',
  defaultTheme: 'dark',
  branding: { logoUrl: null, iconUrl: null, faviconUrl: null },
  maintenance: { isEnabled: true, message: 'Back soon.', retryAfterSeconds: 600 },
  trustedExternalDomains: [],
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('fetchMaintenance', () => {
  it('reads the switch from the given API address, with a time limit and never from a cache', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ data: SETTINGS })));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchMaintenance('http://api:4000')).resolves.toEqual({
      isEnabled: true,
      message: 'Back soon.',
      retryAfterSeconds: 600,
      siteName: 'Zappyo',
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('http://api:4000/v1/settings');
    expect(init?.cache).toBe('no-store');
    expect(timeout).toHaveBeenCalledWith(MAINTENANCE_TIMEOUT_MS);
  });

  it('throws when the API cannot answer', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          Response.json(
            { error: { code: 'SERVICE_UNAVAILABLE', message: 'Later.', requestId: 'r1' } },
            { status: 503 },
          ),
        ),
      ),
    );
    await expect(fetchMaintenance('http://api:4000')).rejects.toBeInstanceOf(ApiUnavailableError);
  });
});
