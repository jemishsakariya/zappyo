import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiUnavailableError } from './api-errors';
import { getPublicSettings } from './settings.service';

const SETTINGS = {
  siteName: 'Zappyo',
  tagline: 'Free games',
  defaultTheme: 'dark',
  branding: { logoUrl: null, iconUrl: null, faviconUrl: null },
  maintenance: { isEnabled: false, message: '', retryAfterSeconds: 600 },
  trustedExternalDomains: [],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('getPublicSettings (as a client component calls it)', () => {
  it('loads and types the public settings', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(Response.json({ data: SETTINGS })));
    vi.stubGlobal('fetch', fetchMock);

    const settings = await getPublicSettings();

    expect(settings.siteName).toBe('Zappyo');
    expect(settings.defaultTheme).toBe('dark');
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/settings', expect.anything());
  });

  it('surfaces an API error as a typed error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          Response.json(
            { error: { code: 'SERVICE_UNAVAILABLE', message: 'Try later.', requestId: 'req_1' } },
            { status: 503 },
          ),
        ),
      ),
    );
    await expect(getPublicSettings()).rejects.toBeInstanceOf(ApiUnavailableError);
  });
});
