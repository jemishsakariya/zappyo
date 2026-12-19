import { describe, expect, it } from 'vitest';

import {
  AD_IDS,
  sampleAdCampaign,
  sampleAdPlacement,
  sampleAdPlacements,
  sampleAdProvider,
  sampleAdProviders,
  sampleAdsSettings,
  sampleAdsTxt,
  sampleConsentSettings,
  SUGGESTED_LINE,
} from '@/test/ads-samples';

import { adRulesBodyOf, AdRulesFormSchema, gapText } from './ad-rules-form';
import {
  adsTxtBodyOf,
  AdsTxtFormSchema,
  isEmptyAdsTxt,
  missingLines,
  withLine,
} from './ads-txt-form';
import {
  campaignOverlaps,
  CampaignFormSchema,
  campaignValuesOf,
  overlapMessage,
} from './campaign-form';
import { consentBodyOf, ConsentFormSchema } from './consent-form';
import { fillerOptions, placementFormSchema, placementValuesOf } from './placement-form';
import {
  missingFieldsMessage,
  providerBodyOf,
  providerFormSchema,
  providerValuesOf,
} from './provider-form';
import { formatOptions, placementOptions, unitIdProblem, UnitFormSchema } from './unit-form';
import { pageOfAll } from './whole-list';

const NOW = new Date('2026-12-16T12:00:00.000Z');

