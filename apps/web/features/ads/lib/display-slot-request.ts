/*
 * The request the slot's client part sends to the provider for one decided slot (P5-FE-04, P5-FE-11).
 * The child-directed flag of the server's decision always travels with it: the adapters then never ask
 * for personalised ads on that page, whatever the consent (`allowsPersonalisedAds` in
 * `@zappyo/ad-providers`).
 */
import type { ConsentState, DisplaySlotRequest } from '@zappyo/ad-providers';

import type { AdSlotFill } from './ad-slot-decision';

export type DisplaySlotContext = {
  /** The reserved box as drawn on this device, in CSS pixels. */
  width: number;
  height: number;
  /** The visitor's consent at the time of the request. */
  consent: ConsentState;
  now: Date;
};

/** The provider request for a slot the server decided to render. */
export function displaySlotRequestOf(
  fill: AdSlotFill,
  context: DisplaySlotContext,
): DisplaySlotRequest {
  return {
    placementKey: fill.placementKey,
    width: context.width,
    height: context.height,
    unitId: fill.unitId,
    campaigns: fill.campaign === null ? [] : [fill.campaign],
    now: context.now,
    consent: context.consent,
    childDirected: fill.isChildDirected,
    testMode: fill.isTestMode,
  };
}
