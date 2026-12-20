import { describe, expect, it } from 'vitest';

import { adCspSources, CONSENT_TOOL_CSP_SOURCES, PROVIDER_CSP_SOURCES } from './csp-sources.js';

describe('adCspSources', () => {
  it('adds nothing while no provider is on and no tool is chosen', () => {
    expect(adCspSources({ providers: [], consentTool: 'NONE' })).toEqual({
      scriptSources: [],
      frameSources: [],
      imageSources: [],
      connectSources: [],
    });
  });

  it('adds nothing for internal promotions, H5 Games Ads (inside the game) and the stub banner', () => {
    expect(
      adCspSources({ providers: ['internal_promo', 'h5_games_ads'], consentTool: 'STUB' }),
    ).toEqual(adCspSources({ providers: [], consentTool: 'NONE' }));
  });

  it('adds the AdSense hosts while AdSense is on, each once', () => {
    const sources = adCspSources({
      providers: ['adsense_display', 'internal_promo', 'adsense_display'],
      consentTool: 'NONE',
    });
    expect(sources).toEqual(PROVIDER_CSP_SOURCES.adsense_display);
    expect(sources.scriptSources).toContain('https://pagead2.googlesyndication.com');
  });

  it('adds exactly Cookiebot’s hosts while it is the chosen tool, with ads off (P8-FE-13)', () => {
    expect(adCspSources({ providers: [], consentTool: 'COOKIEBOT' })).toEqual({
      scriptSources: ['https://consent.cookiebot.com', 'https://consentcdn.cookiebot.com'],
      frameSources: ['https://consentcdn.cookiebot.com'],
      imageSources: ['https://imgsct.cookiebot.com', 'https://consentcdn.cookiebot.com'],
      connectSources: ['https://consent.cookiebot.com', 'https://consentcdn.cookiebot.com'],
    });
    for (const tool of ['NONE', 'STUB'] as const) {
      expect(adCspSources({ providers: [], consentTool: tool })).toEqual(
        adCspSources({ providers: [], consentTool: 'NONE' }),
      );
      expect(JSON.stringify(CONSENT_TOOL_CSP_SOURCES[tool])).not.toContain('cookiebot');
    }
  });

  it('adds Cookiebot’s hosts next to a provider’s, each once', () => {
    const sources = adCspSources({ providers: ['adsense_display'], consentTool: 'COOKIEBOT' });
    expect(sources.scriptSources).toEqual([
      ...PROVIDER_CSP_SOURCES.adsense_display.scriptSources,
      ...CONSENT_TOOL_CSP_SOURCES.COOKIEBOT.scriptSources,
    ]);
  });
});
