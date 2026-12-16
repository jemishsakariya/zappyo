import { describe, expect, it } from 'vitest';

import type { PublicAdCampaign, PublicAdPlacement, PublicAdsConfig } from '@zappyo/validation';

import { decideAdSlot, needsConsent, type AdSlotDecisionInput } from './ad-slot-decision';

const NOW = new Date('2026-12-16T12:00:00.000Z');

const PROMO: PublicAdCampaign = {
  id: 'promo-1',
  kind: 'PROMO',
  imageUrl: 'https://media.zappyo.test/promo.webp',
  imageWidth: 728,
  imageHeight: 90,
  altText: 'New puzzle games',
  targetUrl: '/category/puzzle',
  startsAt: '2026-12-01T00:00:00.000Z',
  endsAt: '2026-12-31T00:00:00.000Z',
  priority: 1,
};

const BELOW_PLAYER: PublicAdPlacement = {
  key: 'game_below_player',
  pageTypes: ['game'],
  devices: ['DESKTOP', 'PHONE'],
  sizes: { desktop: { width: 728, height: 90 }, phone: { width: 320, height: 100 } },
  filledBy: 'adsense_display',
  unitId: '1234567890',
  campaigns: [],
};

const HOME_PROMO: PublicAdPlacement = {
  key: 'home_leaderboard',
  pageTypes: ['home'],
  devices: ['DESKTOP'],
  sizes: { desktop: { width: 728, height: 90 }, phone: { width: 320, height: 100 } },
  filledBy: 'internal_promo',
  unitId: null,
  campaigns: [PROMO],
};

const CONFIG: PublicAdsConfig = {
  isEnabled: true,
  testMode: false,
  providers: [
    { key: 'adsense_display', publisherId: 'ca-pub-1234567890123456', adChannelId: null },
    { key: 'internal_promo', publisherId: null, adChannelId: null },
  ],
  placements: [BELOW_PLAYER, HOME_PROMO],
  inGame: {
    formats: [],
    provider: null,
    preGameAdsEnabled: false,
    midGameAdsEnabled: true,
    interstitialMinSeconds: 180,
    interstitialMaxPerSession: 6,
  },
  consent: { requireConsent: true, tool: 'STUB', toolId: null, withoutConsent: 'NON_PERSONALISED' },
};

const GAME_PAGE: AdSlotDecisionInput = {
  config: CONFIG,
  pageType: 'game',
  game: { isAdsEnabled: true, ageClassification: 'ALL_AGES' },
  placementKey: 'game_below_player',
  now: NOW,
};

/** The game page's slot with one change to the configuration or the input. */
function decide(changes: Partial<AdSlotDecisionInput> = {}, config: Partial<PublicAdsConfig> = {}) {
  return decideAdSlot({ ...GAME_PAGE, ...changes, config: { ...CONFIG, ...config } });
}

