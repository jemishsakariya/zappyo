import { describe, expect, it } from 'vitest';

import { SETTINGS_DEFAULTS, SETTINGS_GROUPS } from '../settings/settings.schemas.js';
import {
  AD_PROVIDER_KEYS,
  providerSupportsFormat,
  SYSTEM_AD_PLACEMENTS,
  systemPlacementOf,
} from './ad-enums.js';
import {
  AdCampaignTargetSchema,
  campaignStatusAt,
  CreateAdCampaignBodySchema,
  CreateAdPlacementBodySchema,
  ListAdCampaignsQuerySchema,
} from './ad-inventory.schemas.js';
import {
  AD_PROVIDER_PUBLIC_CONFIG,
  AD_PROVIDER_PUBLIC_DEFAULTS,
  AdsenseSlotIdSchema,
  GooglePublisherIdSchema,
  missingProviderFields,
} from './ad-providers.schemas.js';
import { adReportMetrics, AdReportQuerySchema } from './ad-reports.schemas.js';
import {
  AdsSettingsSchema,
  COOKIEBOT_ID_REQUIRED_MESSAGE,
  ConsentSettingsSchema,
  SaveAdsSettingsBodySchema,
  SaveConsentSettingsBodySchema,
} from './ads-settings.js';
import { adsTxtProblems, AdsTxtSchema, googleAdsTxtLine, normalizeAdsTxt } from './ads-txt.js';

const MEDIA_ID = '01936f3e-7b1c-7cc2-9a40-1c2a3b4c5d6e';
const PLACEMENT_ID = '01936f3e-7b1c-7cc2-9a40-1c2a3b4c5d6f';

describe('providers', () => {
  it('serves display through AdSense and internal promotions, in-game breaks through H5 Games Ads', () => {
    expect(providerSupportsFormat('adsense_display', 'DISPLAY')).toBe(true);
    expect(providerSupportsFormat('adsense_display', 'REWARDED')).toBe(false);
    expect(providerSupportsFormat('h5_games_ads', 'INTERSTITIAL')).toBe(true);
    expect(providerSupportsFormat('h5_games_ads', 'DISPLAY')).toBe(false);
    expect(providerSupportsFormat('internal_promo', 'INTERSTITIAL')).toBe(false);
  });

  it('gives every provider defaults its own schema accepts', () => {
    for (const key of AD_PROVIDER_KEYS) {
      expect(
        AD_PROVIDER_PUBLIC_CONFIG[key].safeParse(AD_PROVIDER_PUBLIC_DEFAULTS[key]).success,
      ).toBe(true);
    }
  });

  it('accepts publisher ids as Google writes them and refuses others', () => {
    expect(GooglePublisherIdSchema.safeParse('ca-pub-1234567890123456').success).toBe(true);
    for (const bad of ['pub-1234567890123456', 'ca-pub-12ab', 'ca-pub-', '<script>']) {
      expect(GooglePublisherIdSchema.safeParse(bad).success).toBe(false);
    }
    expect(AdsenseSlotIdSchema.safeParse('1234567890').success).toBe(true);
    expect(AdsenseSlotIdSchema.safeParse('12345').success).toBe(false);
  });

  it('refuses unknown fields in a provider’s values', () => {
    const parsed = AD_PROVIDER_PUBLIC_CONFIG.adsense_display.safeParse({
      publisherId: 'ca-pub-1234567890123456',
      script: '<script>alert(1)</script>',
    });
    expect(parsed.success).toBe(false);
  });

  it('lists the fields a provider still needs before it can be switched on', () => {
    expect(missingProviderFields('adsense_display', { publisherId: null })).toEqual([
      'publisherId',
    ]);
    expect(
      missingProviderFields('adsense_display', { publisherId: 'ca-pub-1234567890123456' }),
    ).toEqual([]);
    expect(missingProviderFields('internal_promo', {})).toEqual([]);
  });
});

describe('placements', () => {
  it('seeds six system placements with the prototype’s sizes', () => {
    expect(SYSTEM_AD_PLACEMENTS.map((placement) => placement.key)).toEqual([
      'home_leaderboard',
      'category_infeed',
      'game_below_player',
      'game_sidebar',
      'blog_list_infeed',
      'blog_post_bottom',
    ]);
    expect(systemPlacementOf('category_infeed')?.sizes.phone).toEqual({ width: 300, height: 250 });
    expect(systemPlacementOf('nope')).toBeNull();
  });

  it('checks the key and the sizes of a new placement', () => {
    const body = {
      key: 'home_middle',
      name: 'Homepage middle',
      devices: ['DESKTOP', 'PHONE'],
      sizes: { desktop: { width: 728, height: 90 }, phone: { width: 320, height: 100 } },
    };
    expect(CreateAdPlacementBodySchema.safeParse(body).success).toBe(true);
    expect(CreateAdPlacementBodySchema.safeParse({ ...body, key: 'Home-Middle' }).success).toBe(
      false,
    );
    expect(
      CreateAdPlacementBodySchema.safeParse({
        ...body,
        sizes: { desktop: { width: 0, height: 90 }, phone: { width: 320, height: 100 } },
      }).success,
    ).toBe(false);
    expect(CreateAdPlacementBodySchema.safeParse({ ...body, devices: [] }).success).toBe(false);
  });
});

