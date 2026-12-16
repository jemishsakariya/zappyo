import { describe, expect, it } from 'vitest';

import { adCspSources, PROVIDER_CSP_SOURCES } from './csp-sources.js';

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
});
