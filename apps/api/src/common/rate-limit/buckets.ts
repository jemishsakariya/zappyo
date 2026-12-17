/**
 * The named rate-limit buckets from kyp/backend/security.md section 2. These are the defaults; the
 * settings engine (P1-BE-21) may override the numbers, so code only ever refers to a bucket by name.
 */
export interface RateLimitRule {
  /** Requests allowed in one window. */
  limit: number;
  windowSeconds: number;
  /**
   * When Redis cannot be reached: `true` refuses the request (login and similar routes, where an unlimited
   * attacker is worse than a short outage); `false` lets it through (kyp/backend/caching.md rule 4).
   */
  failClosed: boolean;
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const DEFAULT_RATE_LIMITS = {
  'global-public': { limit: 300, windowSeconds: MINUTE, failClosed: false },
  'global-admin': { limit: 600, windowSeconds: MINUTE, failClosed: false },
  'admin-login': { limit: 10, windowSeconds: 10 * MINUTE, failClosed: true },
  'player-login': { limit: 10, windowSeconds: 10 * MINUTE, failClosed: true },
  register: { limit: 5, windowSeconds: HOUR, failClosed: true },
  'password-reset': { limit: 5, windowSeconds: HOUR, failClosed: true },
  search: { limit: 60, windowSeconds: MINUTE, failClosed: false },
  rating: { limit: 30, windowSeconds: MINUTE, failClosed: false },
  'analytics-ingest': { limit: 120, windowSeconds: MINUTE, failClosed: false },
  contact: { limit: 5, windowSeconds: HOUR, failClosed: true },
  'game-report': { limit: 10, windowSeconds: HOUR, failClosed: true },
  'submission-create': { limit: 3, windowSeconds: DAY, failClosed: true },
  'submission-upload': { limit: 30, windowSeconds: HOUR, failClosed: false },
  'upload-sign': { limit: 2_000, windowSeconds: HOUR, failClosed: false },
  'email-resend': { limit: 3, windowSeconds: HOUR, failClosed: true },
  /** The developer's status page and its new upload token (decision 0028 section 4). */
  'submission-status': { limit: 60, windowSeconds: HOUR, failClosed: false },
  /** CSP violation reports from visitors' browsers (P8-FE-07): a page with a problem sends a few at once. */
  'csp-report': { limit: 30, windowSeconds: MINUTE, failClosed: false },
} as const satisfies Record<string, RateLimitRule>;

export type RateLimitBucket = keyof typeof DEFAULT_RATE_LIMITS;
export type RateLimitRules = Record<RateLimitBucket, RateLimitRule>;