describe('campaigns', () => {
  const campaign = {
    kind: 'PROMO',
    name: 'Summer games',
    imageMediaId: MEDIA_ID,
    targetUrl: '/category/arcade',
    altText: 'Summer arcade games',
    startsAt: '2026-06-01T00:00:00.000Z',
    endsAt: '2026-07-01T00:00:00.000Z',
    priority: 10,
    isEnabled: true,
    placementIds: [PLACEMENT_ID],
  };

  it('leads to an https address or a path on our site, nothing else', () => {
    for (const good of ['https://example.com/offer', '/games/falling-stars', '/']) {
      expect(AdCampaignTargetSchema.safeParse(good).success).toBe(true);
    }
    for (const bad of [
      'http://example.com',
      '//evil.example',
      'javascript:alert(1)',
      'example.com',
      '/a b',
    ]) {
      expect(AdCampaignTargetSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('refuses an end that is not after the start', () => {
    expect(CreateAdCampaignBodySchema.safeParse(campaign).success).toBe(true);
    const parsed = CreateAdCampaignBodySchema.safeParse({ ...campaign, endsAt: campaign.startsAt });
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.path).toEqual(['endsAt']);
    expect(CreateAdCampaignBodySchema.safeParse({ ...campaign, endsAt: null }).success).toBe(true);
  });

  it('calculates the status from the dates and the switch', () => {
    const dates = { startsAt: new Date('2026-06-01'), endsAt: new Date('2026-07-01') };
    expect(campaignStatusAt({ ...dates, isEnabled: true }, new Date('2026-05-01'))).toBe(
      'SCHEDULED',
    );
    expect(campaignStatusAt({ ...dates, isEnabled: true }, new Date('2026-06-15'))).toBe('RUNNING');
    expect(campaignStatusAt({ ...dates, isEnabled: true }, new Date('2026-07-01'))).toBe('ENDED');
    expect(campaignStatusAt({ ...dates, isEnabled: false }, new Date('2026-06-15'))).toBe('OFF');
    expect(
      campaignStatusAt({ ...dates, endsAt: null, isEnabled: true }, new Date('2030-01-01')),
    ).toBe('RUNNING');
  });

  it('lists the newest start first unless asked otherwise, and filters by a known status', () => {
    expect(ListAdCampaignsQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 24,
      sort: '-startsAt',
    });
    expect(ListAdCampaignsQuerySchema.parse({ sort: 'priority', status: 'RUNNING' })).toMatchObject(
      { sort: 'priority', status: 'RUNNING' },
    );
    expect(ListAdCampaignsQuerySchema.safeParse({ sort: 'targetUrl' }).success).toBe(false);
    expect(ListAdCampaignsQuerySchema.safeParse({ status: 'PAUSED' }).success).toBe(false);
  });
});

describe('ads.txt', () => {
  it('accepts data lines, comments, blank lines and variables', () => {
    const text = [
      '# Zappyo',
      '',
      'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0',
      'example-exchange.com, 12345, RESELLER # a note',
      'contact=ads@example.com',
      'OWNERDOMAIN=zappyo.example',
    ].join('\n');
    expect(adsTxtProblems(text)).toEqual([]);
  });

  it('numbers the lines that break the format', () => {
    const problems = adsTxtProblems(
      ['google.com, pub-1, DIRECT', 'not a line', 'google.com, pub-1, FRIEND', 'colour=blue'].join(
        '\n',
      ),
    );
    expect(problems.map((problem) => problem.line)).toEqual([2, 3, 4]);
  });

  it('stores one newline at the end and no trailing spaces', () => {
    expect(normalizeAdsTxt('a.com, 1, DIRECT  \r\n\n\n')).toBe('a.com, 1, DIRECT\n');
    expect(normalizeAdsTxt('\n \n')).toBe('');
    expect(AdsTxtSchema.safeParse('a.com, 1, PARTNER').success).toBe(false);
  });

  it('suggests Google’s line from a publisher id', () => {
    expect(googleAdsTxtLine('ca-pub-1234567890123456')).toBe(
      'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0',
    );
  });
});

describe('settings', () => {
  it('registers the ads and consent groups with valid defaults', () => {
    expect(SETTINGS_GROUPS.ads.safeParse(SETTINGS_DEFAULTS.ads).success).toBe(true);
    expect(SETTINGS_GROUPS.consent.safeParse(SETTINGS_DEFAULTS.consent).success).toBe(true);
    expect(SETTINGS_DEFAULTS.ads.adsEnabled).toBe(true);
    expect(SETTINGS_DEFAULTS.ads.testMode).toBe(false);
  });

  it('refuses frequency limits below the safe minimum', () => {
    const body = {
      testMode: false,
      interstitialMinSeconds: 30,
      interstitialMaxPerSession: 6,
      preGameAdsEnabled: false,
      midGameAdsEnabled: true,
      updatedAt: null,
    };
    expect(SaveAdsSettingsBodySchema.safeParse(body).success).toBe(false);
    expect(
      SaveAdsSettingsBodySchema.safeParse({ ...body, interstitialMinSeconds: 60 }).success,
    ).toBe(true);
    expect(
      AdsSettingsSchema.safeParse({ ...SETTINGS_DEFAULTS.ads, interstitialMaxPerSession: 0 })
        .success,
    ).toBe(false);
  });
});

describe('consent tools (P8-BE-18)', () => {
  const DOMAIN_GROUP_ID = '3f2a8c1e-5b7d-4e9f-a1c2-6d8e0b4f7a93';
  const cookiebot = {
    requireConsent: true,
    tool: 'COOKIEBOT',
    toolId: DOMAIN_GROUP_ID,
    withoutConsent: 'NO_PROVIDER_ADS',
  } as const;

  /** The messages a value gets, on the tool id. */
  function toolIdMessages(value: Record<string, unknown>): string[] {
    const result = ConsentSettingsSchema.safeParse(value);
    return result.success
      ? []
      : result.error.issues
          .filter((issue) => issue.path.join('.') === 'toolId')
          .map((issue) => issue.message);
  }

  it('accepts Cookiebot with its Domain Group ID, in either case', () => {
    expect(ConsentSettingsSchema.parse(cookiebot)).toEqual(cookiebot);
    expect(
      ConsentSettingsSchema.safeParse({ ...cookiebot, toolId: DOMAIN_GROUP_ID.toUpperCase() })
        .success,
    ).toBe(true);
  });

  it('refuses Cookiebot without an id, or with an id that is not a UUID', () => {
    expect(toolIdMessages({ ...cookiebot, toolId: null })).toEqual([COOKIEBOT_ID_REQUIRED_MESSAGE]);
    expect(ConsentSettingsSchema.safeParse({ ...cookiebot, toolId: '' }).success).toBe(false);
    for (const wrong of ['site-id', '3f2a8c1e5b7d4e9fa1c26d8e0b4f7a93', `${DOMAIN_GROUP_ID}0`]) {
      expect(toolIdMessages({ ...cookiebot, toolId: wrong })).toEqual([
        'Enter the Domain Group ID as Cookiebot shows it, like 12345678-90ab-cdef-1234-567890abcdef.',
      ]);
    }
  });

  it('leaves the other tools as they were: no id needed, the id pattern still checked', () => {
    expect(
      ConsentSettingsSchema.safeParse({ ...cookiebot, tool: 'NONE', toolId: null }).success,
    ).toBe(true);
    expect(
      ConsentSettingsSchema.safeParse({ ...cookiebot, tool: 'STUB', toolId: 'site-1' }).success,
    ).toBe(true);
    expect(
      ConsentSettingsSchema.safeParse({ ...cookiebot, tool: 'STUB', toolId: 'site id!' }).success,
    ).toBe(false);
  });

  it('checks the save body the same way', () => {
    const body = { ...cookiebot, updatedAt: null };
    expect(SaveConsentSettingsBodySchema.safeParse(body).success).toBe(true);
    expect(SaveConsentSettingsBodySchema.safeParse({ ...body, toolId: null }).success).toBe(false);
    expect(SaveConsentSettingsBodySchema.safeParse({ ...body, toolId: 'abc' }).success).toBe(false);
  });

  it('is the group the settings engine checks', () => {
    expect(SETTINGS_GROUPS.consent.safeParse({ ...cookiebot, toolId: null }).success).toBe(false);
    expect(SETTINGS_GROUPS.consent.safeParse(cookiebot).success).toBe(true);
  });
});

describe('reports', () => {
  it('derives the rates from stored counts', () => {
    const metrics = adReportMetrics({
      adRequests: 1_000,
      impressions: 800,
      clicks: 8,
      estimatedEarningsMicros: 2_000_000,
    });
    expect(metrics.fillRate).toBe(0.8);
    expect(metrics.clickThroughRate).toBe(0.01);
    expect(metrics.cpmMicros).toBe(2_500_000);
    expect(metrics.rpmMicros).toBe(2_000_000);
  });

  it('gives no rate when its divisor is zero', () => {
    const metrics = adReportMetrics({
      adRequests: 0,
      impressions: 0,
      clicks: 0,
      estimatedEarningsMicros: 0,
    });
    expect([
      metrics.fillRate,
      metrics.clickThroughRate,
      metrics.cpmMicros,
      metrics.rpmMicros,
    ]).toEqual([null, null, null, null]);
  });

  it('checks the date range', () => {
    expect(AdReportQuerySchema.safeParse({ from: '2026-01-02', to: '2026-01-01' }).success).toBe(
      false,
    );
    expect(AdReportQuerySchema.safeParse({ from: '2025-01-01', to: '2026-06-01' }).success).toBe(
      false,
    );
    expect(AdReportQuerySchema.safeParse({ from: '2026-01-01', to: '2026-01-31' }).success).toBe(
      true,
    );
  });
});
