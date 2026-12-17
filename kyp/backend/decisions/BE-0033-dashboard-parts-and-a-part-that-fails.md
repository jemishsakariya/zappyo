# BE-0033 — The dashboard's Phase 7 parts: one reader per detail screen, and a part that fails

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Decided by** | Team (P7-BE-08 dashboard part, P7-AD-02) |
| **Affects** | `packages/validation/src/analytics/dashboard.schemas.ts` (`DASHBOARD_PARTS`, `unavailable`), `apps/api/src/modules/analytics/dashboard.service.ts`, `analytics/index.ts` (`dashboardModule`), `inbox/`, `system/`, `audit-logs/`, `advertisements/index.ts`, `apps/api/src/app.ts`, `apps/admin/features/dashboard/`, [../api-design.md](../api-design.md), [../analytics.md](../analytics.md) section 9 |

## Context

[BE-0030](./BE-0030-phase-7-contract-details.md) gave `GET /v1/admin/dashboard` six Phase 7 parts (`activity`,
`pendingSubmissions`, `queues`, `storage`, `recentActivity`, `ads`), each `null` without the permission of
its detail screen. Filling them left two choices: where each number comes from, so that it matches its
detail screen ("Done when" of P7-AD-02), and what the dashboard does when one source cannot be read. The
job queues live in Redis, which can be down while PostgreSQL answers; before this step the queue routes
answer `503` then.

## Decision

### One reader per detail screen

Each part is read by the code that answers its detail screen, never by a second query:

| Part | Reader | Detail screen |
|---|---|---|
| `activity` | The analytics reports service: the overview's totals and days, and the games report sorted by `-launchAttempts` (5 rows, games without a launch left out) | `/v1/admin/analytics/overview`, `/games` |
| `pendingSubmissions` | `countSubmissionsPendingReview` (inbox) | `/v1/admin/inbox-counts` |
| `queues` | The queue inspector's counts | `/v1/admin/system/queues` |
| `storage` | The newest `storage_usage_snapshots` row, short (`StorageSummarySchema`) | `/v1/admin/system/storage-usage` |
| `recentActivity` | The audit log's first page of 10 | `/v1/admin/audit-logs` |
| `ads` | The ad report service; its status, providers, currency and totals | `/v1/admin/ads/reports` |

The modules that own these readers return them (`inboxModule`, `systemModule`, `auditLogsModule`,
`advertisementsModule`), and `app.ts` registers the dashboard last with `dashboardModule`, which lives in the
analytics module. The range is the query's, or the last 7 days up to today (UTC) by the API's clock; it
applies to `activity` and `ads` only (the other parts are "now").

### A part that fails

- A Phase 7 part that throws (the queues unreachable or too slow, a failed query) is `null` and named in a
  new required field, **`unavailable`** (`DashboardPart[]`, in `DASHBOARD_PARTS` order). The API logs a
  warning with the part's name. The request still answers `200` with every other part.
- A part the admin may not see is never read and never listed, so an admin is not told that something they
  may not open is down.
- The Phase 2 numbers (`gamesByStatus`, builds) are the dashboard itself: if PostgreSQL cannot answer them,
  the request fails as before.
- The panel shows a part in `unavailable` as an error card with "Try again"; a `null` part that is not
  listed is a part the admin may not see, and its card is not shown.

**Why a list and not just `null`.** `null` already means "no permission". The panel could guess from the
admin's permissions, but its copy of them can be a request old, and a guess would show "could not be read"
for a part the API never tried. An explicit list costs one field.

## Consequences

- `AdminDashboardSchema` has `unavailable`; every fixture of the dashboard gives it (`[]` when all answered).
- A slow Redis delays the dashboard by at most the inspector's 5-second read timeout, then the queues card
  shows its error state.
- A new dashboard part needs: its permission in `DASHBOARD_PART_PERMISSIONS`, its name in `DASHBOARD_PARTS`
  and a reader that its own detail screen uses.
