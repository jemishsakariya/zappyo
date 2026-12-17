/**
 * Analytics events (kyp/backend/analytics.md section 2, decision 0030 section 2) and the body of
 * `POST /v1/analytics/events` (P7-BE-02). Names are fixed here: an unknown name is refused. Each event has one
 * sender: the browser sends `BROWSER_EVENT_NAMES`; the API records `API_EVENT_NAMES` itself, so the public
 * endpoint refuses them.
 *
 * Privacy (decision 0030 section 3): no event carries a player id, an email, an IP address, a full URL or a
 * query string. The browser keeps one random id per tab in memory (`tabId`) and leaves it out under Do Not
 * Track or Global Privacy Control; the API turns it into a daily visitor hash.
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { AdPlacementKeySchema } from '../ads/ad-inventory.schemas.js';
import { GameReportReasonSchema } from '../game-reports/game-reports.schemas.js';
import { RatingValueSchema } from '../player-library/ratings.schemas.js';
import { SEARCH_QUERY_MAX_LENGTH } from '../search/search.schemas.js';

// ── Names ─────────────────────────────────────────────────────────────────────────────────────────────

/** Every event, in the order of decision 0030 section 2. There is no `game_completed` and no web vital. */
export const ANALYTICS_EVENT_NAMES = [
  'page_view',
  'category_view',
  'game_player_load',
  'game_play_click',
  'game_launch_attempt',
  'game_load_success',
  'game_load_failure',
  'game_session_end',
  'game_started',
  'game_over',
  'favorite_added',
  'favorite_removed',
  'rating_set',
  'search_performed',
  'ad_slot_rendered',
  'game_report_submitted',
] as const;
export const AnalyticsEventNameSchema = z.enum(ANALYTICS_EVENT_NAMES);
export type AnalyticsEventName = z.infer<typeof AnalyticsEventNameSchema>;

/** Recorded by the API on its own routes (the rating and report endpoints); never accepted from a browser. */
export const API_EVENT_NAMES = [
  'rating_set',
  'game_report_submitted',
] as const satisfies readonly AnalyticsEventName[];

/** What the website may send to `POST /v1/analytics/events`: every event except `API_EVENT_NAMES`. */
export const BROWSER_EVENT_NAMES = [
  'page_view',
  'category_view',
  'game_player_load',
  'game_play_click',
  'game_launch_attempt',
  'game_load_success',
  'game_load_failure',
  'game_session_end',
  'game_started',
  'game_over',
  'favorite_added',
  'favorite_removed',
  'search_performed',
  'ad_slot_rendered',
] as const satisfies readonly AnalyticsEventName[];
export type BrowserEventName = (typeof BROWSER_EVENT_NAMES)[number];
export type ApiEventName = (typeof API_EVENT_NAMES)[number];

// ── Property formats ──────────────────────────────────────────────────────────────────────────────────

/** The longest page path an event keeps. */
export const ANALYTICS_PATH_MAX_LENGTH = 300;