describe('decideAdSlot', () => {
  it('renders an enabled AdSense placement with its unit, sizes and devices', () => {
    expect(decide()).toEqual({
      render: true,
      placementKey: 'game_below_player',
      provider: 'adsense_display',
      unitId: '1234567890',
      campaign: null,
      sizes: BELOW_PLAYER.sizes,
      devices: ['DESKTOP', 'PHONE'],
      isChildDirected: false,
      isTestMode: false,
    });
  });

  it('renders an internal promo placement with the campaign running now', () => {
    const decision = decide({ pageType: 'home', game: null, placementKey: 'home_leaderboard' });
    expect(decision).toMatchObject({
      render: true,
      provider: 'internal_promo',
      campaign: PROMO,
      devices: ['DESKTOP'],
    });
  });

  describe('one switch at a time', () => {
    it('emergency off: nothing renders', () => {
      expect(decide({}, { isEnabled: false })).toEqual({ render: false, reason: 'ads-off' });
    });

    it('provider off: its placements render nothing', () => {
      const promoOnly = [{ key: 'internal_promo' as const, publisherId: null, adChannelId: null }];
      expect(decide({}, { providers: promoOnly })).toEqual({
        render: false,
        reason: 'provider-off',
      });
      const unfilled = { ...BELOW_PLAYER, filledBy: null };
      expect(decide({}, { placements: [unfilled] })).toEqual({
        render: false,
        reason: 'provider-off',
      });
    });

    it('placement off (not listed): nothing renders', () => {
      expect(decide({ placementKey: 'game_sidebar' })).toEqual({
        render: false,
        reason: 'placement-off',
      });
    });

    it('page rule: not on a page type the placement does not list', () => {
      expect(decide({ pageType: 'category', game: null })).toEqual({
        render: false,
        reason: 'page-type',
      });
    });

    it('device rule: a placement with no device renders nothing', () => {
      const nowhere = { ...BELOW_PLAYER, devices: [] };
      expect(decide({}, { placements: [nowhere] })).toEqual({ render: false, reason: 'no-device' });
    });

    it('per-game ads off: nothing on that game’s page', () => {
      expect(decide({ game: { isAdsEnabled: false, ageClassification: 'ALL_AGES' } })).toEqual({
        render: false,
        reason: 'game-ads-off',
      });
    });

    it('campaign dates: nothing outside them', () => {
      const home = { pageType: 'home' as const, game: null, placementKey: 'home_leaderboard' };
      expect(decide({ ...home, now: new Date('2026-12-31T00:00:00.000Z') })).toEqual({
        render: false,
        reason: 'no-campaign',
      });
      expect(decide({ ...home, now: new Date('2026-11-30T23:59:59.000Z') })).toEqual({
        render: false,
        reason: 'no-campaign',
      });
    });

    it('an AdSense placement without a unit renders nothing', () => {
      const noUnit = { ...BELOW_PLAYER, unitId: null };
      expect(decide({}, { placements: [noUnit] })).toEqual({ render: false, reason: 'no-unit' });
    });
  });

  describe('consent', () => {
    const NO_TOOL: Partial<PublicAdsConfig> = {
      consent: {
        requireConsent: true,
        tool: 'NONE',
        toolId: null,
        withoutConsent: 'NON_PERSONALISED',
      },
    };

    it('draws no AdSense slot while consent is required and no consent tool is chosen', () => {
      expect(decide({}, NO_TOOL)).toEqual({ render: false, reason: 'no-consent-tool' });
    });

    it('draws the AdSense slot when consent is not required, even without a tool', () => {
      const notRequired = {
        consent: { ...CONFIG.consent, requireConsent: false, tool: 'NONE' as const },
      };
      expect(decide({}, notRequired)).toMatchObject({ render: true });
    });

    it('draws house promotions and test ads without a tool: they track nothing', () => {
      const home = { pageType: 'home' as const, game: null, placementKey: 'home_leaderboard' };
      expect(decide(home, NO_TOOL)).toMatchObject({ render: true, provider: 'internal_promo' });
      expect(decide({}, { ...NO_TOOL, testMode: true })).toMatchObject({
        render: true,
        provider: 'test',
      });
      expect(needsConsent('adsense_display')).toBe(true);
      expect(needsConsent('test')).toBe(false);
    });
  });

  describe('the order: the first "off" wins', () => {
    const everythingOff: Partial<PublicAdsConfig> = {
      providers: [],
      placements: [{ ...BELOW_PLAYER, pageTypes: ['home'], devices: [], unitId: null }],
    };
    const gameOff = { game: { isAdsEnabled: false, ageClassification: 'ALL_AGES' as const } };

    it('reports each switch only once every earlier one is on', () => {
      expect(decide(gameOff, { ...everythingOff, isEnabled: false }).render).toBe(false);
      expect(decide(gameOff, { ...everythingOff, isEnabled: false })).toMatchObject({
        reason: 'ads-off',
      });
      expect(decide(gameOff, everythingOff)).toMatchObject({ reason: 'provider-off' });
      expect(decide(gameOff, { ...everythingOff, providers: CONFIG.providers })).toMatchObject({
        reason: 'page-type',
      });
      expect(
        decide(gameOff, {
          providers: CONFIG.providers,
          placements: [{ ...BELOW_PLAYER, devices: [], unitId: null }],
        }),
      ).toMatchObject({ reason: 'no-device' });
      expect(decide(gameOff, { placements: [{ ...BELOW_PLAYER, unitId: null }] })).toMatchObject({
        reason: 'game-ads-off',
      });
      expect(decide({}, { placements: [{ ...BELOW_PLAYER, unitId: null }] })).toMatchObject({
        reason: 'no-unit',
      });
    });
  });

  describe('test mode', () => {
    it('forces the test provider, never the real one, with no unit', () => {
      expect(decide({}, { testMode: true })).toMatchObject({
        render: true,
        provider: 'test',
        unitId: null,
        isTestMode: true,
      });
    });

    it('draws every enabled placement, even one without a provider, unit or running campaign', () => {
      const bare = { ...BELOW_PLAYER, filledBy: null, unitId: null };
      expect(decide({}, { testMode: true, providers: [], placements: [bare] })).toMatchObject({
        render: true,
        provider: 'test',
      });
      const home = { pageType: 'home' as const, game: null, placementKey: 'home_leaderboard' };
      expect(decide({ ...home, now: new Date('2027-01-01') }, { testMode: true })).toMatchObject({
        render: true,
        provider: 'test',
        campaign: null,
      });
    });

    it('still obeys the emergency switch, the page rules and the per-game switch', () => {
      expect(decide({}, { testMode: true, isEnabled: false })).toMatchObject({ render: false });
      expect(decide({ pageType: 'home', game: null }, { testMode: true })).toMatchObject({
        reason: 'page-type',
      });
      expect(
        decide(
          { game: { isAdsEnabled: false, ageClassification: 'ALL_AGES' } },
          { testMode: true },
        ),
      ).toMatchObject({ reason: 'game-ads-off' });
    });
  });

  describe('child-directed pages', () => {
    it('marks the slot of a child-directed game', () => {
      const game = { isAdsEnabled: true, ageClassification: 'CHILD_DIRECTED' as const };
      expect(decide({ game })).toMatchObject({ render: true, isChildDirected: true });
    });

    it('marks every slot of a child-directed site', () => {
      expect(
        decide({
          pageType: 'home',
          game: null,
          placementKey: 'home_leaderboard',
          isSiteChildDirected: true,
        }),
      ).toMatchObject({ render: true, isChildDirected: true });
    });
  });
});
