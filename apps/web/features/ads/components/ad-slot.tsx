import type { JSX } from 'react';

import type { AdPageType, PublicAdsConfig } from '@zappyo/validation';

import { decideAdSlot, type AdGameRules, type AdSlotFill } from '../lib/ad-slot-decision';
import { AdErrorBoundary } from './ad-error-boundary';
import { AdSlotView } from './ad-slot-view';

export type AdSlotProps = {
  /** The site's ad configuration for this request (`loadAdsConfig()`). */
  config: PublicAdsConfig;
  /** The placement's key, such as `game_below_player`. */
  placement: string;
  pageType: AdPageType;
  /** The game of a game page (its `isAdsEnabled` and `ageClassification`); none elsewhere. */
  game?: AdGameRules | null;
};

/**
 * The one way a page shows an ad (kyp/frontend/ads-and-consent.md section 3). The server decides with
 * `decideAdSlot`: a slot that is off draws nothing at all (no box, no label, no space). A slot that is on is
 * drawn with its label and reserved box in the first HTML; its client part fills it.
 */
export function AdSlot({
  config,
  placement,
  pageType,
  game = null,
}: AdSlotProps): JSX.Element | null {
  const decision = decideAdSlot({
    config,
    pageType,
    game,
    placementKey: placement,
    now: new Date(),
  });
  if (!decision.render) {
    return null;
  }
  const fill: AdSlotFill = {
    placementKey: decision.placementKey,
    provider: decision.provider,
    unitId: decision.unitId,
    campaign: decision.campaign,
    sizes: decision.sizes,
    devices: decision.devices,
    isChildDirected: decision.isChildDirected,
    isTestMode: decision.isTestMode,
  };
  return (
    <AdErrorBoundary>
      <AdSlotView fill={fill} />
    </AdErrorBoundary>
  );
}