/** A page path such as `/games/car-racing`: starts with `/`, no query string, no fragment, no host. */
export const AnalyticsPathSchema = z
  .string()
  .max(ANALYTICS_PATH_MAX_LENGTH)
  .regex(
    /^\/[A-Za-z0-9\-._~!$&'()*+,;=:@%/]*$/,
    'Use the path only, without the query string or fragment.',
  );

/**
 * The host of a referrer (`www.google.com`), never the full address. The browser reads it with
 * `new URL(document.referrer).hostname`.
 */
export const ReferrerHostSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(253)
  .regex(/^[a-z0-9.:[\]-]+$/, 'Use the host name only.');

/** The kinds of public page `page_view` names (one per route family of the website). */
export const ANALYTICS_PAGE_TYPES = [
  'HOME',
  'GAME',
  'GAME_LIST',
  'CATEGORY',
  'TAG',
  'COLLECTION',
  'SEARCH',
  'BLOG',
  'BLOG_POST',
  'CMS_PAGE',
  'FAQ',
  'CONTACT',
  'SUBMIT_GAME',
  'ACCOUNT',
  'NOT_FOUND',
  'OTHER',
] as const;
export const AnalyticsPageTypeSchema = z.enum(ANALYTICS_PAGE_TYPES);

/**
 * The player adapter that loaded a game (`AdapterName` in `@zappyo/game-adapters`, kyp/frontend/game-player.md
 * section 4).
 */
export const ANALYTICS_GAME_ADAPTERS = [
  'hosted-html5',
  'unity-webgl',
  'external-iframe',
  'custom',
] as const;
export const AnalyticsGameAdapterSchema = z.enum(ANALYTICS_GAME_ADAPTERS);

/**
 * What made a load count as a success: the game said it was ready through the SDK, or (without the SDK) the
 * frame finished loading, which proves less. Reports show the two apart (analytics.md section 2).
 */
export const GAME_LOAD_SIGNALS = ['SDK_READY', 'FRAME_LOAD'] as const;
export const GameLoadSignalSchema = z.enum(GAME_LOAD_SIGNALS);

/**
 * Why a load failed: the loading timeout ran out, the frame did not load (`frame-failed` in the player), or
 * the game reported an error (`game-error`). "This device cannot run it" is not a failure and is not sent.
 */
export const GAME_LOAD_FAILURE_REASONS = ['TIMEOUT', 'FRAME_FAILED', 'GAME_ERROR'] as const;
export const GameLoadFailureReasonSchema = z.enum(GAME_LOAD_FAILURE_REASONS);

/** The longest load time and session an event may report; longer values are not plausible. */
export const GAME_LOAD_MAX_MS = 10 * 60 * 1_000;
export const GAME_SESSION_MAX_SECONDS = 24 * 60 * 60;

/** The longest search text accepted before it is normalised (it is then cut to the search box's limit). */
const SEARCH_QUERY_INPUT_MAX_LENGTH = 500;

/**
 * A search as analytics stores it (analytics.md section 4): spaces collapsed, trimmed, lower-cased and cut
 * to `SEARCH_QUERY_MAX_LENGTH` characters (the search box's own limit). Whether it may be stored at all (an email address, a long
 * number) is the API's rule (P7-BE-03).
 */
export function normaliseSearchQuery(text: string): string {
  return text
    .replace(/\s+/gu, ' ')
    .trim()
    .toLowerCase()
    .slice(0, SEARCH_QUERY_MAX_LENGTH)
    .trimEnd();
}

/** The search text of `search_performed`, normalised by `normaliseSearchQuery`; empty is refused. */
export const AnalyticsSearchQuerySchema = z
  .string()
  .max(SEARCH_QUERY_INPUT_MAX_LENGTH)
  .overwrite(normaliseSearchQuery)
  .min(1, 'An empty search is not counted.');

// ── Properties of each event ──────────────────────────────────────────────────────────────────────────

const withGame = { gameId: IdSchema };

/**
 * `page_view`: the path (no query string), the page type and the referrer's host only. `gameId` is set on
 * a game page, so the game's page views can be counted.
 */
export const PageViewPropertiesSchema = z.strictObject({
  path: AnalyticsPathSchema,
  pageType: AnalyticsPageTypeSchema,
  referrerHost: ReferrerHostSchema.nullable(),
  gameId: IdSchema.optional(),
});
export const CategoryViewPropertiesSchema = z.strictObject({ categoryId: IdSchema });
/** The player appeared on the game page, before Play. */
export const GamePlayerLoadPropertiesSchema = z.strictObject(withGame);
export const GamePlayClickPropertiesSchema = z.strictObject(withGame);
/** The player started loading the game frame. `buildId` is `null` for a game on another site. */
export const GameLaunchAttemptPropertiesSchema = z.strictObject({
  ...withGame,
  buildId: IdSchema.nullable(),
  adapter: AnalyticsGameAdapterSchema,
});
export const GameLoadSuccessPropertiesSchema = z.strictObject({
  ...withGame,
  buildId: IdSchema.nullable(),
  loadMs: z.number().int().min(0).max(GAME_LOAD_MAX_MS),
  signal: GameLoadSignalSchema,
});
export const GameLoadFailurePropertiesSchema = z.strictObject({
  ...withGame,
  buildId: IdSchema.nullable(),
  reason: GameLoadFailureReasonSchema,
});
/** Time from the game being ready to the session's end, measured by the website (an estimate without the SDK). */
export const GameSessionEndPropertiesSchema = z.strictObject({
  ...withGame,
  durationSeconds: z.number().int().min(0).max(GAME_SESSION_MAX_SECONDS),
});
/** Relayed from the Game SDK's `game_started` (only for a game with the `LIFECYCLE` capability). */
export const GameStartedPropertiesSchema = z.strictObject(withGame);
/** Relayed from the Game SDK's `game_over` (only for a game with the `LIFECYCLE` capability). */
export const GameOverPropertiesSchema = z.strictObject(withGame);
export const FavoriteAddedPropertiesSchema = z.strictObject(withGame);
export const FavoriteRemovedPropertiesSchema = z.strictObject(withGame);
/**
 * Recorded by the rating endpoint: the vote after the request (`null`: taken back) and before it (`null`: none),
 * so a changed vote moves one like to a dislike.
 */
export const RatingSetPropertiesSchema = z.strictObject({
  ...withGame,
  value: RatingValueSchema.nullable(),
  previousValue: RatingValueSchema.nullable(),
});
/** Sent by the browser when the search page is shown (decision 0030 section 2). */
export const SearchPerformedPropertiesSchema = z.strictObject({
  query: AnalyticsSearchQuerySchema,
  resultCount: z.number().int().min(0).max(1_000_000),
});
/** Our own count of a placement trying to show an ad (`reportAdOutcome`); never an ad impression. */
export const AdSlotRenderedPropertiesSchema = z.strictObject({
  placementKey: AdPlacementKeySchema,
  filled: z.boolean(),
});
/** Recorded by the report endpoint when a problem report is saved. */
export const GameReportSubmittedPropertiesSchema = z.strictObject({
  ...withGame,
  reason: GameReportReasonSchema,
});

/** The properties schema of each event. */
export const ANALYTICS_EVENT_PROPERTIES = {
  page_view: PageViewPropertiesSchema,
  category_view: CategoryViewPropertiesSchema,
  game_player_load: GamePlayerLoadPropertiesSchema,
  game_play_click: GamePlayClickPropertiesSchema,
  game_launch_attempt: GameLaunchAttemptPropertiesSchema,
  game_load_success: GameLoadSuccessPropertiesSchema,
  game_load_failure: GameLoadFailurePropertiesSchema,
  game_session_end: GameSessionEndPropertiesSchema,
  game_started: GameStartedPropertiesSchema,
  game_over: GameOverPropertiesSchema,
  favorite_added: FavoriteAddedPropertiesSchema,
  favorite_removed: FavoriteRemovedPropertiesSchema,
  rating_set: RatingSetPropertiesSchema,
  search_performed: SearchPerformedPropertiesSchema,
  ad_slot_rendered: AdSlotRenderedPropertiesSchema,
  game_report_submitted: GameReportSubmittedPropertiesSchema,
} as const satisfies { readonly [Name in AnalyticsEventName]: z.ZodType };

export type AnalyticsEventProperties<Name extends AnalyticsEventName> = z.infer<
  (typeof ANALYTICS_EVENT_PROPERTIES)[Name]
>;

// ── Events ────────────────────────────────────────────────────────────────────────────────────────────

/** When the event happened, by the sender's clock, in UTC (`new Date().toISOString()`). */
export const OccurredAtSchema = z.iso.datetime();

/** Events older than this are dropped by the API (analytics.md section 5). */
export const ANALYTICS_EVENT_MAX_AGE_MS = 24 * 60 * 60 * 1_000;
/** How far ahead of the API's clock an event may be dated (browser clocks drift); later is dropped. */
export const ANALYTICS_EVENT_MAX_CLOCK_SKEW_MS = 5 * 60 * 1_000;

/** Whether an event dated `occurredAt` is kept: at most 24 hours old and not in the future (with skew). */
export function isAcceptedEventTime(occurredAt: string, now: Date): boolean {
  const age = now.getTime() - Date.parse(occurredAt);
  return age <= ANALYTICS_EVENT_MAX_AGE_MS && age >= -ANALYTICS_EVENT_MAX_CLOCK_SKEW_MS;
}

function eventSchema<const Name extends AnalyticsEventName>(name: Name) {
  return z.strictObject({
    name: z.literal(name),
    occurredAt: OccurredAtSchema,
    properties: ANALYTICS_EVENT_PROPERTIES[name],
  });
}

export const PageViewEventSchema = eventSchema('page_view');
export const CategoryViewEventSchema = eventSchema('category_view');
export const GamePlayerLoadEventSchema = eventSchema('game_player_load');
export const GamePlayClickEventSchema = eventSchema('game_play_click');
export const GameLaunchAttemptEventSchema = eventSchema('game_launch_attempt');
export const GameLoadSuccessEventSchema = eventSchema('game_load_success');
export const GameLoadFailureEventSchema = eventSchema('game_load_failure');
export const GameSessionEndEventSchema = eventSchema('game_session_end');
export const GameStartedEventSchema = eventSchema('game_started');
export const GameOverEventSchema = eventSchema('game_over');
export const FavoriteAddedEventSchema = eventSchema('favorite_added');
export const FavoriteRemovedEventSchema = eventSchema('favorite_removed');
export const RatingSetEventSchema = eventSchema('rating_set');
export const SearchPerformedEventSchema = eventSchema('search_performed');
export const AdSlotRenderedEventSchema = eventSchema('ad_slot_rendered');
export const GameReportSubmittedEventSchema = eventSchema('game_report_submitted');

/** An event the browser may send. */
export const BrowserAnalyticsEventSchema = z.discriminatedUnion('name', [
  PageViewEventSchema,
  CategoryViewEventSchema,
  GamePlayerLoadEventSchema,
  GamePlayClickEventSchema,
  GameLaunchAttemptEventSchema,
  GameLoadSuccessEventSchema,
  GameLoadFailureEventSchema,
  GameSessionEndEventSchema,
  GameStartedEventSchema,
  GameOverEventSchema,
  FavoriteAddedEventSchema,
  FavoriteRemovedEventSchema,
  SearchPerformedEventSchema,
  AdSlotRenderedEventSchema,
]);

/** Any event, from either sender: what the API buffers and the worker stores. */
export const AnalyticsEventSchema = z.discriminatedUnion('name', [
  ...BrowserAnalyticsEventSchema.options,
  RatingSetEventSchema,
  GameReportSubmittedEventSchema,
]);

export type BrowserAnalyticsEvent = z.infer<typeof BrowserAnalyticsEventSchema>;
export type AnalyticsEvent = z.infer<typeof AnalyticsEventSchema>;

// ── The ingestion body ────────────────────────────────────────────────────────────────────────────────

/** The most events one request may carry. */
export const ANALYTICS_BATCH_MAX_EVENTS = 20;

/**
 * The random per-tab id the browser keeps in memory only: 22 to 36 URL-safe characters (for example
 * `crypto.randomUUID()`). Never stored by the API as sent: it is hashed with a daily salt.
 */
export const AnalyticsTabIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{22,36}$/, 'Use 22 to 36 letters, digits, "-" or "_".');

