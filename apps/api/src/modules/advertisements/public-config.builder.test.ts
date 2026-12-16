import {
  ADS_OFF_CONFIG,
  ADS_SETTINGS_DEFAULTS,
  CONSENT_SETTINGS_DEFAULTS,
  PublicAdsConfigSchema,
  type AdsSettings,
} from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  buildPublicAdsConfig,
  type AdsConfigSource,
  type ConfigCampaign,
  type ConfigPlacement,
  type ConfigProvider,
} from './public-config.builder.js';

const NOW = new Date('2026-12-16T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const PUBLISHER = 'ca-pub-1234567890123456';

const SIZES = { desktop: { width: 728, height: 90 }, phone: { width: 320, height: 100 } };

function provider(key: ConfigProvider['key'], overrides: Partial<ConfigProvider> = {}) {
  return {
    key,
    isEnabled: true,
    publisherId: key === 'internal_promo' ? null : PUBLISHER,
    adChannelId: null,
    ...overrides,
  };
}

function campaign(overrides: Partial<ConfigCampaign> = {}): ConfigCampaign {
  return {
    id: 'campaign-1',
    kind: 'PROMO',
    isEnabled: true,
    startsAt: new Date(NOW.getTime() - HOUR),
    endsAt: new Date(NOW.getTime() + HOUR),
    priority: 10,
    altText: 'Play Rocket Run',
    targetUrl: '/games/rocket-run',
    image: { url: 'https://assets.zappyo.test/media/a/w728.webp', width: 728, height: 90 },
    ...overrides,
  };
}

function placement(overrides: Partial<ConfigPlacement> = {}): ConfigPlacement {
  return {
    key: 'game_below_player',
    isEnabled: true,
    pageTypes: ['game'],
    devices: ['DESKTOP', 'PHONE'],
    sizes: SIZES,
    filledBy: 'adsense_display',
    unit: { provider: 'adsense_display', providerUnitId: '1234567890', isEnabled: true },
    campaigns: [],
    ...overrides,
  };
}

function source(
  overrides: Partial<Omit<AdsConfigSource, 'ads'>> & { ads?: Partial<AdsSettings> } = {},
): AdsConfigSource {
  const { ads, ...rest } = overrides;
  return {
    ads: { ...ADS_SETTINGS_DEFAULTS, ...ads },
    consent: CONSENT_SETTINGS_DEFAULTS,
    providers: [provider('internal_promo'), provider('adsense_display'), provider('h5_games_ads')],
    placements: [placement()],
    units: [],
    now: NOW,
    ...rest,
  };
}

function build(overrides: Parameters<typeof source>[0] = {}) {
  // Every answer must match the public contract.
  return PublicAdsConfigSchema.parse(buildPublicAdsConfig(source(overrides)));
}

describe('buildPublicAdsConfig', () => {
  it('lists an enabled AdSense placement with its unit id, and the enabled providers with their ids', () => {
    const config = build({
      providers: [
        provider('internal_promo'),
        provider('adsense_display'),
        provider('h5_games_ads', { adChannelId: '42' }),
      ],
    });
    expect(config.isEnabled).toBe(true);
    expect(config.placements).toEqual([
      {
        key: 'game_below_player',
        pageTypes: ['game'],
        devices: ['DESKTOP', 'PHONE'],
        sizes: SIZES,
        filledBy: 'adsense_display',
        unitId: '1234567890',
        campaigns: [],
      },
    ]);
    expect(config.providers).toEqual([
      { key: 'internal_promo', publisherId: null, adChannelId: null },
      { key: 'adsense_display', publisherId: PUBLISHER, adChannelId: null },
      { key: 'h5_games_ads', publisherId: PUBLISHER, adChannelId: '42' },
    ]);
  });

  it('leaves out a provider that is off, and the placements only it fills', () => {
    const config = build({
      providers: [provider('internal_promo'), provider('adsense_display', { isEnabled: false })],
    });
    expect(config.providers.map((each) => each.key)).toEqual(['internal_promo']);
    expect(config.placements).toEqual([]);
  });

  it('leaves out a placement that is off', () => {
    expect(build({ placements: [placement({ isEnabled: false })] }).placements).toEqual([]);
  });

  it('leaves out an AdSense placement with no unit, a disabled unit or no publisher id', () => {
    expect(build({ placements: [placement({ unit: null })] }).placements).toEqual([]);
    expect(
      build({
        placements: [
          placement({
            unit: { provider: 'adsense_display', providerUnitId: '1234567890', isEnabled: false },
          }),
        ],
      }).placements,
    ).toEqual([]);
    expect(
      build({ providers: [provider('adsense_display', { publisherId: null })] }).placements,
    ).toEqual([]);
  });

  it('leaves out a placement nothing fills', () => {
    expect(build({ placements: [placement({ filledBy: null })] }).placements).toEqual([]);
  });

  it('fills an internal placement with the campaigns that have not ended, highest priority first', () => {
    const later = campaign({
      id: 'later',
      priority: 5,
      startsAt: new Date(NOW.getTime() + HOUR),
      endsAt: null,
    });
    const top = campaign({ id: 'top', priority: 50, kind: 'SPONSOR' });
    const config = build({
      placements: [
        placement({
          key: 'home_leaderboard',
          filledBy: 'internal_promo',
          unit: null,
          campaigns: [
            later,
            top,
            campaign({ id: 'ended', endsAt: new Date(NOW.getTime() - 1) }),
            campaign({ id: 'off', isEnabled: false }),
            campaign({ id: 'no-image', image: null }),
          ],
        }),
      ],
    });
    const [only] = config.placements;
    expect(only?.unitId).toBeNull();
    expect(only?.campaigns.map((each) => each.id)).toEqual(['top', 'later']);
    // A scheduled campaign comes with its dates: the website shows it only between them.
    expect(only?.campaigns[1]).toMatchObject({
      startsAt: later.startsAt.toISOString(),
      endsAt: null,
    });
    expect(only?.campaigns[0]).toMatchObject({
      kind: 'SPONSOR',
      imageUrl: 'https://assets.zappyo.test/media/a/w728.webp',
      imageWidth: 728,
      imageHeight: 90,
      altText: 'Play Rocket Run',
      targetUrl: '/games/rocket-run',
    });
  });

  it('leaves out an internal placement whose campaigns all ended or are off', () => {
    const config = build({
      placements: [
        placement({
          filledBy: 'internal_promo',
          unit: null,
          campaigns: [
            campaign({ id: 'ended', endsAt: NOW }),
            campaign({ id: 'off', isEnabled: false }),
          ],
        }),
      ],
    });
    expect(config.placements).toEqual([]);
  });

  it('leaves out an internal placement while internal promotions are off', () => {
    const config = build({
      providers: [provider('internal_promo', { isEnabled: false }), provider('adsense_display')],
      placements: [placement({ filledBy: 'internal_promo', unit: null, campaigns: [campaign()] })],
    });
    expect(config.placements).toEqual([]);
  });

  it('answers exactly the switched-off configuration while ads are off, keeping the consent settings', () => {
    const consent = {
      requireConsent: true,
      tool: 'STUB' as const,
      toolId: 'site-1',
      withoutConsent: 'NON_PERSONALISED' as const,
    };
    const config = buildPublicAdsConfig({
      ...source({ ads: { adsEnabled: false, testMode: true } }),
      consent,
    });
    expect(config).toEqual({ ...ADS_OFF_CONFIG, consent });
  });

  it('lists every enabled placement in test mode, even one nothing fills, and offers both in-game formats', () => {
    const config = build({
      ads: { testMode: true },
      providers: [],
      placements: [
        placement({ key: 'a', filledBy: null, unit: null }),
        placement({ key: 'b', filledBy: 'internal_promo', unit: null }),
        placement({ key: 'c', isEnabled: false }),
      ],
    });
    expect(config.testMode).toBe(true);
    expect(config.placements.map((each) => [each.key, each.filledBy])).toEqual([
      ['a', null],
      ['b', 'internal_promo'],
    ]);
    expect(config.inGame.formats).toEqual(['INTERSTITIAL', 'REWARDED']);
    expect(config.inGame.provider).toBeNull();
  });

  it('offers the in-game formats of the enabled H5 Games Ads units', () => {
    const units = [
      { provider: 'h5_games_ads' as const, format: 'REWARDED' as const, isEnabled: true },
      { provider: 'h5_games_ads' as const, format: 'INTERSTITIAL' as const, isEnabled: false },
      { provider: 'adsense_display' as const, format: 'DISPLAY' as const, isEnabled: true },
    ];
    const config = build({ units, ads: { interstitialMinSeconds: 240 } });
    expect(config.inGame).toEqual({
      formats: ['REWARDED'],
      provider: 'h5_games_ads',
      preGameAdsEnabled: false,
      midGameAdsEnabled: true,
      interstitialMinSeconds: 240,
      interstitialMaxPerSession: ADS_SETTINGS_DEFAULTS.interstitialMaxPerSession,
    });
  });

  it('offers no in-game format while H5 Games Ads is off, has no publisher id, or no break is allowed', () => {
    const units = [
      { provider: 'h5_games_ads' as const, format: 'INTERSTITIAL' as const, isEnabled: true },
    ];
    const off = build({ units, providers: [provider('h5_games_ads', { isEnabled: false })] });
    const noId = build({ units, providers: [provider('h5_games_ads', { publisherId: null })] });
    const noBreaks = build({
      units,
      ads: { preGameAdsEnabled: false, midGameAdsEnabled: false },
    });
    for (const config of [off, noId, noBreaks]) {
      expect(config.inGame.formats).toEqual([]);
      expect(config.inGame.provider).toBeNull();
    }
    expect(
      build({ units, ads: { preGameAdsEnabled: true, midGameAdsEnabled: false } }).inGame,
    ).toMatchObject({ formats: ['INTERSTITIAL'], provider: 'h5_games_ads' });
  });
});
