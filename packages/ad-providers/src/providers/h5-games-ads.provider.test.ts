import { describe, expect, it, vi } from 'vitest';

import { breakRequest, freshPage, slotRequest } from '../ad.test-helpers.js';
import { FULL_CONSENT, NO_CONSENT } from '../consent.js';
import {
  adBreakOutcomeOf,
  createH5GamesAdsProvider,
  H5GamesAdsConfigSchema,
  type AdBreakParams,
  type AdConfigParams,
  type AdPlacementApi,
} from './h5-games-ads.provider.js';

const PUBLISHER_ID = 'ca-pub-1234567890123456';

/**
 * A mocked Ad Placement API: it records every call, and `adBreak` plays the callbacks a test gives it in
 * order, as Google's API calls them.
 */
function mockPlacementApi(play: (params: AdBreakParams) => void = () => undefined) {
  const breaks: AdBreakParams[] = [];
  const configs: AdConfigParams[] = [];
  const api: AdPlacementApi = {
    adBreak: (params) => {
      breaks.push(params);
      play(params);
    },
    adConfig: (params) => {
      configs.push(params);
      params.onReady?.();
    },
  };
  return { api, breaks, configs };
}

/** An H5 adapter on a page of its own, loaded with its script and a mocked API. */
async function setUp(
  play?: (params: AdBreakParams) => void,
  hooks: { onAdStart?: () => void; onAdEnd?: () => void } = {},
) {
  const page = freshPage();
  const mock = mockPlacementApi(play);
  const provider = createH5GamesAdsProvider({
    document: page.document,
    placementApi: mock.api,
    ...hooks,
  });
  const loading = provider.load({ publisherId: PUBLISHER_ID }, FULL_CONSENT);
  page.document.querySelector('script')?.dispatchEvent(new Event('load'));
  const loaded = await loading;
  return { ...page, ...mock, provider, loaded };
}

const viewed = { breakStatus: 'viewed' };