describe('the provider form', () => {
  it('refuses a malformed publisher id with the provider’s own message', () => {
    const schema = providerFormSchema('adsense_display');
    const result = schema.safeParse({
      isEnabled: false,
      publicConfig: { publisherId: 'pub-123' },
      secrets: { reportingRefreshToken: '' },
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toEqual([
      'publicConfig.publisherId',
    ]);
  });

  it('refuses switching on while a required field is empty, naming it', () => {
    const result = providerFormSchema('adsense_display').safeParse({
      isEnabled: true,
      publicConfig: { publisherId: '' },
      secrets: {},
    });
    expect(result.error?.issues.map((issue) => [issue.path.join('.'), issue.message])).toEqual([
      ['isEnabled', 'Fill in the publisher id first: the provider cannot be turned on without it.'],
    ]);
    expect(missingFieldsMessage('h5_games_ads', ['publisherId', 'adChannelId'])).toBe(
      'Fill in the publisher id and the custom channel id first: the provider cannot be turned on without them.',
    );
  });

  it('starts secrets empty and sends only the ones typed, with empty boxes as null', () => {
    const provider = sampleAdProvider({
      publicConfig: { publisherId: 'ca-pub-1234567890123456' },
      secrets: { reportingRefreshToken: { isSet: true } },
    });
    const values = providerValuesOf(provider);
    expect(values.secrets).toEqual({ reportingRefreshToken: '' });
    expect(providerBodyOf(provider, values)).toEqual({
      isEnabled: false,
      publicConfig: { publisherId: 'ca-pub-1234567890123456' },
      updatedAt: provider.updatedAt,
    });
    expect(
      providerBodyOf(provider, {
        ...values,
        publicConfig: { publisherId: ' ' },
        secrets: { reportingRefreshToken: ' new-token ' },
      }),
    ).toEqual({
      isEnabled: false,
      publicConfig: { publisherId: null },
      secrets: { reportingRefreshToken: 'new-token' },
      updatedAt: provider.updatedAt,
    });
  });
});

describe('the placement form', () => {
  it('offers a provider that is off only as a disabled choice, unless it already fills the placement', () => {
    const providers = sampleAdProviders();
    expect(fillerOptions(providers, null)).toEqual([
      { value: 'internal_promo', label: 'Internal promotions', disabled: false },
      { value: 'adsense_display', label: 'AdSense display (off)', disabled: true },
    ]);
    expect(fillerOptions(providers, 'adsense_display')[1]?.disabled).toBe(false);
  });

  it('refuses a provider that is off and a malformed key for a new placement', () => {
    const schema = placementFormSchema({
      isNew: true,
      enabledProviders: new Set(['internal_promo']),
      savedFilledBy: null,
    });
    const result = schema.safeParse({
      ...placementValuesOf(sampleAdPlacement()),
      key: 'Home Banner',
      filledBy: 'adsense_display',
    });
    expect(result.error?.issues.map((issue) => issue.path.join('.')).sort()).toEqual([
      'filledBy',
      'key',
    ]);
  });
});

describe('the ad unit form', () => {
  it('checks the unit id by provider', () => {
    expect(unitIdProblem('adsense_display', '')).toBe(
      'Use the ad unit id as AdSense shows it: 10 digits.',
    );
    expect(unitIdProblem('adsense_display', '12345')).not.toBeNull();
    expect(unitIdProblem('adsense_display', '1234567890')).toBeNull();
    expect(unitIdProblem('h5_games_ads', '')).toBeNull();
    expect(unitIdProblem('h5_games_ads', 'abc')).not.toBeNull();
  });

  it('offers only the formats a provider serves, and placements only to display units', () => {
    expect(formatOptions('adsense_display').map((option) => option.value)).toEqual(['DISPLAY']);
    expect(formatOptions('h5_games_ads').map((option) => option.value)).toEqual([
      'INTERSTITIAL',
      'REWARDED',
    ]);
    const placements = [
      ...sampleAdPlacements(),
      sampleAdPlacement({
        id: AD_IDS.custom,
        key: 'home_banner_2',
        name: 'Second banner',
        filledBy: 'adsense_display',
        unit: { id: 'other', name: 'Other', providerUnitId: '1111111111', isEnabled: true },
      }),
    ];
    // Filled by our own promotions, empty, and taken by another unit: only the empty one is offered.
    expect(placementOptions(placements, 'adsense_display', 'DISPLAY', null)).toEqual([
      { value: AD_IDS.belowPlayer, label: 'Below the player' },
    ]);
    expect(placementOptions(placements, 'h5_games_ads', 'INTERSTITIAL', null)).toEqual([]);
  });

  it('refuses a pair that cannot work', () => {
    const result = UnitFormSchema.safeParse({
      provider: 'adsense_display',
      format: 'REWARDED',
      name: 'Unit',
      providerUnitId: '1234567890',
      placementId: AD_IDS.belowPlayer,
      isEnabled: true,
    });
    expect(result.error?.issues.map((issue) => issue.path.join('.')).sort()).toEqual([
      'format',
      'placementId',
    ]);
  });
});

describe('the campaign form', () => {
  it('asks for an end after the start and a safe target', () => {
    const values = {
      ...campaignValuesOf(sampleAdCampaign()),
      endsAt: '2026-11-30T00:00:00.000Z',
      targetUrl: 'http://example.com',
    };
    const result = CampaignFormSchema.safeParse(values);
    expect(result.error?.issues.map((issue) => [issue.path.join('.'), issue.message])).toEqual([
      ['targetUrl', 'Use an https:// address or a path on this site that starts with /.'],
      ['endsAt', 'The end must be after the start.'],
    ]);
  });

  it('finds a campaign running in the same placement at the same time, and names the rule', () => {
    const running = sampleAdCampaign();
    const ended = sampleAdCampaign({
      id: AD_IDS.otherCampaign,
      name: 'Autumn',
      startsAt: '2026-10-01T00:00:00.000Z',
      endsAt: '2026-11-01T00:00:00.000Z',
    });
    const draft = {
      startsAt: '2026-12-20T00:00:00.000Z',
      endsAt: null,
      isEnabled: true,
      placementIds: [AD_IDS.leaderboard],
    };
    const overlaps = campaignOverlaps(draft, [running, ended], sampleAdPlacements(), null, NOW);
    expect(overlaps).toEqual([
      { placementName: 'Homepage leaderboard', otherName: 'Winter games', otherPriority: 10 },
    ]);
    const [overlap] = overlaps;
    if (overlap === undefined) {
      throw new Error('An overlap was expected.');
    }
    expect(overlapMessage(overlap, 20)).toBe(
      '“Winter games” also runs on Homepage leaderboard at the same time. The one with the higher priority shows: This campaign (priority 20).',
    );
    expect(overlapMessage(overlap, 10)).toContain('Both have priority 10');
    // The campaign itself is never its own overlap.
    expect(campaignOverlaps(draft, [running], [], running.id, NOW)).toEqual([]);
  });
});

describe('the ad rules form', () => {
  it('keeps the safe minimums with a reason', () => {
    const result = AdRulesFormSchema.safeParse({
      ...sampleAdsSettings(),
      interstitialMinSeconds: 30,
      interstitialMaxPerSession: 25,
    });
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      'Leave at least 60 seconds between interstitials, so players are not shown one ad after another.',
      'Allow at most 20 interstitials in one visit.',
    ]);
    expect(gapText(180)).toBe('3 minutes');
    expect(gapText(90)).toBe('1 minute 30 seconds');
    expect(gapText(45)).toBe('45 seconds');
  });

  it('sends the version it loaded', () => {
    const loaded = sampleAdsSettings();
    const { updatedAt: _updatedAt, ...values } = loaded;
    expect(adRulesBodyOf(values, loaded)).toEqual(loaded);
  });
});

