# 0030 — Phase 7 analytics and administration rules

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Phase** | 7 (P7-PL-01) |
| **Related** | [BE-0006](../backend/decisions/BE-0006-analytics-buffer-and-daily-summaries.md), [BE-0010](../backend/decisions/BE-0010-worker-starts-scheduled-publish-through-the-api.md), [BE-0013](../backend/decisions/BE-0013-public-game-orders-badge-and-new-game-position.md), [0026](./0026-admin-seo-settings-speak-media-ids.md), [0028](./0028-phase-6-submission-rules.md), [backend/analytics.md](../backend/analytics.md) |

## Context

Phase 7 adds first-party analytics, popularity and trending from real activity, reports, the audit log
viewer, the remaining settings and feature flags. Its plans were checked against the code after Phase 6
(P6-PL-05) and left six owner questions and a list of team choices open. The owner answered on 2026-12-17;
this record writes the answers down and settles the team choices, so every area builds the same thing.

## Decision

### 1. The owner's answers (2026-12-17)

| Question | Answer |
|---|---|
| Which events | The **core list** in section 2. No web vitals: P7-FE-05 is dropped. |
| Raw event retention | **90 days** (the `analytics.rawEventRetentionDays` setting). Daily summaries are kept. |
| What the browser may store | **Nothing.** A random **per-tab id kept in memory** only: no cookie, no local or session storage. Counting needs no consent. |
| Public contact information | **No.** The contact form at `/contact-us` stays the only contact; no new setting. |
| Trending window and feature flags | Left to the team: section 4 and section 7. |

### 2. Events

Names are fixed in `packages/validation`; unknown names are refused. One sender per event.

| Event | Sender | Notes |
|---|---|---|
| `page_view` | Website (root layout client component) | `path` without query string, `pageType`, `referrerHost` only |
| `category_view` | Website | `categoryId` |
| `game_player_load` | Website (game page only) | Player shown, before Play |
| `game_play_click` | Website | |
| `game_launch_attempt` | Website | `buildId`, `adapter` |
| `game_load_success` | Website | `loadMs`, `signal` (`SDK_READY` or `FRAME_LOAD`) |
| `game_load_failure` | Website | `reason` |
| `game_session_end` | Website | `durationSeconds` (an estimate without the SDK) |
| `game_started`, `game_over` | Website, relayed from the Game SDK | There is no `game_completed` (the SDK has none) |
| `favorite_added`, `favorite_removed` | Website | |
| `rating_set` | API (the rating endpoint) | |
| `search_performed` | **Website, from the browser** | The search page is rendered on the website’s server (see [BE-0025](../backend/decisions/BE-0025-website-server-requests-are-not-rate-limited-per-ip.md)), so the API cannot tell a person's search from a render |
| `ad_slot_rendered` | Website (`reportAdOutcome`) | `placementKey`, `filled`; our own count, never an ad impression |
| `game_report_submitted` | API (the report endpoint) | |

The admin and submission previews send nothing: the game events are wired only in the public game page's
player.

### 3. Visitors and privacy

- The browser keeps a random per-tab id in memory and sends it with each batch. The API turns it into the
  **visitor hash** with a salt that changes every day, so a visitor cannot be followed across days.
  "Visitors" in reports are per-tab visitors per day; the reports say "estimated".
- Raw IP addresses are never stored. Events are never linked to a player account.
- Do Not Track and Global Privacy Control: the browser then sends no tab id; events are still counted, not
  as visitors.
- Google Analytics (P7-FE-06) stays optional, loads only after consent and only when a measurement id is
  set.

### 4. Popularity, trending and badges

New settings group **`analytics`** (P7-BE-03 is its first reader), every value changeable later:

