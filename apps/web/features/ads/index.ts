/**
 * Ads on the website (kyp/frontend/ads-and-consent.md). `AdSlot` is the one way a page shows an ad: the
 * server decides with `decideAdSlot` (P5-FE-03), and the slot's client part fills it through the page's
 * provider registry (`AdServicesProvider`, P5-FE-04). Client components import this file too, so nothing
 * here reads server-only code: pages read the configuration with `loadAdsConfig` from `@/lib/ads-config`.
 */
export { AdServicesProvider, createAdServices, useAdServices } from './components/ad-services';
export type { AdServices, AdServicesSettings } from './components/ad-services';
export { AdSlot, type AdSlotProps } from './components/ad-slot';
export { AdSlotView, NEAR_VIEWPORT_MARGIN, type AdSlotPhase } from './components/ad-slot-view';
export {
  AD_SLOT_OFF_REASONS,
  decideAdSlot,
  isChildDirectedPage,
  needsConsent,
  type AdGameRules,
  type AdSlotDecision,
  type AdSlotDecisionInput,
  type AdSlotFill,
  type AdSlotOffReason,
} from './lib/ad-slot-decision';
export {
  AD_BOX_CLASS,
  adSlotDeviceClass,
  adSlotStyle,
  type AdSlotStyle,
} from './lib/ad-slot-style';
export { displaySlotRequestOf, type DisplaySlotContext } from './lib/display-slot-request';
export { fillSlot, requestConsentOf, UNTRACKED_CONSENT, type SlotOutcome } from './lib/fill-slot';
export {
  readTestAdOutcomes,
  TEST_AD_OUTCOMES_COOKIE,
  type TestAdOutcomes,
} from './lib/test-ad-outcomes';
