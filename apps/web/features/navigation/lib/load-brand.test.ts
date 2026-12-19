import { SETTINGS_DEFAULTS } from '@zappyo/validation';
import { describe, expect, it, vi } from 'vitest';

import { getPublicSettings } from '@/services/settings.service';

import { loadBrand } from './load-brand';

vi.mock('@/services/settings.service', () => ({ getPublicSettings: vi.fn() }));

describe('loadBrand', () => {
  it('takes the name, tagline and images from the settings', async () => {
    vi.mocked(getPublicSettings).mockResolvedValue({
      siteName: 'Zappyo Games',
      tagline: 'Play now',
      defaultTheme: 'dark',
      accent: 'purple',
      branding: {
        logoUrl: 'https://media.zappyo.games/media/logo.webp',
        iconUrl: null,
        faviconUrl: null,
      },
      maintenance: { isEnabled: false, message: '', retryAfterSeconds: 0 },
      trustedExternalDomains: [],
      registrationOpen: false,
      submissionsOpen: false,
      adSources: { providers: [], consentTool: 'NONE' },
      analyticsCollecting: false,
      googleAnalyticsMeasurementId: null,
      features: { ratings: true, favorites: true, gameReports: true },
    });
    expect(await loadBrand()).toEqual({
      siteName: 'Zappyo Games',
      tagline: 'Play now',
      logoUrl: 'https://media.zappyo.games/media/logo.webp',
      iconUrl: null,
    });
  });

  it('falls back to the built-in defaults when the API cannot answer', async () => {
    vi.mocked(getPublicSettings).mockRejectedValue(new Error('down'));
    expect(await loadBrand()).toEqual({
      siteName: SETTINGS_DEFAULTS.general.siteName,
      tagline: SETTINGS_DEFAULTS.general.tagline,
      logoUrl: null,
      iconUrl: null,
    });
  });
});
