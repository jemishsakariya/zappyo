/**
 * Our own analytics (P7-FE-01 to P7-FE-06; kyp/backend/analytics.md, decision 0030): the event client with
 * its per-tab id kept in memory only, the page views of the root layout, the player's events, the search
 * and ad events, and the optional Google Analytics loaded only with consent.
 */
export {
  AnalyticsPageMarker,
  type AnalyticsPageMarkerProps,
} from './components/analytics-page-marker';
export { AnalyticsRoot } from './components/analytics-root';
export { SearchPerformed } from './components/search-performed';
export { usePlayerAnalytics } from './hooks/use-player-analytics';
export { adSlotEventOf } from './lib/ad-slot-event';
export { flushAnalytics, trackEvent } from './lib/analytics';
export type { AnalyticsSwitches } from './lib/analytics-gate';
export { analyticsGameOf, type AnalyticsGame } from './lib/player-analytics';
export type { AnalyticsPageType } from './lib/page-types';