describe('the ads.txt form', () => {
  it('stops the save while a line is broken, and saves the normalised text', () => {
    expect(
      AdsTxtFormSchema.safeParse({ content: 'bad line\nalso bad' }).error?.issues[0]?.message,
    ).toBe('Fix the 2 lines listed below first.');
    expect(adsTxtBodyOf({ content: 'example.com, 1, DIRECT   \n\n' }, sampleAdsTxt())).toEqual({
      content: 'example.com, 1, DIRECT\n',
      updatedAt: sampleAdsTxt().updatedAt,
    });
  });

  it('counts a file of comments as empty, and adds a missing suggested line once', () => {
    expect(isEmptyAdsTxt('# only a comment\n\n')).toBe(true);
    expect(isEmptyAdsTxt('example.com, 1, DIRECT')).toBe(false);
    const text = 'example.com, 1, DIRECT';
    expect(missingLines(text, [SUGGESTED_LINE])).toEqual([SUGGESTED_LINE]);
    const added = withLine(text, SUGGESTED_LINE);
    expect(added).toBe(`example.com, 1, DIRECT\n${SUGGESTED_LINE}\n`);
    expect(missingLines(added.toUpperCase(), [SUGGESTED_LINE])).toEqual([]);
  });
});

describe('the consent form', () => {
  it('checks the tool id pattern, and sends no id without a tool', () => {
    expect(
      ConsentFormSchema.safeParse({
        requireConsent: true,
        tool: 'STUB',
        toolId: 'site id!',
        withoutConsent: 'NO_PROVIDER_ADS',
      }).success,
    ).toBe(false);
    const loaded = sampleConsentSettings();
    expect(
      consentBodyOf(
        { requireConsent: true, tool: 'NONE', toolId: 'kept', withoutConsent: 'NON_PERSONALISED' },
        loaded,
      ),
    ).toEqual({
      requireConsent: true,
      tool: 'NONE',
      toolId: null,
      withoutConsent: 'NON_PERSONALISED',
      updatedAt: loaded.updatedAt,
    });
  });
});

describe('the consent form with Cookiebot (P8-AD-17)', () => {
  const DOMAIN_GROUP_ID = '3f2a8c1e-5b7d-4e9f-a1c2-6d8e0b4f7a93';
  const values = {
    requireConsent: true,
    tool: 'COOKIEBOT',
    toolId: DOMAIN_GROUP_ID,
    withoutConsent: 'NO_PROVIDER_ADS',
  } as const;

  /** The form's message on the id, if any. */
  function toolIdMessage(toolId: string): string | undefined {
    const result = ConsentFormSchema.safeParse({ ...values, toolId });
    return result.success
      ? undefined
      : result.error.issues.find((issue) => issue.path[0] === 'toolId')?.message;
  }

  it('needs the Domain Group ID, a UUID', () => {
    expect(toolIdMessage(DOMAIN_GROUP_ID)).toBeUndefined();
    expect(toolIdMessage(`  ${DOMAIN_GROUP_ID}  `)).toBeUndefined();
    expect(toolIdMessage('')).toBe('Enter the Domain Group ID Cookiebot gave this website.');
    expect(toolIdMessage('site-id')).toBe(
      'Enter the Domain Group ID as Cookiebot shows it, like 12345678-90ab-cdef-1234-567890abcdef.',
    );
  });

  it('sends the id with Cookiebot, trimmed', () => {
    const loaded = sampleConsentSettings();
    expect(consentBodyOf({ ...values, toolId: ` ${DOMAIN_GROUP_ID} ` }, loaded)).toEqual({
      ...values,
      updatedAt: loaded.updatedAt,
    });
  });
});

describe('a page of a whole list', () => {
  it('slices the list and counts the pages', () => {
    const items = ['a', 'b', 'c', 'd', 'e'];
    expect(pageOfAll(items, { page: 2, pageSize: 2 })).toEqual({
      data: ['c', 'd'],
      meta: { page: 2, pageSize: 2, total: 5, totalPages: 3 },
    });
  });
});
