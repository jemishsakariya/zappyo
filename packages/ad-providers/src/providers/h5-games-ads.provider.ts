/**
 * `h5_games_ads` (P5-FE-09): interstitial and rewarded breaks through Google's Ad Placement API
 * (`adBreak`, `adConfig`; https://developers.google.com/ad-placement/apis/adbreak, read on 2026-12-16).
 *
 * Google wants the tag and every Ad Placement API call inside the game's iframe when the game is framed
 * (decision 0027 point 8), so this adapter assumes nothing about the host page: it works against the
 * document it is given and the `adBreak` / `adConfig` of that document. Wiring it into the game document
 * waits for H5 Games Ads approval; until then it is tested against a mocked `adBreak`.
 *
 * How Google's callbacks become our result (never a throw):
 * - `adBreakDone(placementInfo)` is always the last callback, ad or not: its `breakStatus` decides the
 *   outcome (`viewed` is shown, `dismissed` is skipped, `timeout` and `error` are themselves, every other
 *   status means no ad was shown: `unfilled`).
 * - `beforeAd` / `afterAd` come only when an ad shows; they pause and resume the game's own sound and flow.
 * - A reward comes only from `adViewed`, after `beforeReward`; `adDismissed` never rewards.
 */
import { AdsenseChannelIdSchema, GooglePublisherIdSchema } from '@zappyo/validation';
import { z } from 'zod';

import { adsbygoogleQueueOf } from '../adsbygoogle.js';
import type { ConsentState } from '../consent.js';
import { loadScriptOnce } from '../script-loader.js';
import {
  allowsPersonalisedAds,
  type AdBreakOutcome,
  type AdBreakRequest,
  type AdBreakResult,
  type AdLoadResult,
  type AdProviderAdapter,
} from '../types.js';
import { adsbygoogleScriptUrl } from './adsense-display.provider.js';

export const H5GamesAdsConfigSchema = z.strictObject({
  publisherId: GooglePublisherIdSchema,
  /** A custom channel, so in-game earnings show apart in AdSense. */
  adChannelId: AdsenseChannelIdSchema.nullable().default(null),
  /** Admin test mode: Google's test flag on the tag (`data-adbreak-test="on"`). */
  testMode: z.boolean().default(false),
});

/** What the adapter needs from the public ad configuration. */
export type H5GamesAdsConfig = z.infer<typeof H5GamesAdsConfigSchema>;

/** The `type` of an `adBreak` placement. */
export type AdBreakType = 'preroll' | 'start' | 'pause' | 'next' | 'browse' | 'reward';

/** The options of one `adBreak` call, as Google's API takes them. */
export interface AdBreakParams {
  readonly type: AdBreakType;
  readonly name: string;
  readonly beforeAd?: () => void;
  readonly afterAd?: () => void;
  readonly beforeReward?: (showAdFn: () => void) => void;
  readonly adDismissed?: () => void;
  readonly adViewed?: () => void;
  readonly adBreakDone?: (placementInfo: unknown) => void;
}

/** The options of `adConfig`. */
export interface AdConfigParams {
  readonly preloadAdBreaks?: 'on' | 'auto';
  readonly sound?: 'on' | 'off';
  readonly onReady?: () => void;
}

/** Google's two functions, as the document running the game has them. */
export interface AdPlacementApi {
  readonly adBreak: (params: AdBreakParams) => void;
  readonly adConfig: (params: AdConfigParams) => void;
}

/** The fields of `placementInfo` we read; anything else Google adds is ignored. */
const PlacementInfoSchema = z.object({ breakStatus: z.string().optional() });

/** What each `breakStatus` means for us. A status Google adds later is an `error` until mapped. */
const BREAK_STATUS_OUTCOMES: Readonly<Record<string, AdBreakOutcome>> = {
  viewed: 'shown',
  dismissed: 'skipped',
  timeout: 'timeout',
  error: 'error',
  notReady: 'unfilled',
  noAdPreloaded: 'unfilled',
  frequencyCapped: 'unfilled',
  ignored: 'unfilled',
  invalid: 'unfilled',
  other: 'unfilled',
};

/** Our result for Google's `placementInfo`. */
export function adBreakOutcomeOf(placementInfo: unknown): {
  outcome: AdBreakOutcome;
  detail: string;
} {
  const parsed = PlacementInfoSchema.safeParse(placementInfo);
  const status = parsed.success ? parsed.data.breakStatus : undefined;
  if (status === undefined || !Object.hasOwn(BREAK_STATUS_OUTCOMES, status)) {
    return { outcome: 'error', detail: `break-status:${status ?? 'missing'}` };
  }
  return { outcome: BREAK_STATUS_OUTCOMES[status] ?? 'error', detail: `break-status:${status}` };
}

/** Google's placement type for our request: a pre-game break is the preroll. */
function breakTypeOf(request: AdBreakRequest): AdBreakType {
  if (request.format === 'REWARDED') {
    return 'reward';
  }
  return request.moment === 'pre-game' ? 'preroll' : 'next';
}