/** A campaign parameter (`utm_source`, `utm_medium`), lower-cased, reduced to safe characters, 60 at most. */
export const CampaignValueSchema = z
  .string()
  .max(200)
  .overwrite((value) =>
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/gu, '-')
      .slice(0, 60),
  )
  .min(1);

/**
 * How the tab arrived on the site, kept in memory with the tab id: the referrer's host and the campaign
 * parameters of the first page. The API reads the traffic source of every event in the batch from it.
 * Left out, or all `null`: a direct visit.
 */
export const AnalyticsEntrySchema = z.strictObject({
  referrerHost: ReferrerHostSchema.nullable(),
  campaignSource: CampaignValueSchema.nullable(),
  campaignMedium: CampaignValueSchema.nullable(),
});

/**
 * `POST /v1/analytics/events`. The envelope is checked as a whole (a bad envelope is `400`); each event is
 * then checked on its own with `parseBrowserEvents`, so one bad event is dropped without the others.
 * `tabId` is left out under Do Not Track or Global Privacy Control: the events still count, not as visitors.
 */
export const AnalyticsEventBatchBodySchema = z.strictObject({
  tabId: AnalyticsTabIdSchema.optional(),
  entry: AnalyticsEntrySchema.optional(),
  events: z.array(z.unknown()).min(1).max(ANALYTICS_BATCH_MAX_EVENTS),
});

