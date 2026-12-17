import type {
  AnalyticsMetrics,
  DeviceClass,
  GAME_LOAD_FAILURE_REASONS,
  TrafficSource,
} from '@zappyo/validation';

/*
 * How the analytics reports write their numbers (P7-AD-03, P7-AD-04; kyp/backend/analytics.md section 7).
 * Never a made-up number: a rate or an average with nothing to divide by is a dash. Visitor numbers are
 * estimates (decision 0030 section 3) and always say so.
 */

/** A dash: there is no value (a rate with nothing to divide by). */
export const NO_VALUE = '—';

/** Where our own numbers come from, said under every chart and table (ui-ux.md section 10). */
export const ANALYTICS_SOURCE = 'Zappyo analytics';

export type FailureReason = (typeof GAME_LOAD_FAILURE_REASONS)[number];

export const DEVICE_LABELS: Record<DeviceClass, string> = {
  DESKTOP: 'Desktop',
  MOBILE: 'Phone',
  TABLET: 'Tablet',
  UNKNOWN: 'Unknown device',
};

export const TRAFFIC_SOURCE_LABELS: Record<TrafficSource, string> = {
  DIRECT: 'Direct',
  SEARCH_ENGINE: 'Search engines',
  SOCIAL: 'Social sites',
  REFERRAL: 'Other websites',
  CAMPAIGN: 'Campaigns',
};

export const FAILURE_REASON_LABELS: Record<FailureReason, string> = {
  TIMEOUT: 'Took too long',
  FRAME_FAILED: 'Frame did not load',
  GAME_ERROR: 'Game error',
};

/** "1,234". */
export function countText(value: number): string {
  return value.toLocaleString('en-GB');
}

/** A share from 0 to 1 as "12.5%", or a dash. */
export function percentText(share: number | null): string {
  if (share === null) {
    return NO_VALUE;
  }
  return share.toLocaleString('en-GB', {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

/** A load time in milliseconds as "850 ms" or "2.4 s", or a dash. */
export function loadTimeText(milliseconds: number | null): string {
  if (milliseconds === null) {
    return NO_VALUE;
  }
  if (milliseconds < 1_000) {
    return `${String(Math.round(milliseconds))} ms`;
  }
  return `${(milliseconds / 1_000).toLocaleString('en-GB', { maximumFractionDigits: 1 })} s`;
}

/** A time in seconds as "45 s" or "3 min 20 s", or a dash. */
export function durationText(seconds: number | null): string {
  if (seconds === null) {
    return NO_VALUE;
  }
  const whole = Math.round(seconds);
  if (whole < 60) {
    return `${String(whole)} s`;
  }
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return rest === 0 ? `${String(minutes)} min` : `${String(minutes)} min ${String(rest)} s`;
}

/** The counts behind the failure rate, for its tooltip: "12 of 340 launch attempts failed". */
export function failureCountsText(
  metrics: Pick<AnalyticsMetrics, 'failedLoads' | 'launchAttempts'>,
): string {
  return `${countText(metrics.failedLoads)} of ${countText(metrics.launchAttempts)} launch attempts failed`;
}

/** The share of successful loads, from the counts. `null` without launch attempts. */
export function successRate(
  metrics: Pick<AnalyticsMetrics, 'successfulLoads' | 'launchAttempts'>,
): number | null {
  return metrics.launchAttempts === 0 ? null : metrics.successfulLoads / metrics.launchAttempts;
}

/** The counts behind the success rate: "320 of 340 launch attempts loaded". */
export function successCountsText(
  metrics: Pick<AnalyticsMetrics, 'successfulLoads' | 'launchAttempts'>,
): string {
  return `${countText(metrics.successfulLoads)} of ${countText(metrics.launchAttempts)} launch attempts loaded`;
}

/**
 * What each number counts, shown with it (P7-AD-03: "label clearly the difference between a player load,
 * a launch attempt and real gameplay").
 */
export const METRIC_DEFINITIONS = {
  pageViews: 'Pages of the website opened.',
  estimatedVisitors:
    'Estimated: one browser tab on one day counts once, so two tabs count twice. Visitors who ask not to be tracked are not counted.',
  playerLoads: 'Game pages where the player appeared, before anyone pressed Play.',
  launchAttempts: 'Times someone pressed Play and the game started loading.',
  successfulLoads:
    'Launch attempts where the game finished loading. Games with the Game SDK confirm it themselves; the others count when their frame loaded.',
  failedLoads: 'Launch attempts that did not load: too slow, a frame that failed, or a game error.',
  averageLoadMs: 'From pressing Play to the game being ready, on average.',
  sessions:
    'Times a game was played, from a successful load until the player left. Real gameplay, unlike a player load or a launch attempt.',
  averageSessionSeconds:
    'How long a session lasted on average. Without the Game SDK it is the time the game page stayed open.',
  gameStarts: 'Rounds the game itself reported starting through the Game SDK.',
  favoritesAdded: 'Times a game was added to someone’s favourites.',
  ratings: 'Likes and dislikes given.',
  searches:
    'Searches made on the website. They belong to no game, so a game, category or game type filter hides them.',
} as const;