/** Google's own snippet: both functions push their options on the `adsbygoogle` queue. */
function queuePlacementApi(document: Document): AdPlacementApi | null {
  const view = document.defaultView;
  if (view === null) {
    return null;
  }
  const queue = adsbygoogleQueueOf(view);
  return { adBreak: (params) => queue.push(params), adConfig: (params) => queue.push(params) };
}

export interface H5GamesAdsProviderOptions {
  /** The game's document, where the tag and the calls belong; the global `document` when not given. */
  readonly document?: Document;
  /** The document's `adBreak` and `adConfig`; Google's queue snippet when not given. */
  readonly placementApi?: AdPlacementApi;
  readonly nonce?: string;
  /** Mutes and pauses the game when an ad starts (Google's `beforeAd`). */
  readonly onAdStart?: () => void;
  /** Unmutes and resumes the game when the ad ends (Google's `afterAd`). */
  readonly onAdEnd?: () => void;
}

/** Calls a game hook; a hook that throws must not keep the break from ending. */
function callSafely(hook: (() => void) | undefined): void {
  try {
    hook?.();
  } catch (error) {
    queueMicrotask(() => {
      throw error;
    });
  }
}

/** Creates the `h5_games_ads` adapter. */
export function createH5GamesAdsProvider(
  options: H5GamesAdsProviderOptions = {},
): AdProviderAdapter {
  let config: H5GamesAdsConfig | null = null;

  function documentOf(): Document {
    return options.document ?? document;
  }

  function placementApi(): AdPlacementApi | null {
    return options.placementApi ?? queuePlacementApi(documentOf());
  }

  async function load(rawConfig: unknown, consent: ConsentState): Promise<AdLoadResult> {
    const parsed = H5GamesAdsConfigSchema.safeParse(rawConfig);
    if (!parsed.success) {
      return { outcome: 'error', detail: 'invalid-config' };
    }
    config = parsed.data;
    if (!consent.adsAllowed) {
      return { outcome: 'no_consent' };
    }
    const attributes: Record<string, string> = {};
    if (config.testMode) {
      attributes['data-adbreak-test'] = 'on';
    }
    if (config.adChannelId !== null) {
      attributes['data-ad-channel'] = config.adChannelId;
    }
    const scriptOutcome = await loadScriptOnce(
      documentOf(),
      adsbygoogleScriptUrl(config.publisherId),
      { attributes, ...(options.nonce === undefined ? {} : { nonce: options.nonce }) },
    );
    const api = placementApi();
    if (scriptOutcome === 'blocked' || api === null) {
      return { outcome: 'blocked' };
    }
    return new Promise<AdLoadResult>((resolve) => {
      api.adConfig({
        preloadAdBreaks: 'on',
        sound: 'on',
        onReady: () => resolve({ outcome: 'loaded' }),
      });
    });
  }

  function showAdBreak(request: AdBreakRequest): Promise<AdBreakResult> {
    const api = placementApi();
    if (config === null || api === null) {
      return Promise.resolve({ outcome: 'error', rewarded: false, detail: 'not-loaded' });
    }
    if (!request.consent.adsAllowed) {
      return Promise.resolve({ outcome: 'no_consent', rewarded: false });
    }
    const view = documentOf().defaultView;
    if (view !== null) {
      // Child-directed pages never get personalised ads, whatever the consent. Google's exact child tag for
      // the Ad Placement API is confirmed on approval (live verification is blocked); until then the
      // non-personalised flag is what we can promise.
      adsbygoogleQueueOf(view).setNonPersonalised(!allowsPersonalisedAds(request));
    }
    const isRewarded = request.format === 'REWARDED';
    return new Promise<AdBreakResult>((resolve) => {
      let sawBeforeReward = false;
      let sawAdViewed = false;
      const params: AdBreakParams = {
        type: breakTypeOf(request),
        name: `${request.moment}-${request.gameSlug}`,
        beforeAd: () => callSafely(options.onAdStart),
        afterAd: () => callSafely(options.onAdEnd),
        adBreakDone: (placementInfo) => {
          const { outcome, detail } = adBreakOutcomeOf(placementInfo);
          resolve({ outcome, rewarded: isRewarded && sawBeforeReward && sawAdViewed, detail });
        },
        ...(isRewarded
          ? {
              // The game already asked for this rewarded ad at the player's request, so it is shown at once.
              beforeReward: (showAdFn: () => void) => {
                sawBeforeReward = true;
                showAdFn();
              },
              adDismissed: () => undefined,
              adViewed: () => {
                sawAdViewed = sawBeforeReward;
              },
            }
          : {}),
      };
      try {
        api.adBreak(params);
      } catch {
        resolve({ outcome: 'error', rewarded: false, detail: 'ad-break-threw' });
      }
    });
  }

  return {
    name: 'h5_games_ads',
    formats: ['INTERSTITIAL', 'REWARDED'],
    load,
    fillDisplay: () => Promise.resolve({ outcome: 'error', detail: 'format-not-served' }),
    showAdBreak,
    clear: () => undefined,
  };
}
