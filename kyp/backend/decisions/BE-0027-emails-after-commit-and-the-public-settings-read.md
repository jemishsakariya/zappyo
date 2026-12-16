# BE-0027 — Emails after a commit, the test email, the failing-game reminder and the public settings read

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-16 |
| **Decided by** | Team (P6-BE-15) |
| **Affects** | `apps/api/src/common/email/email-notifier.ts`, `apps/api/src/modules/settings/` (`settings.test-email.ts`, `settings.service.ts`), `apps/api/src/modules/games/external-source.service.ts`, `apps/api/src/modules/pages/pages.cache-tags.ts`, `apps/api/src/common/cache/cached-reads.ts`, [../jobs-and-worker.md](../jobs-and-worker.md) section 4, [../caching.md](../caching.md) sections 4 and 6, [../api-design.md](../api-design.md) (settings, games) |

## Context

[Decision 0028](../../decisions/0028-phase-6-submission-rules.md) section 6 says emails are queued after the
commit, that queuing never fails the request, that staff lists get one job each, and that the sender name
and reply-to come from the `email` settings group while `EMAIL_FROM` stays the address. Building it left
four smaller choices: how a caller sends such an email, what the admin's test email does when the queue is
down, how often staff hear about a published external game that keeps failing, and how the cached public
settings follow the `developer-terms` page that opens submissions.

## Decision

- **One notifier for emails after a commit.** `createEmailNotifier({ outbox, readEmailSettings, logger })`
  gives `sendAfterCommit(payload, { requestId, replyTo? })` and `notifyStaff(email, { requestId, replyTo? })`.
  Both add `fromName` and `replyTo` from the `email` settings, catch every error, log it with the template
  and `dedupeKey` only, and answer whether (or how many) jobs were queued. A staff email is one job per
  address; its `dedupeKey` is the event key plus `:` and the first 16 hex characters of the SHA-256 of the
  lowercased address. If the settings cannot be read, a single email still goes from the default sender
  and a staff email is skipped (there is no list to send to).
- **The test email answers `503` when the queue is down.** `POST /v1/admin/settings/email/test` is not an
  email after a change: the email is the whole request, so it calls the outbox directly and the admin sees
  the failure. Each click gets a new `dedupeKey` (`email-settings-test:{uuid}`). Its link points to the
  panel's `/system/settings/email`, beside the existing `/system/settings/*` pages.
- **The failing-game email repeats once a day.** From the third failure in a row, every failed daily check
  of a published game queues `staff-external-game-failing` with `dedupeKey`
  `external-game-failing:{gameId}:{YYYY-MM-DD}`, so staff get at most one a day per game until the address
  passes or changes. A game that is not published is counted but sends nothing.
- **The public settings are a read group.** `GET /v1/settings` is cached as `CACHED_READS.publicSettings`
  (group `settings:public`, 10 minutes), which every change tagged `settings` clears. The `developer-terms`
  page appearing or leaving (`tagsForPageChange`) adds `settings`, so `submissionsOpen` follows a publish
  or withdrawal at once on the API and the website. The named `PUBLIC_SETTINGS_CACHE` and the ads module's
  own invalidation of it are gone.

## Why

- One helper keeps the "never throws, never logs an address" rule in one tested place for the six Phase 6
  modules that send emails.
- A silent success on a test email would defeat its purpose.
- A daily reminder keeps a broken published game visible without flooding staff; the date in the key makes
  the queue drop repeats on the same day.
- Clearing by tag means a module that changes what `/v1/settings` shows only has to name the website tag it
  already refreshes, instead of also knowing the API's cache key.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Each module catches its own outbox errors | No shared helper | Six copies of the same rule; easy to forget the address in a log |
| Test email through the notifier (always `202`) | One path | The admin is told "queued" when nothing was |
| Failing-game email only on exactly the third failure | One email ever | Lost for good if that one cannot be queued; nothing while the game stays broken for weeks |
| Keep `PUBLIC_SETTINGS_CACHE` and invalidate it from the pages module | Smaller change | The pages module would need the settings module's cache key |

## Consequences

- Easier: a new email after a change is one `notifier` call; the public settings follow every `settings`
  tag.
- Harder: a staff email to a list cannot be one job, so retries and logs are per address.
- Remember: emails after a commit go through the notifier, never through `outbox.send` directly, unless the
  email is the whole request.

## When to revisit

When staff want a digest instead of one email per event, or when the worker starts reading settings itself.
