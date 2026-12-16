/**
 * The frequency limit of interstitials (kyp/frontend/ads-and-consent.md section 5; the `ads` settings
 * `interstitialMinSeconds` and `interstitialMaxPerSession`). One limit per visit: the website keeps one
 * object for the page, so the pre-game ad and every mid-game ad count together. Rewarded ads are the
 * player's own choice and are not limited here.
 */

/** Why the limit says no, or `ok`. */
export type AdFrequencyVerdict = 'ok' | 'too-soon' | 'session-limit';

export interface AdFrequencyLimit {
  /** Whether an interstitial may start now. Changes nothing. */
  readonly check: () => AdFrequencyVerdict;
  /** Counts an interstitial that was shown, now. */
  readonly record: () => void;
}

export interface AdFrequencyLimitOptions {
  /** The shortest gap between two interstitials, in seconds. */
  readonly minSeconds: number;
  /** The most interstitials in one visit; 0 allows none. */
  readonly maxPerSession: number;
  /** Milliseconds; replaceable for tests. */
  readonly now?: () => number;
}

/** A new limit with nothing shown yet. */
export function createAdFrequencyLimit(options: AdFrequencyLimitOptions): AdFrequencyLimit {
  const { minSeconds, maxPerSession, now = () => Date.now() } = options;
  let shownCount = 0;
  let lastShownAt: number | null = null;
  return {
    check: () => {
      if (shownCount >= maxPerSession) {
        return 'session-limit';
      }
      if (lastShownAt !== null && now() - lastShownAt < minSeconds * 1000) {
        return 'too-soon';
      }
      return 'ok';
    },
    record: () => {
      shownCount += 1;
      lastShownAt = now();
    },
  };
}