/** Why one event of a batch was dropped. */
export const DROPPED_EVENT_PROBLEMS = ['UNKNOWN_NAME', 'NOT_FROM_BROWSER', 'INVALID'] as const;
export type DroppedEventProblem = (typeof DROPPED_EVENT_PROBLEMS)[number];

/** The events of a batch the browser may send, and those dropped (with their place in the batch). */
export interface ParsedBrowserEvents {
  accepted: BrowserAnalyticsEvent[];
  dropped: Array<{ index: number; problem: DroppedEventProblem }>;
}

const NamedSchema = z.object({ name: z.string() });

function isOneOf<Name extends string>(names: readonly Name[], value: string): value is Name {
  return names.some((name) => name === value);
}

/** Checks each event of a browser batch on its own (P7-BE-02): good events are kept, bad ones dropped. */
export function parseBrowserEvents(events: readonly unknown[]): ParsedBrowserEvents {
  const parsed: ParsedBrowserEvents = { accepted: [], dropped: [] };
  events.forEach((event, index) => {
    const named = NamedSchema.safeParse(event);
    if (!named.success || !isOneOf(ANALYTICS_EVENT_NAMES, named.data.name)) {
      parsed.dropped.push({ index, problem: 'UNKNOWN_NAME' });
      return;
    }
    if (!isOneOf(BROWSER_EVENT_NAMES, named.data.name)) {
      parsed.dropped.push({ index, problem: 'NOT_FROM_BROWSER' });
      return;
    }
    const checked = BrowserAnalyticsEventSchema.safeParse(event);
    if (checked.success) {
      parsed.accepted.push(checked.data);
    } else {
      parsed.dropped.push({ index, problem: 'INVALID' });
    }
  });
  return parsed;
}

export type AnalyticsTabId = z.infer<typeof AnalyticsTabIdSchema>;
export type AnalyticsEntry = z.infer<typeof AnalyticsEntrySchema>;
export type AnalyticsEventBatchBody = z.infer<typeof AnalyticsEventBatchBodySchema>;
