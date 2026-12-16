'use client';

import { useEffect, useState } from 'react';

import type { ConsentState } from '@zappyo/ad-providers';
import { createAdBreakHost, type AdBreakGame, type AdBreakHost } from '@zappyo/game-adapters';
import type { PublicAdsConfig } from '@zappyo/validation';

import { useAdServices } from '@/features/ads';
import { useConsent } from '@/features/consent';

import { createAdBreakContainer } from '../lib/ad-break-container';
import { createShowAdBreak, inGameConsentOf } from '../lib/website-ad-breaks';

/** What the game page gives the player for in-game ads. */
export type PlayerAds = {
  /** The site's ad configuration for this page (`loadAdsConfig()`). */
  readonly config: PublicAdsConfig;
  readonly game: AdBreakGame;
};

export type PlayerAdsHandle = {
  /** The player's ad break host; none without ads, so the player refuses every ad request. */
  readonly adBreaks: AdBreakHost | undefined;
  /** The overlay box's `ref`. */
  readonly bindContainer: (element: HTMLElement | null) => void;
};

/** The ad break host of one player, made once with the page's configuration and the visitor's consent. */
export function usePlayerAds(ads: PlayerAds | undefined): PlayerAdsHandle {
  const getServices = useAdServices();
  const { consent } = useConsent();

  const [{ handle, setConsent }] = useState(() => {
    // The host asks for the consent at each break, long after this render: it reads the latest one.
    let consentNow: ConsentState = consent;
    const container = createAdBreakContainer();
    const adBreaks =
      ads === undefined || getServices === null
        ? undefined
        : createAdBreakHost({
            config: ads.config,
            game: ads.game,
            consent: () => inGameConsentOf(ads.config, consentNow),
            showAdBreak: createShowAdBreak(getServices, container),
          });
    return {
      handle: { adBreaks, bindContainer: container.bind },
      setConsent: (next: ConsentState) => {
        consentNow = next;
      },
    };
  });
  useEffect(() => {
    setConsent(consent);
  }, [setConsent, consent]);
  return handle;
}
