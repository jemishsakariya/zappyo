/**
 * The popularity and trending formulas (P7-BE-06, kyp/backend/analytics.md section 8). Pure functions over a
 * game's daily summary numbers, so they are tested with fixed inputs.
 */

/** Trending weights: named constants in the job for now (analytics.md section 8). */
export const FAVORITE_WEIGHT = 3;
export const LIKE_WEIGHT = 2;
export const DISLIKE_WEIGHT = 1;

/** One day of one game, summed over devices, countries and traffic sources. */
export interface GameDay {
  /** 0 for today, 1 for yesterday, … */
  daysAgo: number;
  uniqueVisitors: number;
  /** Visitors with a successful load. */
  loadedVisitors: number;
  favoritesAdded: number;
  likes: number;
  dislikes: number;
}

export interface ScoreSettings {
  /** `W`: days the trending score looks at. */
  trendingWindowDays: number;
  trendingHalfLifeDays: number;
  /** `P`: days the popularity score looks at. */
  popularWindowDays: number;
  /** Visitors a game needs in the trending window to have a trending score. */
  minimumVisitors: number;
}

/** `unique_visitors + 3 × favorites_added + 2 × likes − 1 × dislikes`. */
export function dayPointsOf(day: GameDay): number {
  return (
    day.uniqueVisitors +
    FAVORITE_WEIGHT * day.favoritesAdded +
    LIKE_WEIGHT * day.likes -
    DISLIKE_WEIGHT * day.dislikes
  );
}

/**
 * `sum of day_points × 0.5 ^ (d / half-life)` over the last W days (d = 0 today), never below 0. A game with
 * fewer than `minimumVisitors` visitors in the window scores 0, so one visitor cannot make a game trend.
 */
export function trendingScoreOf(days: readonly GameDay[], settings: ScoreSettings): number {
  const inWindow = days.filter(
    (day) => day.daysAgo >= 0 && day.daysAgo < settings.trendingWindowDays,
  );
  const visitors = inWindow.reduce((sum, day) => sum + day.uniqueVisitors, 0);
  if (visitors < settings.minimumVisitors || visitors === 0) {
    return 0;
  }
  const score = inWindow.reduce(
    (sum, day) => sum + dayPointsOf(day) * 0.5 ** (day.daysAgo / settings.trendingHalfLifeDays),
    0,
  );
  return Math.max(0, score);
}

/** `sum of unique visitors with a successful load, over the last P days`. */
export function popularityScoreOf(days: readonly GameDay[], settings: ScoreSettings): number {
  return days
    .filter((day) => day.daysAgo >= 0 && day.daysAgo < settings.popularWindowDays)
    .reduce((sum, day) => sum + day.loadedVisitors, 0);
}

/**
 * The ids of the `count` best scores above 0, best first; equal scores keep the order given (the caller
 * passes the games in a stable order).
 */
export function topIdsOf(scores: ReadonlyMap<string, number>, count: number): Set<string> {
  return new Set(
    [...scores.entries()]
      .filter(([, score]) => score > 0)
      .sort(([, left], [, right]) => right - left)
      .slice(0, count)
      .map(([id]) => id),
  );
}