describe('the H5 Games Ads provider', () => {
  it('validates its configuration', () => {
    expect(H5GamesAdsConfigSchema.parse({ publisherId: PUBLISHER_ID })).toEqual({
      publisherId: PUBLISHER_ID,
      adChannelId: null,
      testMode: false,
    });
    expect(H5GamesAdsConfigSchema.safeParse({ publisherId: 'x' }).success).toBe(false);
    expect(
      H5GamesAdsConfigSchema.safeParse({ publisherId: PUBLISHER_ID, adChannelId: 'abc' }).success,
    ).toBe(false);
  });

  it('loads Google’s tag in its own document and waits for adConfig’s onReady', async () => {
    const { loaded, document, configs } = await setUp();
    expect(loaded).toEqual({ outcome: 'loaded' });
    expect(document.querySelector('script')?.getAttribute('src')).toBe(
      `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${PUBLISHER_ID}`,
    );
    expect(configs).toMatchObject([{ preloadAdBreaks: 'on', sound: 'on' }]);
  });

  it('adds the test flag and the channel to the tag', () => {
    const page = freshPage();
    const provider = createH5GamesAdsProvider({
      document: page.document,
      placementApi: mockPlacementApi().api,
    });
    void provider.load(
      { publisherId: PUBLISHER_ID, adChannelId: '42', testMode: true },
      FULL_CONSENT,
    );
    const script = page.document.querySelector('script');
    expect(script?.getAttribute('data-adbreak-test')).toBe('on');
    expect(script?.getAttribute('data-ad-channel')).toBe('42');
  });

  it('loads nothing without consent, or with an invalid configuration', async () => {
    const page = freshPage();
    const provider = createH5GamesAdsProvider({
      document: page.document,
      placementApi: mockPlacementApi().api,
    });
    await expect(provider.load({ publisherId: PUBLISHER_ID }, NO_CONSENT)).resolves.toEqual({
      outcome: 'no_consent',
    });
    await expect(provider.load({ publisherId: 'bad' }, FULL_CONSENT)).resolves.toEqual({
      outcome: 'error',
      detail: 'invalid-config',
    });
    expect(page.document.querySelector('script')).toBeNull();
  });

  it('answers blocked when the tag cannot load', async () => {
    const page = freshPage();
    const provider = createH5GamesAdsProvider({
      document: page.document,
      placementApi: mockPlacementApi().api,
    });
    const loading = provider.load({ publisherId: PUBLISHER_ID }, FULL_CONSENT);
    page.document.querySelector('script')?.dispatchEvent(new Event('error'));
    await expect(loading).resolves.toEqual({ outcome: 'blocked' });
  });

  it('maps a viewed interstitial to shown, with the game paused and resumed around it', async () => {
    const calls: string[] = [];
    const { provider, breaks } = await setUp(
      (params) => {
        params.beforeAd?.();
        params.afterAd?.();
        params.adBreakDone?.({ breakType: 'next', breakStatus: 'viewed' });
      },
      { onAdStart: () => calls.push('start'), onAdEnd: () => calls.push('end') },
    );
    await expect(provider.showAdBreak?.(breakRequest())).resolves.toEqual({
      outcome: 'shown',
      rewarded: false,
      detail: 'break-status:viewed',
    });
    expect(calls).toEqual(['start', 'end']);
    expect(breaks[0]).toMatchObject({ type: 'next', name: 'mid-game-star-catcher' });
    expect(breaks[0]?.beforeReward).toBeUndefined();
  });

  it('asks for the preroll before the game loads', async () => {
    const { provider, breaks } = await setUp((params) => params.adBreakDone?.(viewed));
    await provider.showAdBreak?.(breakRequest({ moment: 'pre-game' }));
    expect(breaks[0]?.type).toBe('preroll');
  });

  it.each([
    ['dismissed', 'skipped'],
    ['timeout', 'timeout'],
    ['error', 'error'],
    ['notReady', 'unfilled'],
    ['noAdPreloaded', 'unfilled'],
    ['frequencyCapped', 'unfilled'],
    ['ignored', 'unfilled'],
    ['invalid', 'unfilled'],
    ['other', 'unfilled'],
    ['somethingNew', 'error'],
  ])('maps breakStatus %s to %s', async (breakStatus, outcome) => {
    const { provider } = await setUp((params) => params.adBreakDone?.({ breakStatus }));
    await expect(provider.showAdBreak?.(breakRequest())).resolves.toMatchObject({
      outcome,
      rewarded: false,
    });
  });

  it('treats a placementInfo it cannot read as an error', () => {
    expect(adBreakOutcomeOf(undefined)).toEqual({
      outcome: 'error',
      detail: 'break-status:missing',
    });
    expect(adBreakOutcomeOf({ breakStatus: 7 })).toEqual({
      outcome: 'error',
      detail: 'break-status:missing',
    });
    expect(adBreakOutcomeOf({ breakStatus: 'toString' }).outcome).toBe('error');
  });

  it('rewards only when adViewed follows beforeReward', async () => {
    const { provider, breaks } = await setUp((params) => {
      params.beforeReward?.(() => undefined);
      params.adViewed?.();
      params.adBreakDone?.(viewed);
    });
    await expect(provider.showAdBreak?.(breakRequest({ format: 'REWARDED' }))).resolves.toEqual({
      outcome: 'shown',
      rewarded: true,
      detail: 'break-status:viewed',
    });
    expect(breaks[0]?.type).toBe('reward');
  });

  it('shows the rewarded ad at once through showAdFn', async () => {
    let isShown = false;
    const { provider } = await setUp((params) => {
      params.beforeReward?.(() => {
        isShown = true;
      });
      params.adBreakDone?.({ breakStatus: 'other' });
    });
    await provider.showAdBreak?.(breakRequest({ format: 'REWARDED' }));
    expect(isShown).toBe(true);
  });

  it('never rewards a dismissed ad, an adViewed without beforeReward, or an interstitial', async () => {
    const dismissed = await setUp((params) => {
      params.beforeReward?.(() => undefined);
      params.adDismissed?.();
      params.adBreakDone?.({ breakStatus: 'dismissed' });
    });
    await expect(
      dismissed.provider.showAdBreak?.(breakRequest({ format: 'REWARDED' })),
    ).resolves.toMatchObject({ outcome: 'skipped', rewarded: false });

    const noPrompt = await setUp((params) => {
      params.adViewed?.();
      params.adBreakDone?.(viewed);
    });
    await expect(
      noPrompt.provider.showAdBreak?.(breakRequest({ format: 'REWARDED' })),
    ).resolves.toMatchObject({ rewarded: false });

    const interstitial = await setUp((params) => {
      params.adViewed?.();
      params.adBreakDone?.(viewed);
    });
    await expect(interstitial.provider.showAdBreak?.(breakRequest())).resolves.toMatchObject({
      rewarded: false,
    });
  });

  it('never throws: an adBreak that throws, or a game hook that throws, still ends the break', async () => {
    const throwing = await setUp(() => {
      throw new Error('adBreak broke');
    });
    await expect(throwing.provider.showAdBreak?.(breakRequest())).resolves.toEqual({
      outcome: 'error',
      rewarded: false,
      detail: 'ad-break-threw',
    });

    const errors: unknown[] = [];
    vi.spyOn(globalThis, 'queueMicrotask').mockImplementation((callback) => {
      try {
        callback();
      } catch (error) {
        errors.push(error);
      }
    });
    const brokenHook = await setUp(
      (params) => {
        params.beforeAd?.();
        params.adBreakDone?.(viewed);
      },
      {
        onAdStart: () => {
          throw new Error('mute broke');
        },
      },
    );
    await expect(brokenHook.provider.showAdBreak?.(breakRequest())).resolves.toMatchObject({
      outcome: 'shown',
    });
    expect(errors).toEqual([new Error('mute broke')]);
  });

  it('answers no_consent without consent, and not-loaded before load', async () => {
    const { provider } = await setUp((params) => params.adBreakDone?.(viewed));
    await expect(provider.showAdBreak?.(breakRequest({ consent: NO_CONSENT }))).resolves.toEqual({
      outcome: 'no_consent',
      rewarded: false,
    });
    const unloaded = createH5GamesAdsProvider({ placementApi: mockPlacementApi().api });
    await expect(unloaded.showAdBreak?.(breakRequest())).resolves.toEqual({
      outcome: 'error',
      rewarded: false,
      detail: 'not-loaded',
    });
  });

  it('asks for non-personalised ads on a child-directed page, whatever the consent', async () => {
    const { provider, window } = await setUp((params) => params.adBreakDone?.(viewed));
    await provider.showAdBreak?.(breakRequest({ childDirected: true, consent: FULL_CONSENT }));
    expect(
      Reflect.get(Object(Reflect.get(window, 'adsbygoogle')), 'requestNonPersonalizedAds'),
    ).toBe(1);
    await provider.showAdBreak?.(breakRequest({ childDirected: false, consent: FULL_CONSENT }));
    expect(
      Reflect.get(Object(Reflect.get(window, 'adsbygoogle')), 'requestNonPersonalizedAds'),
    ).toBe(0);
  });

  it('uses Google’s queue snippet when no API is given: adBreak and adConfig push their options', async () => {
    const page = freshPage();
    const provider = createH5GamesAdsProvider({ document: page.document });
    void provider.load({ publisherId: PUBLISHER_ID }, FULL_CONSENT);
    page.document.querySelector('script')?.dispatchEvent(new Event('load'));
    await Promise.resolve();
    await Promise.resolve();
    void provider.showAdBreak?.(breakRequest());
    const queue: unknown = Reflect.get(page.window, 'adsbygoogle');
    const commands = Array.isArray(queue) ? queue.slice() : [];
    expect(commands).toMatchObject([{ preloadAdBreaks: 'on' }, { type: 'next' }]);
  });

  it('serves no display slots', async () => {
    const { provider, box } = await setUp();
    await expect(provider.fillDisplay(box, slotRequest())).resolves.toEqual({
      outcome: 'error',
      detail: 'format-not-served',
    });
    expect(() => provider.clear(box)).not.toThrow();
  });
});