| Field | Default | Meaning |
|---|---|---|
| `isCollecting` | `true` | Off: the website sends nothing and the API drops events |
| `rawEventRetentionDays` | `90` | Section 1 |
| `trendingWindowDays` | `7` | Trending counts the last 7 days |
| `trendingHalfLifeDays` | `2` | A play counts half as much after 2 days |
| `popularWindowDays` | `30` | Popular counts the last 30 days |
| `minimumVisitors` | `5` | A game needs this many visitors in the window to be ranked |
| `hotBadgeTopCount` | `12` | The `HOT` badge goes to the top 12 by trending score |
| `topBadgeTopCount` | `12` | The `TOP` badge goes to the top 12 by popularity score |
| `googleAnalyticsMeasurementId` | empty | P7-FE-06; public |

A card shows one badge, in this order: `HOT`, then `NEW`, then `TOP`. The public list parameter stays
`sort=popular|trending` (BE-0013).

`compute-trending` and the final daily rollup refresh the API's cached reads (`games:list`, `homepage`)
and the website through an `/internal/*` route, as the worker already reaches the API for scheduled publishing (BE-0010): the worker
never clears the API's caches itself.

### 5. Storage of events

- `analytics_events` is a PostgreSQL table **partitioned by day**, created by raw SQL in a migration and
  kept out of the Prisma models; partitions are made ahead of time and old ones dropped whole by a job
  (P7-BE-01, P7-BE-12). The backend records the exact mechanism, and how `prisma migrate` stays clean, in
  a BE decision record.
- The daily summary tables are ordinary Prisma models.
- `measure-storage-usage` keeps its result in a small table of daily snapshots, not in settings.

### 6. Tests and automated browsers

- The website client sends nothing for automated browsers (`navigator.webdriver`) unless the website's
  config sets `ANALYTICS_COUNT_AUTOMATED_BROWSERS=true` (only the Playwright website servers).
- The API flags headless and automated user agents as bots unless `ANALYTICS_TEST_TRAFFIC=allow`, which
  the API config **refuses in production** (like `BOT_CHECK_MODE=test`). Every other bot rule still
  applies.
- The end-to-end scenario of a visitor playing a game (P7-PL-03) uses both, so its numbers went through the
  real path from a real browser. The correctness check (P7-PL-02) sends ordinary browser user agents to the
  real API with `ANALYTICS_TEST_TRAFFIC` off, so it also shows the headless rule working
  ([BE-0035](../backend/decisions/BE-0035-the-correctness-check-runs-the-real-api.md)).

### 7. Settings, flags and administration

- **Feature flags:** a settings group `features` with three booleans, all `true` by default: `ratings`,
  `favorites`, `gameReports`. Turning one off hides it on the website and its API routes answer
  `403 FEATURE_DISABLED`. Registration and submissions keep their own switches; no flag repeats them. The
  scenarios use `ratings`.
- **Default player behaviour** becomes fields of the `games` group (today's `DEFAULT_RUNTIME_CONFIG`).
  Storage retention stays in the groups that own it (`games`, `uploads`, `submissions`, and `analytics`
  for raw events); there is no `storage` group.
- **Branding** in the panel speaks media ids, as the SEO settings do (decision 0026).
- **Audit log:** `audit_logs` gets the `forbid_update()` trigger (append-only, like submission history).
  The dashboard's "recent activity" is shown only to admins with `audit-logs.view`. `AUDIT_ACTIONS` moves
  to `packages/validation` so the panel can filter by action.
- **"Clean inactive builds now"** is dropped: the nightly build-retention job does it, and a button would
  only repeat it.
- No web vitals (section 1), so no `web-vitals` package.

## Consequences

- P7-FE-05 is dropped; the frontend plan says so.
- Unique visitor numbers are estimates (two tabs count twice). The reports say so.
- With no device storage, analytics needs no consent banner; only Google Analytics waits for consent.
- The `analytics`, `features` and `games` settings gain the fields above; `GET /v1/settings` exposes only
  the public ones (`isCollecting`, `googleAnalyticsMeasurementId`, the three flags).
